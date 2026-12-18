import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import { RefreshToken } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, 10);
}

export async function verifyPassword(plainPassword, hash) {
  return bcrypt.compare(plainPassword, hash);
}

export function signAccessToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      orgId: user.organizationId ? String(user.organizationId) : null,
      role: user.roleSlug,
    },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn }
  );
}

export function signRefreshToken(user, familyId) {
  return jwt.sign(
    {
      sub: String(user._id),
      familyId,
      jti: crypto.randomUUID(),
    },
    env.jwtRefreshSecret,
    { expiresIn: env.jwtRefreshExpiresIn }
  );
}

export async function issueTokenPair(user, req, existingFamilyId = null) {
  const familyId = existingFamilyId || crypto.randomUUID();
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user, familyId);
  const decodedRefresh = jwt.decode(refreshToken);

  await RefreshToken.create({
    userId: user._id,
    tokenHash: hashToken(refreshToken),
    familyId,
    expiresAt: new Date(decodedRefresh.exp * 1000),
    createdByIp: req?.ip || '',
    userAgent: req?.headers?.['user-agent'] || '',
  });

  return { accessToken, refreshToken, familyId };
}

export async function rotateRefreshToken(rawRefreshToken, req) {
  if (!rawRefreshToken) {
    throw new ApiError(401, 'Refresh token missing', [], 'REFRESH_TOKEN_MISSING');
  }

  let decoded;
  try {
    decoded = jwt.verify(rawRefreshToken, env.jwtRefreshSecret);
  } catch {
    throw new ApiError(401, 'Invalid or expired refresh token', [], 'INVALID_REFRESH_TOKEN');
  }

  const tokenHash = hashToken(rawRefreshToken);
  const stored = await RefreshToken.findOne({ tokenHash });

  if (!stored) {
    throw new ApiError(401, 'Refresh token not recognized', [], 'INVALID_REFRESH_TOKEN');
  }

  // Reuse detection: if already revoked, revoke entire family!
  if (stored.revokedAt) {
    await RefreshToken.updateMany(
      { familyId: stored.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new ApiError(401, 'Refresh token reuse detected. Session family revoked.', [], 'TOKEN_REUSE_DETECTED');
  }

  if (stored.expiresAt < new Date()) {
    throw new ApiError(401, 'Refresh token expired', [], 'REFRESH_TOKEN_EXPIRED');
  }

  const { User } = await import('../models/index.js');
  const user = await User.findById(decoded.sub).populate('roleId');
  if (!user || !user.isActive) {
    throw new ApiError(401, 'User account is inactive', [], 'UNAUTHORIZED');
  }

  const { accessToken, refreshToken } = await issueTokenPair(user, req, stored.familyId);

  stored.revokedAt = new Date();
  stored.replacedByTokenHash = hashToken(refreshToken);
  await stored.save();

  return { user, accessToken, refreshToken };
}

export function setRefreshCookie(res, refreshToken) {
  res.cookie('refreshToken', refreshToken, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: '/api/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export function clearRefreshCookie(res) {
  res.clearCookie('refreshToken', {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: '/api/auth',
  });
}
