import {
  AttendanceRecord,
  AttendanceCorrection,
  Employee,
  Holiday,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js';
import { hasPermission } from '../middleware/auth.middleware.js';
import { logAudit } from '../services/audit.service.js';
import {
  calculateAttendanceMetrics,
  getOrgContext,
  getOrgDateString,
  resolveEmployeeShift,
} from '../services/attendance.service.js';

export const checkIn = asyncHandler(async (req, res) => {
  const employeeId = req.user.employeeId;
  if (!employeeId) throw new ApiError(400, 'Employee profile required to check in');

  const org = await getOrgContext(req.organizationId);
  const timezone = org?.timezone || 'Asia/Kolkata';
  const nowUtc = new Date();
  const attendanceDate = getOrgDateString(nowUtc, timezone);

  // Prevent duplicate active check-in
  const existing = await AttendanceRecord.findOne({
    organizationId: req.organizationId,
    employeeId,
    attendanceDate,
  });

  if (existing && existing.checkInUtc && !existing.checkOutUtc) {
    throw new ApiError(409, 'Already checked in for today. Please check out first.', [], 'DUPLICATE_CHECK_IN');
  }
  if (existing && existing.checkOutUtc) {
    throw new ApiError(409, 'Attendance for today is already completed.', [], 'ATTENDANCE_ALREADY_COMPLETED');
  }

  const shift = await resolveEmployeeShift(req.organizationId, employeeId, nowUtc);

  const record = await AttendanceRecord.findOneAndUpdate(
    { organizationId: req.organizationId, employeeId, attendanceDate },
    {
      $set: {
        shiftId: shift?._id || null,
        checkInUtc: nowUtc,
        status: 'checked_in',
        source: req.body.source === 'mobile' ? 'mobile' : 'web',
        notes: req.body.notes || '',
      },
    },
    { upsert: true, new: true }
  );

  return sendSuccess(res, record, 'Checked in successfully', 201);
});

export const checkOut = asyncHandler(async (req, res) => {
  const employeeId = req.user.employeeId;
  if (!employeeId) throw new ApiError(400, 'Employee profile required to check out');

  // Support overnight shifts by finding the latest open check-in record
  const record = await AttendanceRecord.findOne({
    organizationId: req.organizationId,
    employeeId,
    checkInUtc: { $ne: null },
    checkOutUtc: null,
  }).sort('-attendanceDate');

  if (!record) {
    throw new ApiError(400, 'No active check-in found. Please check in first.', [], 'INVALID_CHECK_OUT');
  }

  const nowUtc = new Date();
  if (nowUtc <= record.checkInUtc) {
    throw new ApiError(400, 'Check-out time must be after check-in time');
  }

  // Close any open break
  for (const brk of record.breaks) {
    if (!brk.endUtc) {
      brk.endUtc = nowUtc;
      brk.durationMinutes = Math.max(0, Math.round((nowUtc - brk.startUtc) / 60000));
    }
  }

  const org = await getOrgContext(req.organizationId);
  const shift = await resolveEmployeeShift(req.organizationId, employeeId, record.checkInUtc);

  const metrics = calculateAttendanceMetrics({
    checkInUtc: record.checkInUtc,
    checkOutUtc: nowUtc,
    breaks: record.breaks,
    shift,
    policy: org?.attendancePolicy || {},
    timezone: shift?.timezone || org?.timezone || 'Asia/Kolkata',
  });

  record.checkOutUtc = nowUtc;
  record.isMissingCheckout = false;
  Object.assign(record, metrics);
  await record.save();

  return sendSuccess(res, record, 'Checked out successfully');
});

export const startBreak = asyncHandler(async (req, res) => {
  const employeeId = req.user.employeeId;
  if (!employeeId) throw new ApiError(400, 'Employee profile required');

  const record = await AttendanceRecord.findOne({
    organizationId: req.organizationId,
    employeeId,
    checkInUtc: { $ne: null },
    checkOutUtc: null,
  }).sort('-attendanceDate');

  if (!record) throw new ApiError(400, 'Active check-in required before starting a break');
  if (record.breaks.some((b) => !b.endUtc)) {
    throw new ApiError(409, 'A break is already in progress');
  }

  record.breaks.push({ startUtc: new Date() });
  await record.save();
  return sendSuccess(res, record, 'Break started');
});

export const endBreak = asyncHandler(async (req, res) => {
  const employeeId = req.user.employeeId;
  if (!employeeId) throw new ApiError(400, 'Employee profile required');

  const record = await AttendanceRecord.findOne({
    organizationId: req.organizationId,
    employeeId,
    checkInUtc: { $ne: null },
    checkOutUtc: null,
  }).sort('-attendanceDate');

  if (!record) throw new ApiError(400, 'No active check-in found');
  const openBreak = record.breaks.find((b) => !b.endUtc);
  if (!openBreak) throw new ApiError(400, 'No active break in progress');

  const now = new Date();
  openBreak.endUtc = now;
  openBreak.durationMinutes = Math.max(0, Math.round((now - openBreak.startUtc) / 60000));
  record.totalBreakMinutes = record.breaks.reduce((sum, b) => sum + (b.durationMinutes || 0), 0);
  await record.save();
  return sendSuccess(res, record, 'Break ended');
});

export const getTodayAttendance = asyncHandler(async (req, res) => {
  const employeeId = req.user.employeeId;
  if (!employeeId) return sendSuccess(res, { record: null, shift: null });

  const org = await getOrgContext(req.organizationId);
  const timezone = org?.timezone || 'Asia/Kolkata';
  const attendanceDate = getOrgDateString(new Date(), timezone);

  // Check active open shift or today's record
  const record =
    (await AttendanceRecord.findOne({
      organizationId: req.organizationId,
      employeeId,
      checkInUtc: { $ne: null },
      checkOutUtc: null,
    }).sort('-attendanceDate')) ||
    (await AttendanceRecord.findOne({
      organizationId: req.organizationId,
      employeeId,
      attendanceDate,
    }));

  const shift = await resolveEmployeeShift(req.organizationId, employeeId);
  return sendSuccess(res, { record, shift, attendanceDate, timezone });
});

export const listAttendance = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(req.query, '-attendanceDate');
  const filter = { organizationId: req.organizationId };

  const canReadOrg = hasPermission(req.permissions, ['attendance.read', 'attendance.manage']);
  if (!canReadOrg || req.query.mine === 'true') {
    if (!req.user.employeeId) throw new ApiError(400, 'Employee profile missing');
    filter.employeeId = req.user.employeeId;
  } else if (req.query.employeeId) {
    filter.employeeId = req.query.employeeId;
  }

  if (req.query.status) filter.status = req.query.status;
  if (req.query.startDate || req.query.endDate) {
    filter.attendanceDate = {};
    if (req.query.startDate) filter.attendanceDate.$gte = req.query.startDate;
    if (req.query.endDate) filter.attendanceDate.$lte = req.query.endDate;
  }

  if (req.query.departmentId && canReadOrg) {
    const deptEmployees = await Employee.find({
      organizationId: req.organizationId,
      departmentId: req.query.departmentId,
    }).select('_id');
    filter.employeeId = { $in: deptEmployees.map((e) => e._id) };
  }

  const [items, total] = await Promise.all([
    AttendanceRecord.find(filter)
      .populate('employeeId', 'fullName employeeCode departmentId')
      .populate('shiftId', 'name startTime endTime isOvernight')
      .sort(sort)
      .skip(skip)
      .limit(limit),
    AttendanceRecord.countDocuments(filter),
  ]);

  return sendSuccess(res, items, 'Attendance records fetched', 200, buildPaginationMeta(total, page, limit));
});

export const getAttendanceSummary = asyncHandler(async (req, res) => {
  const month = Number(req.query.month) || new Date().getMonth() + 1;
  const year = Number(req.query.year) || new Date().getFullYear();
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = `${year}-${String(month).padStart(2, '0')}-31`;

  const filter = {
    organizationId: req.organizationId,
    attendanceDate: { $gte: startDate, $lte: endDate },
  };
  const canReadOrg = hasPermission(req.permissions, ['attendance.read', 'attendance.manage']);
  if (!canReadOrg || req.query.mine === 'true') {
    filter.employeeId = req.user.employeeId;
  } else if (req.query.employeeId) {
    filter.employeeId = req.query.employeeId;
  }

  const records = await AttendanceRecord.find(filter);
  const summary = {
    month,
    year,
    totalRecords: records.length,
    presentDays: records.filter((r) => r.status === 'present').length,
    halfDays: records.filter((r) => r.status === 'half_day').length,
    absentDays: records.filter((r) => r.status === 'absent').length,
    paidLeaveDays: records.filter((r) => r.status === 'paid_leave').length,
    unpaidLeaveDays: records.filter((r) => r.status === 'unpaid_leave').length,
    lateCount: records.filter((r) => r.isLate).length,
    earlyDepartureCount: records.filter((r) => r.isEarlyDeparture).length,
    totalWorkingMinutes: records.reduce((s, r) => s + (r.effectiveWorkingMinutes || 0), 0),
    totalOvertimeMinutes: records.reduce((s, r) => s + (r.overtimeMinutes || 0), 0),
  };
  const workingTracked = summary.presentDays + summary.halfDays + summary.absentDays;
  summary.attendancePercentage =
    workingTracked > 0
      ? Math.round(((summary.presentDays + summary.halfDays * 0.5) / workingTracked) * 1000) / 10
      : 100;

  return sendSuccess(res, summary);
});

export const getAttendanceCalendar = asyncHandler(async (req, res) => {
  const month = Number(req.query.month) || new Date().getMonth() + 1;
  const year = Number(req.query.year) || new Date().getFullYear();
  const employeeId = req.query.employeeId || req.user.employeeId;
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = `${year}-${String(month).padStart(2, '0')}-31`;

  const [records, holidays] = await Promise.all([
    AttendanceRecord.find({
      organizationId: req.organizationId,
      employeeId,
      attendanceDate: { $gte: startDate, $lte: endDate },
    }).sort('attendanceDate'),
    Holiday.find({
      organizationId: req.organizationId,
      year,
      isArchived: false,
    }),
  ]);

  return sendSuccess(res, { month, year, records, holidays });
});

export const requestCorrection = asyncHandler(async (req, res) => {
  const employeeId = req.user.employeeId;
  if (!employeeId) throw new ApiError(400, 'Employee profile required');

  const { attendanceDate, requestedCheckInUtc, requestedCheckOutUtc, reason } = req.body;
  const existingRecord = await AttendanceRecord.findOne({
    organizationId: req.organizationId,
    employeeId,
    attendanceDate,
  });

  const correction = await AttendanceCorrection.create({
    organizationId: req.organizationId,
    employeeId,
    attendanceRecordId: existingRecord?._id || null,
    attendanceDate,
    requestedCheckInUtc: new Date(requestedCheckInUtc),
    requestedCheckOutUtc: new Date(requestedCheckOutUtc),
    reason,
  });

  return sendSuccess(res, correction, 'Correction request submitted', 201);
});

export const listCorrections = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { organizationId: req.organizationId };
  if (!hasPermission(req.permissions, ['attendance.read', 'attendance.manage'])) {
    filter.employeeId = req.user.employeeId;
  }
  if (req.query.status) filter.status = req.query.status;

  const [items, total] = await Promise.all([
    AttendanceCorrection.find(filter)
      .populate('employeeId', 'fullName employeeCode')
      .sort('-createdAt')
      .skip(skip)
      .limit(limit),
    AttendanceCorrection.countDocuments(filter),
  ]);

  return sendSuccess(res, items, 'Correction requests fetched', 200, buildPaginationMeta(total, page, limit));
});

export const reviewCorrection = asyncHandler(async (req, res) => {
  const { action } = req.params; // 'approve' or 'reject'
  const correction = await AttendanceCorrection.findOne({
    _id: req.params.id,
    organizationId: req.organizationId,
  });
  if (!correction) throw new ApiError(404, 'Correction request not found');
  if (correction.status !== 'pending') throw new ApiError(400, 'Correction request already reviewed');

  if (action === 'approve') {
    const org = await getOrgContext(req.organizationId);
    const shift = await resolveEmployeeShift(req.organizationId, correction.employeeId, correction.requestedCheckInUtc);
    const metrics = calculateAttendanceMetrics({
      checkInUtc: correction.requestedCheckInUtc,
      checkOutUtc: correction.requestedCheckOutUtc,
      breaks: [],
      shift,
      policy: org?.attendancePolicy || {},
      timezone: shift?.timezone || org?.timezone || 'Asia/Kolkata',
    });

    await AttendanceRecord.findOneAndUpdate(
      {
        organizationId: req.organizationId,
        employeeId: correction.employeeId,
        attendanceDate: correction.attendanceDate,
      },
      {
        $set: {
          shiftId: shift?._id || null,
          checkInUtc: correction.requestedCheckInUtc,
          checkOutUtc: correction.requestedCheckOutUtc,
          isRegularized: true,
          isMissingCheckout: false,
          source: 'hr_manual',
          ...metrics,
        },
      },
      { upsert: true, new: true }
    );
    correction.status = 'approved';
  } else {
    correction.status = 'rejected';
  }

  correction.reviewedBy = req.user._id;
  correction.reviewedAt = new Date();
  correction.reviewComment = req.body.comment || '';
  await correction.save();

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: action === 'approve' ? 'APPROVE' : 'REJECT',
    module: 'attendance',
    recordId: correction._id,
    summary: `${action}d attendance correction for ${correction.attendanceDate}`,
    req,
  });

  return sendSuccess(res, correction, `Correction request ${correction.status}`);
});

export const hrRegularizeAttendance = asyncHandler(async (req, res) => {
  const { employeeId, attendanceDate, checkInUtc, checkOutUtc, status, notes } = req.body;
  const org = await getOrgContext(req.organizationId);
  const shift = await resolveEmployeeShift(req.organizationId, employeeId);

  let metrics = { status: status || 'present' };
  if (checkInUtc && checkOutUtc) {
    metrics = calculateAttendanceMetrics({
      checkInUtc,
      checkOutUtc,
      breaks: [],
      shift,
      policy: org?.attendancePolicy || {},
      timezone: shift?.timezone || org?.timezone || 'Asia/Kolkata',
    });
    if (status) metrics.status = status;
  }

  const prev = await AttendanceRecord.findOne({
    organizationId: req.organizationId,
    employeeId,
    attendanceDate,
  });

  const record = await AttendanceRecord.findOneAndUpdate(
    { organizationId: req.organizationId, employeeId, attendanceDate },
    {
      $set: {
        shiftId: shift?._id || null,
        ...(checkInUtc ? { checkInUtc: new Date(checkInUtc) } : {}),
        ...(checkOutUtc ? { checkOutUtc: new Date(checkOutUtc) } : {}),
        ...metrics,
        isRegularized: true,
        source: 'hr_manual',
        notes: notes || 'Manual HR regularization',
      },
    },
    { upsert: true, new: true }
  );

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'REGULARIZE',
    module: 'attendance',
    recordId: record._id,
    summary: `HR regularized attendance for employee ${employeeId} on ${attendanceDate}`,
    previousValue: prev?.toObject() || null,
    newValue: record.toObject(),
    req,
  });

  return sendSuccess(res, record, 'Attendance regularized');
});
