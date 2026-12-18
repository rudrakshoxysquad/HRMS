import { Shift, ShiftAssignment, Organization } from '../models/index.js';

/**
 * Formats a UTC Date into YYYY-MM-DD in the given IANA timezone.
 */
export function getOrgDateString(date = new Date(), timezone = 'Asia/Kolkata') {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return new Date(date).toISOString().slice(0, 10);
  }
}

/**
 * Parses HH:mm string to minutes from midnight [0..1439].
 */
export function parseTimeToMinutes(hhmm = '09:30') {
  const [h, m] = String(hhmm).split(':').map((n) => Number.parseInt(n, 10) || 0);
  return h * 60 + m;
}

/**
 * Gets local minutes from midnight for a UTC date in the given timezone.
 */
export function getLocalMinutesOfDay(utcDate, timezone = 'Asia/Kolkata') {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(utcDate);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value || 0);
    const minute = Number(parts.find((p) => p.type === 'minute')?.value || 0);
    return (hour === 24 ? 0 : hour) * 60 + minute;
  } catch {
    const d = new Date(utcDate);
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  }
}

/**
 * Pure calculation for attendance durations, overnight shift handling, late/early, overtime, and status.
 */
export function calculateAttendanceMetrics({
  checkInUtc,
  checkOutUtc,
  breaks = [],
  shift = null,
  policy = {},
  timezone = 'Asia/Kolkata',
}) {
  const startMs = new Date(checkInUtc).getTime();
  const endMs = new Date(checkOutUtc).getTime();
  const totalDurationMinutes = Math.max(0, Math.round((endMs - startMs) / 60000));

  let totalBreakMinutes = 0;
  for (const brk of breaks) {
    if (brk.startUtc && brk.endUtc) {
      totalBreakMinutes += Math.max(
        0,
        Math.round((new Date(brk.endUtc).getTime() - new Date(brk.startUtc).getTime()) / 60000)
      );
    }
  }

  const effectiveWorkingMinutes = Math.max(0, totalDurationMinutes - totalBreakMinutes);

  const shiftStartStr = shift?.startTime || '09:30';
  const shiftEndStr = shift?.endTime || '18:30';
  const shiftStartMin = parseTimeToMinutes(shiftStartStr);
  const rawShiftEndMin = parseTimeToMinutes(shiftEndStr);
  const isOvernight = Boolean(shift?.isOvernight) || rawShiftEndMin <= shiftStartMin;
  const shiftEndMin = isOvernight ? rawShiftEndMin + 1440 : rawShiftEndMin;

  const gracePeriod = shift?.gracePeriodMinutes ?? policy.gracePeriodMinutes ?? 15;
  const halfDayThreshold = shift?.halfDayMinutes ?? policy.halfDayThresholdMinutes ?? 240;
  const fullDayThreshold = shift?.standardWorkingMinutes ?? policy.fullDayThresholdMinutes ?? 450;
  const overtimeEnabled = shift?.overtimeEnabled ?? policy.overtimeEligible ?? true;
  const overtimeAfter = shift?.overtimeAfterMinutes ?? policy.overtimeThresholdMinutes ?? 480;

  let checkInLocalMin = getLocalMinutesOfDay(new Date(checkInUtc), timezone);
  // If overnight shift starting e.g. 22:00 and employee checked in after midnight (e.g. 00:15), normalize +1440
  if (isOvernight && checkInLocalMin < shiftStartMin - 360) {
    checkInLocalMin += 1440;
  }

  let checkOutLocalMin = getLocalMinutesOfDay(new Date(checkOutUtc), timezone);
  if (isOvernight && checkOutLocalMin < checkInLocalMin) {
    checkOutLocalMin += 1440;
  } else if (checkOutLocalMin < checkInLocalMin && totalDurationMinutes > 0) {
    // Overnight checkout on non-overnight marked shift
    checkOutLocalMin += 1440;
  }

  const isLate = checkInLocalMin > shiftStartMin + gracePeriod;
  const lateByMinutes = isLate ? checkInLocalMin - shiftStartMin : 0;

  const earlyRaw = shiftEndMin - checkOutLocalMin;
  const earlyLeaveMinutes = earlyRaw > 0 ? earlyRaw : 0;
  const isEarlyDeparture = earlyLeaveMinutes > 0;

  const overtimeMinutes =
    overtimeEnabled && effectiveWorkingMinutes > overtimeAfter
      ? effectiveWorkingMinutes - overtimeAfter
      : 0;

  let status = 'present';
  if (effectiveWorkingMinutes < halfDayThreshold) {
    status = 'absent';
  } else if (effectiveWorkingMinutes < fullDayThreshold) {
    status = 'half_day';
  }

  return {
    totalDurationMinutes,
    totalBreakMinutes,
    effectiveWorkingMinutes,
    overtimeMinutes,
    lateByMinutes,
    earlyLeaveMinutes,
    isLate,
    isEarlyDeparture,
    status,
  };
}

export async function resolveEmployeeShift(organizationId, employeeId, date = new Date()) {
  const assignment = await ShiftAssignment.findOne({
    organizationId,
    employeeId,
    isActive: true,
    effectiveFrom: { $lte: date },
    $or: [{ effectiveTo: null }, { effectiveTo: { $gte: date } }],
  })
    .sort('-effectiveFrom')
    .populate('shiftId');

  if (assignment?.shiftId) return assignment.shiftId;

  const defaultShift = await Shift.findOne({ organizationId, isDefault: true, isArchived: false });
  if (defaultShift) return defaultShift;

  return Shift.findOne({ organizationId, isArchived: false });
}

export async function getOrgContext(organizationId) {
  return Organization.findById(organizationId).select('timezone attendancePolicy workingHours');
}
