import { User, Role, Permission } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { hashPassword } from '../services/auth.service.js';
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js';
import { logAudit } from '../services/audit.service.js';

export const listPermissions = asyncHandler(async (req, res) => {
  const permissions = await Permission.find().sort('module key');
  return sendSuccess(res, permissions);
});

export const listRoles = asyncHandler(async (req, res) => {
  const filter = {
    isArchived: false,
    $or: [{ organizationId: null }, { organizationId: req.organizationId }],
  };
  const roles = await Role.find(filter).sort('isSystem name');
  return sendSuccess(res, roles);
});

export const createRole = asyncHandler(async (req, res) => {
  const { name, slug, description, permissions } = req.body;
  const computedSlug =
    slug ||
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');

  const role = await Role.create({
    organizationId: req.organizationId,
    name,
    slug: computedSlug,
    description: description || '',
    isSystem: false,
    permissions: permissions || [],
  });

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'CREATE',
    module: 'roles',
    recordId: role._id,
    summary: `Created custom role ${role.name}`,
    newValue: role.toObject(),
    req,
  });

  return sendSuccess(res, role, 'Role created', 201);
});

export const updateRole = asyncHandler(async (req, res) => {
  const role = await Role.findById(req.params.id);
  if (!role) throw new ApiError(404, 'Role not found');
  if (role.isSystem && req.user.roleSlug !== 'super_admin') {
    throw new ApiError(403, 'System roles can only be modified by Super Admin');
  }
  if (role.organizationId && String(role.organizationId) !== String(req.organizationId)) {
    throw new ApiError(403, 'Cross-organization role modification denied');
  }

  const prev = role.toObject();
  if (req.body.name) role.name = req.body.name;
  if (req.body.description !== undefined) role.description = req.body.description;
  if (Array.isArray(req.body.permissions)) role.permissions = req.body.permissions;
  await role.save();

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'UPDATE',
    module: 'roles',
    recordId: role._id,
    summary: `Updated role ${role.name}`,
    previousValue: prev,
    newValue: role.toObject(),
    req,
  });

  return sendSuccess(res, role, 'Role updated');
});

export const deleteRole = asyncHandler(async (req, res) => {
  const role = await Role.findById(req.params.id);
  if (!role) throw new ApiError(404, 'Role not found');
  if (role.isSystem) throw new ApiError(400, 'System roles cannot be deleted');
  if (role.organizationId && String(role.organizationId) !== String(req.organizationId)) {
    throw new ApiError(403, 'Cross-organization role deletion denied');
  }

  role.isArchived = true;
  await role.save();
  return sendSuccess(res, null, 'Role archived');
});

export const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort, search } = parsePagination(req.query);
  const filter = {};
  if (req.user.roleSlug !== 'super_admin' || req.organizationId) {
    filter.organizationId = req.organizationId;
  }
  if (search) {
    filter.$or = [
      { fullName: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
    ];
  }
  if (req.query.roleSlug) filter.roleSlug = req.query.roleSlug;

  const [items, total] = await Promise.all([
    User.find(filter)
      .populate('roleId', 'name slug permissions')
      .populate('employeeId', 'employeeCode fullName status')
      .sort(sort)
      .skip(skip)
      .limit(limit),
    User.countDocuments(filter),
  ]);

  return sendSuccess(res, items, 'Users fetched', 200, buildPaginationMeta(total, page, limit));
});

export const createUser = asyncHandler(async (req, res) => {
  const { fullName, email, password, roleId, employeeId, organizationId, customPermissions } = req.body;
  const role = await Role.findById(roleId);
  if (!role) throw new ApiError(404, 'Role not found');

  const targetOrgId = req.user.roleSlug === 'super_admin' && organizationId ? organizationId : req.organizationId;
  if (role.slug === 'super_admin' && req.user.roleSlug !== 'super_admin') {
    throw new ApiError(403, 'Only Super Admin can assign Super Admin role');
  }

  const knownRoleSlugs = ['super_admin', 'org_admin', 'hr_manager', 'payroll_manager', 'department_manager', 'employee'];
  const roleSlug = knownRoleSlugs.includes(role.slug) ? role.slug : 'custom';

  const passwordHash = await hashPassword(password);
  const user = await User.create({
    organizationId: roleSlug === 'super_admin' ? null : targetOrgId,
    employeeId: employeeId || null,
    fullName,
    email: email.toLowerCase(),
    passwordHash,
    roleId: role._id,
    roleSlug,
    customPermissions: customPermissions || [],
  });

  await logAudit({
    organizationId: targetOrgId,
    user: req.user,
    action: 'CREATE',
    module: 'users',
    recordId: user._id,
    summary: `Created user ${user.email} with role ${role.name}`,
    req,
  });

  const populated = await User.findById(user._id).populate('roleId', 'name slug');
  return sendSuccess(res, populated, 'User created', 201);
});

export const updateUser = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user.roleSlug !== 'super_admin') {
    filter.organizationId = req.organizationId;
  }
  const user = await User.findOne(filter);
  if (!user) throw new ApiError(404, 'User not found');

  if (req.body.fullName) user.fullName = req.body.fullName;
  if (req.body.isActive !== undefined) user.isActive = req.body.isActive;
  if (Array.isArray(req.body.customPermissions)) user.customPermissions = req.body.customPermissions;
  if (req.body.roleId) {
    const role = await Role.findById(req.body.roleId);
    if (!role) throw new ApiError(404, 'Role not found');
    if (role.slug === 'super_admin' && req.user.roleSlug !== 'super_admin') {
      throw new ApiError(403, 'Forbidden role assignment');
    }
    const knownRoleSlugs = ['super_admin', 'org_admin', 'hr_manager', 'payroll_manager', 'department_manager', 'employee'];
    user.roleId = role._id;
    user.roleSlug = knownRoleSlugs.includes(role.slug) ? role.slug : 'custom';
  }
  await user.save();

  await logAudit({
    organizationId: user.organizationId,
    user: req.user,
    action: 'UPDATE',
    module: 'users',
    recordId: user._id,
    summary: `Updated user ${user.email}`,
    req,
  });

  const populated = await User.findById(user._id).populate('roleId', 'name slug');
  return sendSuccess(res, populated, 'User updated');
});
