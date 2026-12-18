import mongoose from 'mongoose';

const { Schema } = mongoose;

const shiftSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    startTime: { type: String, required: true }, // 'HH:mm' e.g. '09:30' or '22:00'
    endTime: { type: String, required: true },   // 'HH:mm' e.g. '18:30' or '06:00'
    isOvernight: { type: Boolean, default: false },
    timezone: { type: String, default: 'Asia/Kolkata' },
    breakDurationMinutes: { type: Number, default: 60 },
    gracePeriodMinutes: { type: Number, default: 15 },
    standardWorkingMinutes: { type: Number, default: 480 },
    halfDayMinutes: { type: Number, default: 240 },
    overtimeEnabled: { type: Boolean, default: true },
    overtimeAfterMinutes: { type: Number, default: 480 },
    weeklyOffDays: { type: [Number], default: [0, 6] },
    isDefault: { type: Boolean, default: false },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);
shiftSchema.index({ organizationId: 1, code: 1 }, { unique: true });

const shiftAssignmentSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    shiftId: { type: Schema.Types.ObjectId, ref: 'Shift', required: true },
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date, default: null },
    isRotational: { type: Boolean, default: false },
    assignedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
shiftAssignmentSchema.index({ organizationId: 1, employeeId: 1, effectiveFrom: -1 });

const shiftSwapRequestSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    requesterEmployeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    targetEmployeeId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
    requestedShiftId: { type: Schema.Types.ObjectId, ref: 'Shift', required: true },
    swapDate: { type: Date, required: true },
    reason: { type: String, required: true },
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled'], default: 'pending' },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    reviewComment: String,
  },
  { timestamps: true }
);

const attendanceRecordSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    shiftId: { type: Schema.Types.ObjectId, ref: 'Shift', default: null },
    attendanceDate: { type: String, required: true }, // YYYY-MM-DD in org timezone
    checkInUtc: { type: Date, default: null },
    checkOutUtc: { type: Date, default: null },
    breaks: [
      {
        startUtc: { type: Date, required: true },
        endUtc: { type: Date, default: null },
        durationMinutes: { type: Number, default: 0 },
      },
    ],
    totalDurationMinutes: { type: Number, default: 0 },
    totalBreakMinutes: { type: Number, default: 0 },
    effectiveWorkingMinutes: { type: Number, default: 0 },
    overtimeMinutes: { type: Number, default: 0 },
    lateByMinutes: { type: Number, default: 0 },
    earlyLeaveMinutes: { type: Number, default: 0 },
    isLate: { type: Boolean, default: false },
    isEarlyDeparture: { type: Boolean, default: false },
    isMissingCheckout: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['present', 'absent', 'half_day', 'weekly_off', 'holiday', 'paid_leave', 'unpaid_leave', 'checked_in'],
      default: 'present',
      index: true,
    },
    source: { type: String, enum: ['web', 'mobile', 'hr_manual', 'leave_sync', 'system'], default: 'web' },
    isRegularized: { type: Boolean, default: false },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);
attendanceRecordSchema.index({ organizationId: 1, employeeId: 1, attendanceDate: 1 }, { unique: true });
attendanceRecordSchema.index({ organizationId: 1, attendanceDate: 1, status: 1 });

const attendanceCorrectionSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    attendanceRecordId: { type: Schema.Types.ObjectId, ref: 'AttendanceRecord', default: null },
    attendanceDate: { type: String, required: true },
    requestedCheckInUtc: { type: Date, required: true },
    requestedCheckOutUtc: { type: Date, required: true },
    reason: { type: String, required: true },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    reviewComment: String,
  },
  { timestamps: true }
);

export const Shift = mongoose.model('Shift', shiftSchema);
export const ShiftAssignment = mongoose.model('ShiftAssignment', shiftAssignmentSchema);
export const ShiftSwapRequest = mongoose.model('ShiftSwapRequest', shiftSwapRequestSchema);
export const AttendanceRecord = mongoose.model('AttendanceRecord', attendanceRecordSchema);
export const AttendanceCorrection = mongoose.model('AttendanceCorrection', attendanceCorrectionSchema);
