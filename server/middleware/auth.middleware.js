import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import { User, Role, Organization } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const authenticate = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const token = bearerToken || req.cookies?.accessToken;

  if (!token) {
    throw new ApiError(401, 'Authentication required', [], 'UNAUTHORIZED');
  }

  const decoded = jwt.verify(token, env.jwtAccessSecret);
  const user = await User.findById(decoded.sub).populate('roleId');

  if (!user || !user.isActive) {
    throw new ApiError(401, 'Account is inactive or no longer exists', [], 'UNAUTHORIZED');
  }

  const rolePermissions = user.roleId?.permissions || [];
  const effectivePermissions = Array.from(
    new Set([...rolePermissions, ...(user.customPermissions || [])])
  );

  req.user = user;
  req.permissions = effectivePermissions;

  // Enforce strict tenant isolation
  const requestedOrgId = req.headers['x-organization-id'] || req.query.organizationId;

  if (user.roleSlug === 'super_admin') {
    if (requestedOrgId) {
      req.organizationId = requestedOrgId;
    } else if (user.organizationId) {
      req.organizationId = user.organizationId;
    } else {
      const firstOrg = await Organization.findOne({ isArchived: false }).select('_id');
      req.organizationId = firstOrg?._id || null;
    }
  } else {
    if (requestedOrgId && user.organizationId && String(requestedOrgId) !== String(user.organizationId)) {
      throw new ApiError(403, 'Cross-organization access denied', [], 'TENANT_ISOLATION_VIOLATION');
    }
    req.organizationId = user.organizationId;
  }

  next();
});

export function hasPermission(userPermissions = [], required = []) {
  if (userPermissions.includes('*')) return true;
  if (required.length === 0) return true;
  return required.some((perm) => userPermissions.includes(perm));
}

export function authorize(...requiredPermissions) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required', [], 'UNAUTHORIZED'));
    }
    if (!hasPermission(req.permissions, requiredPermissions)) {
      return next(
        new ApiError(
          403,
          `Forbidden: missing required permission (${requiredPermissions.join(' or ')})`,
          [],
          'FORBIDDEN'
        )
      );
    }
    next();
  };
}

export function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required', [], 'UNAUTHORIZED'));
    }
    if (req.user.roleSlug === 'super_admin' || allowedRoles.includes(req.user.roleSlug)) {
      return next();
    }
    return next(new ApiError(403, 'Forbidden: insufficient role privileges', [], 'FORBIDDEN'));
  };
}

export function requireOrganization(req, res, next) {
  if (!req.organizationId) {
    return next(
      new ApiError(400, 'Organization context is required for this operation', [], 'ORGANIZATION_REQUIRED')
    );
  }
  next();
}
