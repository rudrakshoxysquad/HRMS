import mongoose from 'mongoose';

const { Schema } = mongoose;

const leaveTypeSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    isPaid: { type: Boolean, default: true },
    annualQuota: { type: Number, default: 12 },
    accrualFrequency: { type: String, enum: ['annual', 'monthly', 'quarterly', 'none'], default: 'annual' },
    allowHalfDay: { type: Boolean, default: true },
    allowCarryForward: { type: Boolean, default: false },
    maxCarryForwardDays: { type: Number, default: 0 },
    allowEncashment: { type: Boolean, default: false },
    maxEncashmentDays: { type: Number, default: 0 },
    requiresDocumentAfterDays: { type: Number, default: 0 },
    minNoticeDays: { type: Number, default: 0 },
    maxConsecutiveDays: { type: Number, default: 365 },
    applicableGender: { type: String, enum: ['all', 'male', 'female'], default: 'all' },
    approvalLevels: { type: Number, min: 1, max: 2, default: 1 }, // 1=Manager, 2=Manager+HR
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);
leaveTypeSchema.index({ organizationId: 1, code: 1 }, { unique: true });

const leavePolicySchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    leaveTypeId: { type: Schema.Types.ObjectId, ref: 'LeaveType', required: true },
    probationRestricted: { type: Boolean, default: false },
    includeWeekendsInCount: { type: Boolean, default: false },
    includeHolidaysInCount: { type: Boolean, default: false },
    allowNegativeBalance: { type: Boolean, default: false },
    isDefault: { type: Boolean, default: true },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const leaveBalanceSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    leaveTypeId: { type: Schema.Types.ObjectId, ref: 'LeaveType', required: true },
    year: { type: Number, required: true },
    allocated: { type: Number, default: 0 },
    carriedForward: { type: Number, default: 0 },
    accrued: { type: Number, default: 0 },
    used: { type: Number, default: 0 },
    pending: { type: Number, default: 0 },
    encashed: { type: Number, default: 0 },
    adjusted: { type: Number, default: 0 },
  },
  { timestamps: true }
);
leaveBalanceSchema.index({ organizationId: 1, employeeId: 1, leaveTypeId: 1, year: 1 }, { unique: true });

const leaveApplicationSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    leaveTypeId: { type: Schema.Types.ObjectId, ref: 'LeaveType', required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    isHalfDay: { type: Boolean, default: false },
    halfDaySession: { type: String, enum: ['first_half', 'second_half', ''], default: '' },
    totalDays: { type: Number, required: true, min: 0.5 },
    reason: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['pending', 'manager_approved', 'approved', 'rejected', 'cancelled'],
      default: 'pending',
      index: true,
    },
    currentApprovalLevel: { type: Number, default: 1 },
    requiredApprovalLevels: { type: Number, default: 1 },
    approvalHistory: [
      {
        level: Number,
        reviewerId: { type: Schema.Types.ObjectId, ref: 'User' },
        action: { type: String, enum: ['approved', 'rejected', 'cancelled'] },
        comment: String,
        timestamp: { type: Date, default: Date.now },
      },
    ],
    rejectionReason: { type: String, default: '' },
  },
  { timestamps: true }
);
leaveApplicationSchema.index({ organizationId: 1, employeeId: 1, startDate: 1, endDate: 1 });

const leaveTransactionSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    leaveTypeId: { type: Schema.Types.ObjectId, ref: 'LeaveType', required: true },
    leaveApplicationId: { type: Schema.Types.ObjectId, ref: 'LeaveApplication', default: null },
    year: { type: Number, required: true },
    type: {
      type: String,
      enum: ['allocation', 'accrual', 'debit', 'credit_reversal', 'carry_forward', 'encashment', 'adjustment'],
      required: true,
    },
    days: { type: Number, required: true },
    balanceAfter: { type: Number, required: true },
    notes: String,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

export const LeaveType = mongoose.model('LeaveType', leaveTypeSchema);
export const LeavePolicy = mongoose.model('LeavePolicy', leavePolicySchema);
export const LeaveBalance = mongoose.model('LeaveBalance', leaveBalanceSchema);
export const LeaveApplication = mongoose.model('LeaveApplication', leaveApplicationSchema);
export const LeaveTransaction = mongoose.model('LeaveTransaction', leaveTransactionSchema);
