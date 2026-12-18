import mongoose from 'mongoose';

const { Schema } = mongoose;

const salaryComponentSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    type: { type: String, enum: ['earning', 'deduction'], required: true },
    calculationType: { type: String, enum: ['fixed', 'percentage_of_basic', 'percentage_of_gross', 'formula'], default: 'fixed' },
    defaultValue: { type: Number, default: 0 }, // rupees or percent
    isTaxable: { type: Boolean, default: true },
    isStatutory: { type: Boolean, default: false },
    isPartOfBasic: { type: Boolean, default: false },
    prorateOnAttendance: { type: Boolean, default: true },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);
salaryComponentSchema.index({ organizationId: 1, code: 1 }, { unique: true });

const salaryStructureSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    description: { type: String, default: '' },
    components: [
      {
        componentId: { type: Schema.Types.ObjectId, ref: 'SalaryComponent' },
        code: String,
        name: String,
        type: { type: String, enum: ['earning', 'deduction'] },
        calculationType: { type: String, enum: ['fixed', 'percentage_of_basic', 'percentage_of_gross'], default: 'fixed' },
        value: { type: Number, required: true }, // paise for fixed, or percentage (e.g. 40 for 40%)
        prorateOnAttendance: { type: Boolean, default: true },
      },
    ],
    isDefault: { type: Boolean, default: false },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);
salaryStructureSchema.index({ organizationId: 1, code: 1 }, { unique: true });

const employeeSalarySchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    salaryStructureId: { type: Schema.Types.ObjectId, ref: 'SalaryStructure', default: null },
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date, default: null },
    monthlyCtcPaise: { type: Number, required: true, min: 0 },
    earnings: [
      {
        code: String,
        name: String,
        amountPaise: { type: Number, required: true, min: 0 },
        prorateOnAttendance: { type: Boolean, default: true },
        isTaxable: { type: Boolean, default: true },
      },
    ],
    fixedDeductions: [
      {
        code: String,
        name: String,
        amountPaise: { type: Number, required: true, min: 0 },
      },
    ],
    revisionReason: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);
employeeSalarySchema.index({ organizationId: 1, employeeId: 1, effectiveFrom: -1 });

const statutoryRuleSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    ruleType: {
      type: String,
      enum: ['EPF', 'ESI', 'PT', 'TDS', 'LWF', 'GRATUITY', 'BONUS', 'MIN_WAGES'],
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    financialYear: { type: String, required: true }, // e.g. '2026-2027'
    state: { type: String, default: 'ALL', trim: true }, // e.g. 'Karnataka', 'Maharashtra', 'ALL'
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date, default: null },
    isEnabled: { type: Boolean, default: true },
    config: {
      // Flexible effective-dated parameters — never permanently hardcoded
      employeeRatePercent: { type: Number, default: 0 },
      employerRatePercent: { type: Number, default: 0 },
      wageCeilingPaise: { type: Number, default: 0 },
      eligibilityCeilingPaise: { type: Number, default: 0 },
      minServiceYears: { type: Number, default: 0 },
      standardDeductionPaise: { type: Number, default: 0 },
      slabs: [
        {
          minPaise: { type: Number, default: 0 },
          maxPaise: { type: Number, default: null }, // null = infinity
          ratePercent: { type: Number, default: 0 },
          fixedAmountPaise: { type: Number, default: 0 },
        },
      ],
      notes: { type: String, default: '' },
    },
    changeHistory: [
      {
        changedBy: { type: Schema.Types.ObjectId, ref: 'User' },
        changedAt: { type: Date, default: Date.now },
        summary: String,
        previousConfig: Schema.Types.Mixed,
      },
    ],
  },
  { timestamps: true }
);
statutoryRuleSchema.index({ organizationId: 1, ruleType: 1, financialYear: 1, state: 1 });

const payrollRunSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true },
    periodLabel: { type: String, required: true }, // e.g. 'December 2026'
    payDate: { type: Date, default: null },
    status: {
      type: String,
      enum: ['draft', 'calculated', 'reviewed', 'approved', 'processed', 'locked'],
      default: 'draft',
      index: true,
    },
    totals: {
      employeeCount: { type: Number, default: 0 },
      grossEarningsPaise: { type: Number, default: 0 },
      totalDeductionsPaise: { type: Number, default: 0 },
      netPayPaise: { type: Number, default: 0 },
      employerContributionsPaise: { type: Number, default: 0 },
      reimbursementsPaise: { type: Number, default: 0 },
      loanRecoveriesPaise: { type: Number, default: 0 },
    },
    workflowHistory: [
      {
        fromStatus: String,
        toStatus: String,
        actorId: { type: Schema.Types.ObjectId, ref: 'User' },
        actorName: String,
        comment: String,
        timestamp: { type: Date, default: Date.now },
      },
    ],
    lockedAt: { type: Date, default: null },
    lockedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);
payrollRunSchema.index({ organizationId: 1, year: 1, month: 1 }, { unique: true });

const payrollEntrySchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    payrollRunId: { type: Schema.Types.ObjectId, ref: 'PayrollRun', required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    month: { type: Number, required: true },
    year: { type: Number, required: true },
    calendarDays: { type: Number, required: true },
    payableDays: { type: Number, required: true },
    unpaidLeaveDays: { type: Number, default: 0 },
    overtimeHours: { type: Number, default: 0 },
    earningsBreakdown: [
      {
        code: String,
        name: String,
        baseAmountPaise: Number,
        earnedAmountPaise: Number,
      },
    ],
    deductionsBreakdown: [
      {
        code: String,
        name: String,
        amountPaise: Number,
      },
    ],
    employerContributions: [
      {
        code: String,
        name: String,
        amountPaise: Number,
      },
    ],
    reimbursementsPaise: { type: Number, default: 0 },
    overtimePayPaise: { type: Number, default: 0 },
    bonusPaise: { type: Number, default: 0 },
    arrearsPaise: { type: Number, default: 0 },
    loanRecoveryPaise: { type: Number, default: 0 },
    grossEarningsPaise: { type: Number, required: true, default: 0 },
    totalDeductionsPaise: { type: Number, required: true, default: 0 },
    netPayPaise: { type: Number, required: true, default: 0 },
    adjustments: [
      {
        description: String,
        type: { type: String, enum: ['earning', 'deduction'] },
        amountPaise: Number,
        addedBy: { type: Schema.Types.ObjectId, ref: 'User' },
        addedAt: { type: Date, default: Date.now },
      },
    ],
    isReversed: { type: Boolean, default: false },
  },
  { timestamps: true }
);
payrollEntrySchema.index({ organizationId: 1, payrollRunId: 1, employeeId: 1 }, { unique: true });

const payslipSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    payrollRunId: { type: Schema.Types.ObjectId, ref: 'PayrollRun', required: true },
    payrollEntryId: { type: Schema.Types.ObjectId, ref: 'PayrollEntry', required: true, unique: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    payslipNumber: { type: String, required: true, unique: true },
    month: { type: Number, required: true },
    year: { type: Number, required: true },
    periodLabel: { type: String, required: true },
    snapshot: { type: Schema.Types.Mixed, required: true },
    generatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
payslipSchema.index({ organizationId: 1, employeeId: 1, year: -1, month: -1 });

export const SalaryComponent = mongoose.model('SalaryComponent', salaryComponentSchema);
export const SalaryStructure = mongoose.model('SalaryStructure', salaryStructureSchema);
export const EmployeeSalary = mongoose.model('EmployeeSalary', employeeSalarySchema);
export const StatutoryRule = mongoose.model('StatutoryRule', statutoryRuleSchema);
export const PayrollRun = mongoose.model('PayrollRun', payrollRunSchema);
export const PayrollEntry = mongoose.model('PayrollEntry', payrollEntrySchema);
export const Payslip = mongoose.model('Payslip', payslipSchema);
