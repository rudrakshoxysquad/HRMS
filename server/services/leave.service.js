import {
  AttendanceRecord,
  Holiday,
  LeaveApplication,
  LeaveBalance,
  LeavePolicy,
  LeaveTransaction,
  LeaveType,
  Organization,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { getOrgDateString } from './attendance.service.js';

export function computeAvailableBalance(balanceDoc) {
  if (!balanceDoc) return 0;
  return (
    (balanceDoc.allocated || 0) +
    (balanceDoc.carriedForward || 0) +
    (balanceDoc.accrued || 0) +
    (balanceDoc.adjusted || 0) -
    (balanceDoc.used || 0) -
    (balanceDoc.pending || 0) -
    (balanceDoc.encashed || 0)
  );
}

/**
 * Counts effective leave days between startDate and endDate excluding weekly offs & holidays unless configured otherwise.
 */
export async function calculateEffectiveLeaveDays({
  organizationId,
  startDate,
  endDate,
  isHalfDay = false,
  leaveTypeId,
}) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    throw new ApiError(400, 'Invalid leave date range');
  }
  if (isHalfDay) {
    return { totalDays: 0.5, dates: [start] };
  }

  const [org, policy, holidays] = await Promise.all([
    Organization.findById(organizationId).select('workingHours timezone'),
    LeavePolicy.findOne({ organizationId, leaveTypeId, isArchived: false }),
    Holiday.find({
      organizationId,
      date: { $gte: start, $lte: end },
      isArchived: false,
    }),
  ]);

  const weeklyOffDays = org?.workingHours?.weeklyOffDays || [0, 6];
  const holidayDates = new Set(holidays.map((h) => h.date.toISOString().slice(0, 10)));

  const effectiveDates = [];
  const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
  const endUtc = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()));

  while (cursor <= endUtc) {
    const dayOfWeek = cursor.getUTCDay();
    const iso = cursor.toISOString().slice(0, 10);
    const isWeeklyOff = weeklyOffDays.includes(dayOfWeek);
    const isHoliday = holidayDates.has(iso);

    if (
      (!isWeeklyOff || policy?.includeWeekendsInCount) &&
      (!isHoliday || policy?.includeHolidaysInCount)
    ) {
      effectiveDates.push(new Date(cursor));
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  if (effectiveDates.length === 0) {
    throw new ApiError(400, 'Selected dates fall entirely on holidays or weekly offs');
  }

  return { totalDays: effectiveDates.length, dates: effectiveDates };
}

export async function applyLeave({ organizationId, employee, body, userId }) {
  const { leaveTypeId, startDate, endDate, isHalfDay, halfDaySession, reason } = body;
  const leaveType = await LeaveType.findOne({ _id: leaveTypeId, organizationId, isArchived: false });
  if (!leaveType) throw new ApiError(404, 'Leave type not found');

  if (isHalfDay && !leaveType.allowHalfDay) {
    throw new ApiError(400, `${leaveType.name} does not allow half-day applications`);
  }

  const start = new Date(startDate);
  const end = new Date(endDate || startDate);
  const year = start.getUTCFullYear();

  // Overlap check
  const overlapping = await LeaveApplication.findOne({
    organizationId,
    employeeId: employee._id,
    status: { $in: ['pending', 'manager_approved', 'approved'] },
    startDate: { $lte: end },
    endDate: { $gte: start },
  });
  if (overlapping) {
    throw new ApiError(409, 'Leave application overlaps with an existing active or pending leave', [], 'LEAVE_OVERLAP');
  }

  const { totalDays } = await calculateEffectiveLeaveDays({
    organizationId,
    startDate: start,
    endDate: end,
    isHalfDay,
    leaveTypeId,
  });

  if (totalDays > leaveType.maxConsecutiveDays) {
    throw new ApiError(400, `Cannot apply for more than ${leaveType.maxConsecutiveDays} consecutive days`);
  }

  const policy = await LeavePolicy.findOne({ organizationId, leaveTypeId, isArchived: false });
  if (policy?.probationRestricted && employee.status === 'probation') {
    throw new ApiError(403, `${leaveType.name} cannot be applied during probation`);
  }

  let balance = await LeaveBalance.findOne({
    organizationId,
    employeeId: employee._id,
    leaveTypeId,
    year,
  });

  if (!balance) {
    balance = await LeaveBalance.create({
      organizationId,
      employeeId: employee._id,
      leaveTypeId,
      year,
      allocated: leaveType.isPaid ? leaveType.annualQuota : 0,
    });
  }

  if (leaveType.isPaid && !policy?.allowNegativeBalance) {
    const available = computeAvailableBalance(balance);
    if (available < totalDays) {
      throw new ApiError(
        400,
        `Insufficient ${leaveType.name} balance. Available: ${available} days, Requested: ${totalDays} days.`,
        [],
        'INSUFFICIENT_LEAVE_BALANCE'
      );
    }
  }

  balance.pending += totalDays;
  await balance.save();

  const application = await LeaveApplication.create({
    organizationId,
    employeeId: employee._id,
    leaveTypeId,
    startDate: start,
    endDate: end,
    isHalfDay: Boolean(isHalfDay),
    halfDaySession: halfDaySession || '',
    totalDays,
    reason,
    requiredApprovalLevels: leaveType.approvalLevels || 1,
    currentApprovalLevel: 1,
    status: 'pending',
  });

  return application;
}

export async function finalizeLeaveAttendanceSync({ organizationId, application, leaveType, timezone = 'Asia/Kolkata' }) {
  const cursor = new Date(application.startDate);
  const end = new Date(application.endDate);
  const status = leaveType.isPaid ? 'paid_leave' : 'unpaid_leave';

  while (cursor <= end) {
    const attendanceDate = getOrgDateString(cursor, timezone);
    await AttendanceRecord.findOneAndUpdate(
      { organizationId, employeeId: application.employeeId, attendanceDate },
      {
        $set: {
          status: application.isHalfDay ? 'half_day' : status,
          source: 'leave_sync',
          notes: `Leave: ${leaveType.name}`,
        },
      },
      { upsert: true }
    );
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
}

export async function processLeaveDecision({ organizationId, applicationId, action, reviewer, comment = '' }) {
  const application = await LeaveApplication.findOne({ _id: applicationId, organizationId });
  if (!application) throw new ApiError(404, 'Leave application not found');

  if (!['pending', 'manager_approved'].includes(application.status)) {
    throw new ApiError(400, `Cannot ${action} leave in status ${application.status}`);
  }

  const year = application.startDate.getUTCFullYear();
  const [balance, leaveType, org] = await Promise.all([
    LeaveBalance.findOne({
      organizationId,
      employeeId: application.employeeId,
      leaveTypeId: application.leaveTypeId,
      year,
    }),
    LeaveType.findById(application.leaveTypeId),
    Organization.findById(organizationId).select('timezone'),
  ]);

  if (action === 'approve') {
    const isHrOrAdmin = ['super_admin', 'org_admin', 'hr_manager'].includes(reviewer.roleSlug);
    const needsMoreApproval =
      application.currentApprovalLevel < application.requiredApprovalLevels && !isHrOrAdmin;

    application.approvalHistory.push({
      level: application.currentApprovalLevel,
      reviewerId: reviewer._id,
      action: 'approved',
      comment,
    });

    if (needsMoreApproval) {
      application.currentApprovalLevel += 1;
      application.status = 'manager_approved';
      await application.save();
      return application;
    }

    application.status = 'approved';
    await application.save();

    if (balance) {
      balance.pending = Math.max(0, balance.pending - application.totalDays);
      balance.used += application.totalDays;
      await balance.save();

      await LeaveTransaction.create({
        organizationId,
        employeeId: application.employeeId,
        leaveTypeId: application.leaveTypeId,
        leaveApplicationId: application._id,
        year,
        type: 'debit',
        days: -application.totalDays,
        balanceAfter: computeAvailableBalance(balance),
        notes: `Leave approved (${application.totalDays} days)`,
        createdBy: reviewer._id,
      });
    }

    if (leaveType) {
      await finalizeLeaveAttendanceSync({
        organizationId,
        application,
        leaveType,
        timezone: org?.timezone || 'Asia/Kolkata',
      });
    }

    return application;
  }

  // Reject
  application.status = 'rejected';
  application.rejectionReason = comment || 'Rejected by reviewer';
  application.approvalHistory.push({
    level: application.currentApprovalLevel,
    reviewerId: reviewer._id,
    action: 'rejected',
    comment,
  });
  await application.save();

  if (balance) {
    balance.pending = Math.max(0, balance.pending - application.totalDays);
    await balance.save();
  }

  return application;
}
