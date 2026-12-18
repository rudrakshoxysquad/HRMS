import { Shift, ShiftAssignment, ShiftSwapRequest, Employee } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logAudit } from '../services/audit.service.js';

export const listShifts = asyncHandler(async (req, res) => {
  const shifts = await Shift.find({ organizationId: req.organizationId, isArchived: false }).sort('name');
  return sendSuccess(res, shifts);
});

export const createShift = asyncHandler(async (req, res) => {
  const shift = await Shift.create({ ...req.body, organizationId: req.organizationId });
  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'CREATE',
    module: 'shifts',
    recordId: shift._id,
    summary: `Created shift ${shift.name} (${shift.startTime}-${shift.endTime})`,
    req,
  });
  return sendSuccess(res, shift, 'Shift created', 201);
});

export const updateShift = asyncHandler(async (req, res) => {
  const shift = await Shift.findOneAndUpdate(
    { _id: req.params.id, organizationId: req.organizationId },
    { $set: req.body },
    { new: true, runValidators: true }
  );
  if (!shift) throw new ApiError(404, 'Shift not found');
  return sendSuccess(res, shift, 'Shift updated');
});

export const archiveShift = asyncHandler(async (req, res) => {
  const shift = await Shift.findOneAndUpdate(
    { _id: req.params.id, organizationId: req.organizationId },
    { $set: { isArchived: true } },
    { new: true }
  );
  if (!shift) throw new ApiError(404, 'Shift not found');
  return sendSuccess(res, null, 'Shift archived');
});

export const listAssignments = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.organizationId, isActive: true };
  if (req.query.employeeId) filter.employeeId = req.query.employeeId;
  const assignments = await ShiftAssignment.find(filter)
    .populate('employeeId', 'fullName employeeCode departmentId')
    .populate('shiftId', 'name code startTime endTime isOvernight')
    .sort('-effectiveFrom');
  return sendSuccess(res, assignments);
});

export const assignShift = asyncHandler(async (req, res) => {
  const { employeeIds, departmentId, shiftId, effectiveFrom, effectiveTo, isRotational } = req.body;
  let targets = employeeIds || [];
  if (departmentId && targets.length === 0) {
    const deptEmps = await Employee.find({ organizationId: req.organizationId, departmentId, isArchived: false }).select('_id');
    targets = deptEmps.map((e) => e._id);
  }
  if (targets.length === 0) throw new ApiError(400, 'At least one employee or department is required');

  const docs = [];
  for (const empId of targets) {
    await ShiftAssignment.updateMany(
      { organizationId: req.organizationId, employeeId: empId, isActive: true },
      { $set: { isActive: false } }
    );
    const created = await ShiftAssignment.create({
      organizationId: req.organizationId,
      employeeId: empId,
      shiftId,
      effectiveFrom: effectiveFrom ? new Date(effectiveFrom) : new Date(),
      effectiveTo: effectiveTo ? new Date(effectiveTo) : null,
      isRotational: Boolean(isRotational),
      assignedBy: req.user._id,
    });
    docs.push(created);
  }

  return sendSuccess(res, docs, `Shift assigned to ${docs.length} employee(s)`, 201);
});

export const listSwapRequests = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.organizationId };
  const requests = await ShiftSwapRequest.find(filter)
    .populate('requesterEmployeeId', 'fullName employeeCode')
    .populate('targetEmployeeId', 'fullName employeeCode')
    .populate('requestedShiftId', 'name startTime endTime')
    .sort('-createdAt');
  return sendSuccess(res, requests);
});

export const createSwapRequest = asyncHandler(async (req, res) => {
  if (!req.user.employeeId) throw new ApiError(400, 'Employee profile required');
  const swap = await ShiftSwapRequest.create({
    organizationId: req.organizationId,
    requesterEmployeeId: req.user.employeeId,
    ...req.body,
  });
  return sendSuccess(res, swap, 'Shift swap request submitted', 201);
});

export const reviewSwapRequest = asyncHandler(async (req, res) => {
  const { action } = req.params;
  const swap = await ShiftSwapRequest.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!swap) throw new ApiError(404, 'Swap request not found');
  if (swap.status !== 'pending') throw new ApiError(400, 'Swap request already processed');

  swap.status = action === 'approve' ? 'approved' : 'rejected';
  swap.reviewedBy = req.user._id;
  swap.reviewedAt = new Date();
  swap.reviewComment = req.body.comment || '';
  await swap.save();

  if (swap.status === 'approved') {
    await ShiftAssignment.create({
      organizationId: req.organizationId,
      employeeId: swap.requesterEmployeeId,
      shiftId: swap.requestedShiftId,
      effectiveFrom: swap.swapDate,
      effectiveTo: swap.swapDate,
      assignedBy: req.user._id,
    });
  }

  return sendSuccess(res, swap, `Shift swap ${swap.status}`);
});
