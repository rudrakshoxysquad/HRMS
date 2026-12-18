import {
  Organization,
  Branch,
  Department,
  Designation,
  Holiday,
  HrPolicy,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js';
import { logAudit } from '../services/audit.service.js';

// --- Organizations ---
export const listOrganizations = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort, search } = parsePagination(req.query);
  const filter = { isArchived: false };
  if (req.user.roleSlug !== 'super_admin') {
    filter._id = req.organizationId;
  }
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: 'i' } },
      { code: { $regex: search, $options: 'i' } },
    ];
  }
  const [items, total] = await Promise.all([
    Organization.find(filter).sort(sort).skip(skip).limit(limit),
    Organization.countDocuments(filter),
  ]);
  return sendSuccess(res, items, 'Organizations fetched', 200, buildPaginationMeta(total, page, limit));
});

export const createOrganization = asyncHandler(async (req, res) => {
  const org = await Organization.create(req.body);
  await logAudit({
    organizationId: org._id,
    user: req.user,
    action: 'CREATE',
    module: 'organization',
    recordId: org._id,
    summary: `Created organization ${org.name} (${org.code})`,
    newValue: org.toObject(),
    req,
  });
  return sendSuccess(res, org, 'Organization created', 201);
});

export const getCurrentOrganization = asyncHandler(async (req, res) => {
  const org = await Organization.findById(req.organizationId);
  if (!org) throw new ApiError(404, 'Organization not found');
  return sendSuccess(res, org);
});

export const updateCurrentOrganization = asyncHandler(async (req, res) => {
  const targetId = req.params.id || req.organizationId;
  if (req.user.roleSlug !== 'super_admin' && String(targetId) !== String(req.organizationId)) {
    throw new ApiError(403, 'Cross-organization update denied');
  }
  const org = await Organization.findById(targetId);
  if (!org) throw new ApiError(404, 'Organization not found');

  const prev = org.toObject();
  Object.assign(org, req.body);
  await org.save();

  await logAudit({
    organizationId: org._id,
    user: req.user,
    action: 'UPDATE',
    module: 'organization',
    recordId: org._id,
    summary: `Updated organization settings for ${org.name}`,
    previousValue: prev,
    newValue: org.toObject(),
    req,
  });
  return sendSuccess(res, org, 'Organization updated');
});

// Generic Org-Scoped CRUD Factory for Branches, Departments, Designations, Holidays, Policies
function makeOrgCrudHandlers(Model, moduleName, searchFields = ['name'], populateFields = []) {
  return {
    list: asyncHandler(async (req, res) => {
      const { page, limit, skip, sort, search } = parsePagination(req.query, 'createdAt');
      const filter = { organizationId: req.organizationId, isArchived: false };
      if (search && searchFields.length > 0) {
        filter.$or = searchFields.map((f) => ({ [f]: { $regex: search, $options: 'i' } }));
      }
      if (req.query.year) filter.year = Number(req.query.year);
      if (req.query.category) filter.category = req.query.category;

      let query = Model.find(filter).sort(sort).skip(skip).limit(limit);
      for (const pop of populateFields) {
        query = query.populate(pop.path, pop.select);
      }

      const [items, total] = await Promise.all([query, Model.countDocuments(filter)]);
      return sendSuccess(res, items, `${moduleName} list fetched`, 200, buildPaginationMeta(total, page, limit));
    }),

    create: asyncHandler(async (req, res) => {
      const doc = await Model.create({ ...req.body, organizationId: req.organizationId });
      await logAudit({
        organizationId: req.organizationId,
        user: req.user,
        action: 'CREATE',
        module: moduleName,
        recordId: doc._id,
        summary: `Created ${moduleName} record`,
        newValue: doc.toObject(),
        req,
      });
      return sendSuccess(res, doc, `${moduleName} created`, 201);
    }),

    update: asyncHandler(async (req, res) => {
      const doc = await Model.findOne({ _id: req.params.id, organizationId: req.organizationId });
      if (!doc) throw new ApiError(404, `${moduleName} record not found`);
      const prev = doc.toObject();
      Object.assign(doc, req.body);
      await doc.save();
      await logAudit({
        organizationId: req.organizationId,
        user: req.user,
        action: 'UPDATE',
        module: moduleName,
        recordId: doc._id,
        summary: `Updated ${moduleName} record`,
        previousValue: prev,
        newValue: doc.toObject(),
        req,
      });
      return sendSuccess(res, doc, `${moduleName} updated`);
    }),

    archive: asyncHandler(async (req, res) => {
      const doc = await Model.findOne({ _id: req.params.id, organizationId: req.organizationId });
      if (!doc) throw new ApiError(404, `${moduleName} record not found`);
      doc.isArchived = true;
      await doc.save();
      await logAudit({
        organizationId: req.organizationId,
        user: req.user,
        action: 'ARCHIVE',
        module: moduleName,
        recordId: doc._id,
        summary: `Archived ${moduleName} record`,
        req,
      });
      return sendSuccess(res, null, `${moduleName} archived`);
    }),
  };
}

export const branchHandlers = makeOrgCrudHandlers(Branch, 'branch', ['name', 'code']);
export const departmentHandlers = makeOrgCrudHandlers(
  Department,
  'department',
  ['name', 'code'],
  [
    { path: 'branchId', select: 'name code' },
    { path: 'parentDepartmentId', select: 'name code' },
    { path: 'headEmployeeId', select: 'fullName employeeCode' },
  ]
);
export const designationHandlers = makeOrgCrudHandlers(
  Designation,
  'designation',
  ['title', 'code'],
  [{ path: 'departmentId', select: 'name code' }]
);
export const holidayHandlers = makeOrgCrudHandlers(
  Holiday,
  'holiday',
  ['name'],
  [{ path: 'branchId', select: 'name code' }]
);
export const policyHandlers = makeOrgCrudHandlers(HrPolicy, 'hr_policy', ['title', 'category']);

export const acknowledgePolicy = asyncHandler(async (req, res) => {
  if (!req.user.employeeId) {
    throw new ApiError(400, 'Employee profile required to acknowledge policies');
  }
  const policy = await HrPolicy.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!policy) throw new ApiError(404, 'Policy not found');
  if (!policy.acknowledgedBy.some((id) => String(id) === String(req.user.employeeId))) {
    policy.acknowledgedBy.push(req.user.employeeId);
    await policy.save();
  }
  return sendSuccess(res, policy, 'Policy acknowledged');
});
