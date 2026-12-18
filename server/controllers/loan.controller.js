import Decimal from 'decimal.js';
import { EmployeeLoan } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { hasPermission } from '../middleware/auth.middleware.js';
import { toPaise } from '../utils/money.js';
import { logAudit } from '../services/audit.service.js';

function buildInstallmentSchedule({ principalPaise, interestRateAnnualPercent = 0, tenureMonths, startMonth, startYear }) {
  const interestFactor = new Decimal(interestRateAnnualPercent).div(100).mul(tenureMonths).div(12);
  const totalPayablePaise = new Decimal(principalPaise)
    .mul(new Decimal(1).plus(interestFactor))
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    .toNumber();

  const baseInstallment = Math.floor(totalPayablePaise / tenureMonths);
  const remainder = totalPayablePaise - baseInstallment * tenureMonths;

  const schedule = [];
  let m = startMonth;
  let y = startYear;
  for (let i = 1; i <= tenureMonths; i += 1) {
    const amountPaise = i === tenureMonths ? baseInstallment + remainder : baseInstallment;
    schedule.push({
      installmentNumber: i,
      month: m,
      year: y,
      amountPaise,
      status: 'pending',
    });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }

  return {
    totalPayablePaise,
    monthlyInstallmentPaise: baseInstallment,
    schedule,
  };
}

export const listLoans = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.organizationId };
  const canManage = hasPermission(req.permissions, ['loans.manage']);
  if (!canManage || req.query.mine === 'true') {
    if (!req.user.employeeId) throw new ApiError(400, 'Employee profile missing');
    filter.employeeId = req.user.employeeId;
  } else if (req.query.employeeId) {
    filter.employeeId = req.query.employeeId;
  }
  if (req.query.status) filter.status = req.query.status;

  const loans = await EmployeeLoan.find(filter)
    .populate('employeeId', 'fullName employeeCode departmentId')
    .sort('-createdAt');
  return sendSuccess(res, loans);
});

export const createLoanRequest = asyncHandler(async (req, res) => {
  const employeeId = req.user.employeeId || req.body.employeeId;
  if (!employeeId) throw new ApiError(400, 'Employee profile required');

  const principalPaise = req.body.principalPaise !== undefined ? Number(req.body.principalPaise) : toPaise(req.body.principalRupees);
  const tenureMonths = Number(req.body.tenureMonths) || 1;
  const interestRateAnnualPercent = Number(req.body.interestRateAnnualPercent) || 0;
  const now = new Date();
  const startMonth = Number(req.body.startMonth) || now.getMonth() + 1;
  const startYear = Number(req.body.startYear) || now.getFullYear();

  const { totalPayablePaise, monthlyInstallmentPaise, schedule } = buildInstallmentSchedule({
    principalPaise,
    interestRateAnnualPercent,
    tenureMonths,
    startMonth,
    startYear,
  });

  const loan = await EmployeeLoan.create({
    organizationId: req.organizationId,
    employeeId,
    loanType: req.body.loanType || 'salary_advance',
    principalPaise,
    interestRateAnnualPercent,
    tenureMonths,
    monthlyInstallmentPaise,
    totalPayablePaise,
    outstandingBalancePaise: totalPayablePaise,
    purpose: req.body.purpose,
    startMonth,
    startYear,
    status: 'pending',
    installmentSchedule: schedule,
  });

  return sendSuccess(res, loan, 'Loan / advance request submitted', 201);
});

export const reviewLoan = asyncHandler(async (req, res) => {
  const { action } = req.params;
  const loan = await EmployeeLoan.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!loan) throw new ApiError(404, 'Loan record not found');
  if (loan.status !== 'pending') throw new ApiError(400, 'Loan has already been reviewed');

  if (action === 'approve') {
    loan.status = 'active';
    loan.approvedBy = req.user._id;
    loan.approvedAt = new Date();
  } else {
    loan.status = 'rejected';
    loan.rejectionReason = req.body.comment || 'Rejected';
  }
  await loan.save();

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: action === 'approve' ? 'APPROVE_LOAN' : 'REJECT_LOAN',
    module: 'loans',
    recordId: loan._id,
    summary: `${loan.status} loan request`,
    req,
  });

  return sendSuccess(res, loan, `Loan ${loan.status}`);
});

export const recordEarlyRepayment = asyncHandler(async (req, res) => {
  const loan = await EmployeeLoan.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!loan) throw new ApiError(404, 'Loan record not found');
  if (!['active', 'approved'].includes(loan.status)) {
    throw new ApiError(400, 'Only active loans accept repayments');
  }

  const amountPaise = req.body.amountPaise !== undefined ? Number(req.body.amountPaise) : toPaise(req.body.amountRupees);
  if (!amountPaise || amountPaise <= 0) throw new ApiError(400, 'Positive repayment amount required');

  const applied = Math.min(amountPaise, loan.outstandingBalancePaise);
  loan.outstandingBalancePaise -= applied;

  // Mark pending installments as paid_early if covered
  let remainingToMark = applied;
  for (const inst of loan.installmentSchedule) {
    if (inst.status === 'pending' && remainingToMark >= inst.amountPaise) {
      inst.status = 'paid_early';
      inst.paidAt = new Date();
      remainingToMark -= inst.amountPaise;
    }
  }

  if (loan.outstandingBalancePaise === 0) {
    loan.status = 'closed';
  }
  await loan.save();

  return sendSuccess(res, loan, 'Early repayment recorded');
});
