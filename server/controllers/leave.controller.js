import {
  Employee,
  LeaveApplication,
  LeaveBalance,
  LeavePolicy,
  LeaveTransaction,
  LeaveType,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js';
import { hasPermission } from '../middleware/auth.middleware.js';
import { logAudit } from '../services/audit.service.js';
import { createNotification } from '../services/notification.service.js';
import {
  applyLeave,
  computeAvailableBalance,
  processLeaveDecision,
} from '../services/leave.service.js';

export const listLeaveTypes = asyncHandler(async (req, res) => {
  const types = await LeaveType.find({ organizationId: req.organizationId, isArchived: false }).sort('name');
  return sendSuccess(res, types);
});

export const createLeaveType = asyncHandler(async (req, res) => {
  const lt = await LeaveType.create({ ...req.body, organizationId: req.organizationId });
  return sendSuccess(res, lt, 'Leave type created', 201);
});

export const updateLeaveType = asyncHandler(async (req, res) => {
  const lt = await LeaveType.findOneAndUpdate(
    { _id: req.params.id, organizationId: req.organizationId },
    { $set: req.body },
    { new: true, runValidators: true }
  );
  if (!lt) throw new ApiError(404, 'Leave type not found');
  return sendSuccess(res, lt, 'Leave type updated');
});

export const listLeavePolicies = asyncHandler(async (req, res) => {
  const policies = await LeavePolicy.find({ organizationId: req.organizationId, isArchived: false })
    .populate('leaveTypeId', 'name code');
  return sendSuccess(res, policies);
});

export const createLeavePolicy = asyncHandler(async (req, res) => {
  const policy = await LeavePolicy.create({ ...req.body, organizationId: req.organizationId });
  return sendSuccess(res, policy, 'Leave policy created', 201);
});

export const listLeaveBalances = asyncHandler(async (req, res) => {
  const year = Number(req.query.year) || new Date().getFullYear();
  const filter = { organizationId: req.organizationId, year };
  const canViewAll = hasPermission(req.permissions, ['leave.read', 'leave.manage']);

  if (!canViewAll || req.query.mine === 'true') {
    if (!req.user.employeeId) throw new ApiError(400, 'Employee profile missing');
    filter.employeeId = req.user.employeeId;
  } else if (req.query.employeeId) {
    filter.employeeId = req.query.employeeId;
  }

  let balances = await LeaveBalance.find(filter)
    .populate('leaveTypeId', 'name code isPaid allowCarryForward allowEncashment')
    .populate('employeeId', 'fullName employeeCode');

  // Auto-initialize balances for the requested employee if none exist yet for the year
  if (filter.employeeId && balances.length === 0) {
    const types = await LeaveType.find({ organizationId: req.organizationId, isArchived: false });
    for (const lt of types) {
      await LeaveBalance.findOneAndUpdate(
        { organizationId: req.organizationId, employeeId: filter.employeeId, leaveTypeId: lt._id, year },
        { $setOnInsert: { allocated: lt.isPaid ? lt.annualQuota : 0 } },
        { upsert: true }
      );
    }
    balances = await LeaveBalance.find(filter)
      .populate('leaveTypeId', 'name code isPaid allowCarryForward allowEncashment')
      .populate('employeeId', 'fullName employeeCode');
  }

  const enriched = balances.map((b) => ({
    ...b.toObject(),
    available: computeAvailableBalance(b),
  }));

  return sendSuccess(res, enriched);
});

export const adjustLeaveBalance = asyncHandler(async (req, res) => {
  const { employeeId, leaveTypeId, year, days, type, notes } = req.body;
  const targetYear = Number(year) || new Date().getFullYear();

  const balance = await LeaveBalance.findOneAndUpdate(
    { organizationId: req.organizationId, employeeId, leaveTypeId, year: targetYear },
    { $setOnInsert: { allocated: 0 } },
    { upsert: true, new: true }
  );

  if (type === 'allocation') balance.allocated += Number(days);
  else if (type === 'accrual') balance.accrued += Number(days);
  else if (type === 'encashment') balance.encashed += Number(days);
  else balance.adjusted += Number(days);

  await balance.save();

  await LeaveTransaction.create({
    organizationId: req.organizationId,
    employeeId,
    leaveTypeId,
    year: targetYear,
    type: type || 'adjustment',
    days: Number(days),
    balanceAfter: computeAvailableBalance(balance),
    notes: notes || 'Balance updated by HR',
    createdBy: req.user._id,
  });

  return sendSuccess(res, { ...balance.toObject(), available: computeAvailableBalance(balance) }, 'Leave balance updated');
});

export const listLeaveApplications = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, '-createdAt');
  const filter = { organizationId: req.organizationId };
  const canReadAll = hasPermission(req.permissions, ['leave.read', 'leave.approve', 'leave.manage']);

  if (!canReadAll || req.query.mine === 'true') {
    if (!req.user.employeeId) throw new ApiError(400, 'Employee profile missing');
    filter.employeeId = req.user.employeeId;
  } else if (req.user.roleSlug === 'department_manager' && req.user.employeeId) {
    // Department manager sees their direct reports + self
    const directReports = await Employee.find({
      organizationId: req.organizationId,
      reportingManagerId: req.user.employeeId,
    }).select('_id');
    filter.employeeId = { $in: [req.user.employeeId, ...directReports.map((e) => e._id)] };
  }

  if (req.query.status) filter.status = req.query.status;
  if (req.query.employeeId && canReadAll) filter.employeeId = req.query.employeeId;

  const [items, total] = await Promise.all([
    LeaveApplication.find(filter)
      .populate('employeeId', 'fullName employeeCode departmentId')
      .populate('leaveTypeId', 'name code isPaid')
      .sort('-createdAt')
      .skip(skip)
      .limit(limit),
    LeaveApplication.countDocuments(filter),
  ]);

  return sendSuccess(res, items, 'Leave applications fetched', 200, buildPaginationMeta(total, page, limit));
});

export const applyForLeave = asyncHandler(async (req, res) => {
  const employeeId = req.user.employeeId || req.body.employeeId;
  const employee = await Employee.findOne({ _id: employeeId, organizationId: req.organizationId });
  if (!employee) throw new ApiError(404, 'Employee profile not found');

  const application = await applyLeave({
    organizationId: req.organizationId,
    employee,
    body: req.body,
    userId: req.user._id,
  });

  if (employee.reportingManagerId) {
    const manager = await Employee.findById(employee.reportingManagerId).select('userId');
    if (manager?.userId) {
      await createNotification({
        organizationId: req.organizationId,
        userId: manager.userId,
        title: 'New Leave Application',
        message: `${employee.fullName} requested ${application.totalDays} day(s) of leave.`,
        category: 'leave',
        link: '/leave',
      });
    }
  }

  return sendSuccess(res, application, 'Leave application submitted', 201);
});

export const approveLeave = asyncHandler(async (req, res) => {
  const updated = await processLeaveDecision({
    organizationId: req.organizationId,
    applicationId: req.params.id,
    action: 'approve',
    reviewer: req.user,
    comment: req.body.comment || '',
  });

  const emp = await Employee.findById(updated.employeeId).select('userId');
  if (emp?.userId) {
    await createNotification({
      organizationId: req.organizationId,
      userId: emp.userId,
      title: `Leave ${updated.status === 'approved' ? 'Approved' : 'Updated'}`,
      message: `Your leave request for ${updated.totalDays} day(s) is now ${updated.status.replace(/_/g, ' ')}.`,
      category: 'leave',
      link: '/leave',
    });
  }

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'APPROVE',
    module: 'leave',
    recordId: updated._id,
    summary: `Approved leave application ${updated._id} (${updated.status})`,
    req,
  });

  return sendSuccess(res, updated, 'Leave application approved');
});

export const rejectLeave = asyncHandler(async (req, res) => {
  const updated = await processLeaveDecision({
    organizationId: req.organizationId,
    applicationId: req.params.id,
    action: 'reject',
    reviewer: req.user,
    comment: req.body.comment || req.body.rejectionReason || '',
  });

  const emp = await Employee.findById(updated.employeeId).select('userId');
  if (emp?.userId) {
    await createNotification({
      organizationId: req.organizationId,
      userId: emp.userId,
      title: 'Leave Request Rejected',
      message: `Your leave request for ${updated.totalDays} day(s) was rejected: ${updated.rejectionReason}`,
      category: 'leave',
      link: '/leave',
    });
  }

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'REJECT',
    module: 'leave',
    recordId: updated._id,
    summary: `Rejected leave application ${updated._id}`,
    req,
  });

  return sendSuccess(res, updated, 'Leave application rejected');
});

export const cancelLeave = asyncHandler(async (req, res) => {
  const application = await LeaveApplication.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!application) throw new ApiError(404, 'Leave application not found');

  const isOwner = req.user.employeeId && String(req.user.employeeId) === String(application.employeeId);
  if (!isOwner && !hasPermission(req.permissions, ['leave.manage'])) {
    throw new ApiError(403, 'Forbidden');
  }
  if (['rejected', 'cancelled'].includes(application.status)) {
    throw new ApiError(400, 'Leave is already closed');
  }

  const prevStatus = application.status;
  application.status = 'cancelled';
  await application.save();

  const year = application.startDate.getUTCFullYear();
  const balance = await LeaveBalance.findOne({
    organizationId: req.organizationId,
    employeeId: application.employeeId,
    leaveTypeId: application.leaveTypeId,
    year,
  });

  if (balance) {
    if (prevStatus === 'approved') {
      balance.used = Math.max(0, balance.used - application.totalDays);
      await LeaveTransaction.create({
        organizationId: req.organizationId,
        employeeId: application.employeeId,
        leaveTypeId: application.leaveTypeId,
        leaveApplicationId: application._id,
        year,
        type: 'credit_reversal',
        days: application.totalDays,
        balanceAfter: computeAvailableBalance(balance),
        notes: 'Approved leave cancelled',
        createdBy: req.user._id,
      });
    } else {
      balance.pending = Math.max(0, balance.pending - application.totalDays);
    }
    await balance.save();
  }

  return sendSuccess(res, application, 'Leave application cancelled');
});

export const listLeaveTransactions = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.organizationId };
  if (!hasPermission(req.permissions, ['leave.read', 'leave.manage']) || req.query.mine === 'true') {
    filter.employeeId = req.user.employeeId;
  } else if (req.query.employeeId) {
    filter.employeeId = req.query.employeeId;
  }

  const items = await LeaveTransaction.find(filter)
    .populate('leaveTypeId', 'name code')
    .populate('employeeId', 'fullName employeeCode')
    .sort('-createdAt')
    .limit(100);
  return sendSuccess(res, items);
});
