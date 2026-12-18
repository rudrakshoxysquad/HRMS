import mongoose from 'mongoose';

const { Schema } = mongoose;

const expenseSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    title: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ['travel', 'food', 'accommodation', 'transport', 'office_purchases', 'other'],
      default: 'other',
    },
    expenseDate: { type: Date, required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    currency: { type: String, default: 'INR' },
    businessPurpose: { type: String, required: true },
    receiptFile: {
      fileName: String,
      originalName: String,
      mimeType: String,
      sizeBytes: Number,
      storagePath: String,
    },
    status: {
      type: String,
      enum: ['submitted', 'manager_approved', 'finance_approved', 'reimbursed', 'rejected'],
      default: 'submitted',
      index: true,
    },
    approvalHistory: [
      {
        stage: String,
        actorId: { type: Schema.Types.ObjectId, ref: 'User' },
        action: String,
        comment: String,
        timestamp: { type: Date, default: Date.now },
      },
    ],
    rejectionReason: { type: String, default: '' },
    reimbursedInPayrollRunId: { type: Schema.Types.ObjectId, ref: 'PayrollRun', default: null },
  },
  { timestamps: true }
);
expenseSchema.index({ organizationId: 1, employeeId: 1, status: 1 });

const reimbursementSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    expenseId: { type: Schema.Types.ObjectId, ref: 'Expense', required: true, unique: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    paymentMode: { type: String, enum: ['payroll', 'bank_transfer'], default: 'payroll' },
    payrollRunId: { type: Schema.Types.ObjectId, ref: 'PayrollRun', default: null },
    referenceNumber: { type: String, default: '' },
    paidAt: { type: Date, default: null },
    status: { type: String, enum: ['pending', 'included_in_payroll', 'paid'], default: 'pending' },
  },
  { timestamps: true }
);

const employeeLoanSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    loanType: { type: String, enum: ['salary_advance', 'personal_loan', 'emergency_loan'], default: 'salary_advance' },
    principalPaise: { type: Number, required: true, min: 100 },
    interestRateAnnualPercent: { type: Number, default: 0, min: 0 },
    tenureMonths: { type: Number, required: true, min: 1, max: 60 },
    monthlyInstallmentPaise: { type: Number, required: true, min: 1 },
    totalPayablePaise: { type: Number, required: true },
    outstandingBalancePaise: { type: Number, required: true },
    purpose: { type: String, required: true },
    startMonth: { type: Number, min: 1, max: 12 },
    startYear: { type: Number },
    status: {
      type: String,
      enum: ['pending', 'approved', 'active', 'closed', 'rejected'],
      default: 'pending',
      index: true,
    },
    installmentSchedule: [
      {
        installmentNumber: Number,
        month: Number,
        year: Number,
        amountPaise: Number,
        status: { type: String, enum: ['pending', 'deducted', 'paid_early'], default: 'pending' },
        payrollRunId: { type: Schema.Types.ObjectId, ref: 'PayrollRun', default: null },
        paidAt: { type: Date, default: null },
      },
    ],
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: '' },
  },
  { timestamps: true }
);
employeeLoanSchema.index({ organizationId: 1, employeeId: 1, status: 1 });

export const Expense = mongoose.model('Expense', expenseSchema);
export const Reimbursement = mongoose.model('Reimbursement', reimbursementSchema);
export const EmployeeLoan = mongoose.model('EmployeeLoan', employeeLoanSchema);
