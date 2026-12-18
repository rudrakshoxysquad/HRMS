import { Asset } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { hasPermission } from '../middleware/auth.middleware.js';
import { toPaise } from '../utils/money.js';
import { logAudit } from '../services/audit.service.js';

export const listAssets = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.organizationId };
  const canManage = hasPermission(req.permissions, ['assets.manage']);
  if (!canManage || req.query.mine === 'true') {
    filter.assignedToEmployeeId = req.user.employeeId;
  } else {
    if (req.query.status) filter.status = req.query.status;
    if (req.query.category) filter.category = req.query.category;
  }

  const assets = await Asset.find(filter)
    .populate('assignedToEmployeeId', 'fullName employeeCode departmentId')
    .sort('-createdAt');
  return sendSuccess(res, assets);
});

export const createAsset = asyncHandler(async (req, res) => {
  const assetCode = req.body.assetCode || `AST-${Date.now().toString().slice(-5)}`;
  const asset = await Asset.create({
    ...req.body,
    assetCode,
    purchaseValuePaise: req.body.purchaseValuePaise ?? toPaise(req.body.purchaseValueRupees || 0),
    organizationId: req.organizationId,
  });
  return sendSuccess(res, asset, 'Asset created', 201);
});

export const assignAsset = asyncHandler(async (req, res) => {
  const asset = await Asset.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!asset) throw new ApiError(404, 'Asset not found');

  const { employeeId, notes } = req.body;
  const action = asset.assignedToEmployeeId ? 'transferred' : 'assigned';

  asset.assignedToEmployeeId = employeeId;
  asset.assignedAt = new Date();
  asset.status = 'assigned';
  asset.assignmentHistory.push({ employeeId, action, notes: notes || '' });
  await asset.save();

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'ASSIGN_ASSET',
    module: 'assets',
    recordId: asset._id,
    summary: `${action} asset ${asset.assetCode} to employee ${employeeId}`,
    req,
  });

  return sendSuccess(res, asset, `Asset ${action}`);
});

export const returnAsset = asyncHandler(async (req, res) => {
  const asset = await Asset.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!asset) throw new ApiError(404, 'Asset not found');

  const prevEmp = asset.assignedToEmployeeId;
  asset.assignedToEmployeeId = null;
  asset.status = req.body.condition === 'damaged' ? 'maintenance' : 'available';
  if (req.body.condition) asset.condition = req.body.condition;
  asset.assignmentHistory.push({
    employeeId: prevEmp,
    action: 'returned',
    notes: req.body.notes || 'Returned to inventory',
  });
  await asset.save();
  return sendSuccess(res, asset, 'Asset returned');
});

export const addMaintenanceLog = asyncHandler(async (req, res) => {
  const asset = await Asset.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!asset) throw new ApiError(404, 'Asset not found');

  asset.maintenanceHistory.push({
    issue: req.body.issue,
    costPaise: toPaise(req.body.costRupees || 0),
    resolved: Boolean(req.body.resolved),
  });
  asset.status = req.body.resolved ? (asset.assignedToEmployeeId ? 'assigned' : 'available') : 'maintenance';
  await asset.save();
  return sendSuccess(res, asset, 'Maintenance log recorded');
});
