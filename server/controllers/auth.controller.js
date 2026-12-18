import crypto from 'crypto';
import { User, RefreshToken, Organization, Employee } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  verifyPassword,
  hashPassword,
  issueTokenPair,
  rotateRefreshToken,
  setRefreshCookie,
  clearRefreshCookie,
  hashToken,
} from '../services/auth.service.js';
import { logAudit } from '../services/audit.service.js';
import { sendEmail, isSmtpConfigured } from '../services/email.service.js';
import env from '../config/env.js';

function sanitizeUserResponse(user, permissions = []) {
  return {
    id: user._id,
    fullName: user.fullName,
    email: user.email,
    roleSlug: user.roleSlug,
    roleName: user.roleId?.name || user.roleSlug,
    organizationId: user.organizationId,
    employeeId: user.employeeId,
    permissions,
    mustChangePassword: user.mustChangePassword,
    lastLoginAt: user.lastLoginAt,
  };
}

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() })
    .select('+passwordHash')
    .populate('roleId');

  if (!user) {
    throw new ApiError(401, 'Invalid email or password', [], 'INVALID_CREDENTIALS');
  }

  if (user.lockUntil && user.lockUntil > new Date()) {
    throw new ApiError(423, 'Account is temporarily locked due to failed login attempts', [], 'ACCOUNT_LOCKED');
  }

  if (!user.isActive) {
    throw new ApiError(403, 'Account has been deactivated', [], 'ACCOUNT_INACTIVE');
  }

  const isValid = await verifyPassword(password, user.passwordHash);
  if (!isValid) {
    user.failedLoginAttempts += 1;
    if (user.failedLoginAttempts >= 5) {
      user.lockUntil = new Date(Date.now() + 15 * 60 * 1000);
    }
    user.loginHistory.unshift({
      timestamp: new Date(),
      ip: req.ip || '',
      userAgent: req.headers['user-agent'] || '',
      success: false,
    });
    user.loginHistory = user.loginHistory.slice(0, 20);
    await user.save();
    throw new ApiError(401, 'Invalid email or password', [], 'INVALID_CREDENTIALS');
  }

  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.lastLoginAt = new Date();
  user.lastLoginIp = req.ip || '';
  user.loginHistory.unshift({
    timestamp: new Date(),
    ip: req.ip || '',
    userAgent: req.headers['user-agent'] || '',
    success: true,
  });
  user.loginHistory = user.loginHistory.slice(0, 20);
  await user.save();

  const { accessToken, refreshToken } = await issueTokenPair(user, req);
  setRefreshCookie(res, refreshToken);

  const permissions = Array.from(
    new Set([...(user.roleId?.permissions || []), ...(user.customPermissions || [])])
  );

  await logAudit({
    organizationId: user.organizationId,
    user,
    action: 'LOGIN',
    module: 'auth',
    recordId: user._id,
    summary: `User ${user.email} signed in`,
    req,
  });

  return sendSuccess(
    res,
    {
      accessToken,
      refreshToken: env.nodeEnv === 'test' ? refreshToken : undefined,
      user: sanitizeUserResponse(user, permissions),
    },
    'Login successful'
  );
});

export const refresh = asyncHandler(async (req, res) => {
  const rawToken = req.cookies?.refreshToken || req.body?.refreshToken;
  const { user, accessToken, refreshToken } = await rotateRefreshToken(rawToken, req);
  setRefreshCookie(res, refreshToken);

  const permissions = Array.from(
    new Set([...(user.roleId?.permissions || []), ...(user.customPermissions || [])])
  );

  return sendSuccess(
    res,
    {
      accessToken,
      refreshToken: env.nodeEnv === 'test' ? refreshToken : undefined,
      user: sanitizeUserResponse(user, permissions),
    },
    'Session refreshed'
  );
});

export const logout = asyncHandler(async (req, res) => {
  const rawToken = req.cookies?.refreshToken || req.body?.refreshToken;
  if (rawToken) {
    await RefreshToken.updateOne(
      { tokenHash: hashToken(rawToken), revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  }
  clearRefreshCookie(res);
  return sendSuccess(res, null, 'Logged out successfully');
});

export const getMe = asyncHandler(async (req, res) => {
  let organization = null;
  if (req.organizationId) {
    organization = await Organization.findById(req.organizationId).select('name code logoUrl timezone currency');
  }
  let employee = null;
  if (req.user.employeeId) {
    employee = await Employee.findById(req.user.employeeId)
      .select('employeeCode fullName departmentId designationId branchId status profilePhotoUrl')
      .populate('departmentId', 'name')
      .populate('designationId', 'title');
  }
  return sendSuccess(res, {
    user: sanitizeUserResponse(req.user, req.permissions),
    organization,
    employee,
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await User.findById(req.user._id).select('+passwordHash');

  const matches = await verifyPassword(currentPassword, user.passwordHash);
  if (!matches) {
    throw new ApiError(400, 'Current password is incorrect', [], 'INVALID_PASSWORD');
  }

  user.passwordHash = await hashPassword(newPassword);
  user.mustChangePassword = false;
  await user.save();

  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  await logAudit({
    organizationId: user.organizationId,
    user,
    action: 'CHANGE_PASSWORD',
    module: 'auth',
    recordId: user._id,
    summary: 'Password changed and active refresh tokens revoked',
    req,
  });

  return sendSuccess(res, null, 'Password updated successfully');
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() });

  if (!user) {
    // Do not leak email existence
    return sendSuccess(
      res,
      { emailDelivery: isSmtpConfigured() ? 'queued' : 'smtp_unconfigured' },
      'If an account exists for that email, a reset link has been processed.'
    );
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  user.passwordResetTokenHash = hashToken(rawToken);
  user.passwordResetExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
  await user.save();

  const resetUrl = `${env.clientUrl}/reset-password?token=${rawToken}`;
  const emailResult = await sendEmail({
    to: user.email,
    subject: 'NexusHR Password Reset Request',
    html: `<p>Hello ${user.fullName},</p><p>Reset your password using the link below (valid for 1 hour):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
  });

  return sendSuccess(
    res,
    {
      emailDelivery: emailResult.status,
      // Only expose reset token in automated test mode
      ...(env.nodeEnv === 'test' ? { resetToken: rawToken } : {}),
    },
    emailResult.sent
      ? 'Password reset instructions sent via email.'
      : 'Reset token generated. Note: SMTP is not configured in this environment, so no external email was sent.'
  );
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { token, newPassword } = req.body;
  const tokenHash = hashToken(token);

  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() },
  }).select('+passwordHash +passwordResetTokenHash +passwordResetExpiresAt');

  if (!user) {
    throw new ApiError(400, 'Invalid or expired password reset token', [], 'INVALID_RESET_TOKEN');
  }

  user.passwordHash = await hashPassword(newPassword);
  user.passwordResetTokenHash = null;
  user.passwordResetExpiresAt = null;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  await user.save();

  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  await logAudit({
    organizationId: user.organizationId,
    user,
    action: 'RESET_PASSWORD',
    module: 'auth',
    recordId: user._id,
    summary: 'Password reset via recovery token',
    req,
  });

  return sendSuccess(res, null, 'Password has been reset successfully');
});
