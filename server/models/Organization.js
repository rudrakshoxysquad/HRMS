import mongoose from 'mongoose';

const { Schema } = mongoose;

const organizationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true, unique: true },
    legalName: { type: String, trim: true },
    logoUrl: { type: String, default: '' },
    registrationNumber: { type: String, trim: true },
    pan: { type: String, uppercase: true, trim: true },
    tan: { type: String, uppercase: true, trim: true },
    gstin: { type: String, uppercase: true, trim: true },
    email: { type: String, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    website: { type: String, trim: true },
    address: {
      line1: String,
      line2: String,
      city: String,
      state: String,
      country: { type: String, default: 'India' },
      postalCode: String,
    },
    timezone: { type: String, default: 'Asia/Kolkata' },
    currency: { type: String, default: 'INR' },
    financialYearStartMonth: { type: Number, min: 1, max: 12, default: 4 },
    workingHours: {
      startTime: { type: String, default: '09:30' },
      endTime: { type: String, default: '18:30' },
      dailyHours: { type: Number, default: 8 },
      weeklyOffDays: { type: [Number], default: [0, 6] }, // 0=Sun, 6=Sat
    },
    attendancePolicy: {
      gracePeriodMinutes: { type: Number, default: 15 },
      halfDayThresholdMinutes: { type: Number, default: 240 },
      fullDayThresholdMinutes: { type: Number, default: 450 },
      overtimeEligible: { type: Boolean, default: true },
      overtimeThresholdMinutes: { type: Number, default: 480 },
      allowManualRegularization: { type: Boolean, default: true },
    },
    payrollSettings: {
      payCycleDay: { type: Number, min: 1, max: 28, default: 1 },
      prorateOnCalendarDays: { type: Boolean, default: true },
      autoDeductUnpaidLeave: { type: Boolean, default: true },
      autoDeductLoanInstallments: { type: Boolean, default: true },
    },
    subscription: {
      plan: { type: String, enum: ['starter', 'growth', 'enterprise'], default: 'enterprise' },
      status: { type: String, enum: ['active', 'trial', 'suspended'], default: 'active' },
      maxEmployees: { type: Number, default: 10000 },
      enabledModules: { type: [String], default: [] },
    },
    isActive: { type: Boolean, default: true },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const branchSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    isHeadOffice: { type: Boolean, default: false },
    email: { type: String, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    timezone: { type: String, default: 'Asia/Kolkata' },
    address: {
      line1: String,
      city: String,
      state: String,
      country: { type: String, default: 'India' },
      postalCode: String,
    },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);
branchSchema.index({ organizationId: 1, code: 1 }, { unique: true });

const departmentSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', default: null },
    parentDepartmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    headEmployeeId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    description: { type: String, trim: true },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);
departmentSchema.index({ organizationId: 1, code: 1 }, { unique: true });

const designationSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    title: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    jobLevel: { type: String, default: 'L1', trim: true },
    description: { type: String, trim: true },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);
designationSchema.index({ organizationId: 1, code: 1 }, { unique: true });

const holidaySchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', default: null },
    name: { type: String, required: true, trim: true },
    date: { type: Date, required: true },
    type: { type: String, enum: ['national', 'regional', 'optional', 'company'], default: 'company' },
    year: { type: Number, required: true },
    description: String,
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);
holidaySchema.index({ organizationId: 1, year: 1, date: 1 });

const hrPolicySchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    title: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ['attendance', 'leave', 'payroll', 'conduct', 'expense', 'security', 'general'],
      default: 'general',
    },
    version: { type: String, default: '1.0' },
    effectiveDate: { type: Date, default: Date.now },
    content: { type: String, required: true },
    requiresAcknowledgement: { type: Boolean, default: false },
    acknowledgedBy: [{ type: Schema.Types.ObjectId, ref: 'Employee' }],
    isActive: { type: Boolean, default: true },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);
hrPolicySchema.index({ organizationId: 1, category: 1 });

export const Organization = mongoose.model('Organization', organizationSchema);
export const Branch = mongoose.model('Branch', branchSchema);
export const Department = mongoose.model('Department', departmentSchema);
export const Designation = mongoose.model('Designation', designationSchema);
export const Holiday = mongoose.model('Holiday', holidaySchema);
export const HrPolicy = mongoose.model('HrPolicy', hrPolicySchema);
