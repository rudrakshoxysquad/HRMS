import ExcelJS from 'exceljs';
import {
  Employee,
  EmployeeSalary,
  Organization,
  PayrollEntry,
  PayrollRun,
  Payslip,
  SalaryComponent,
  SalaryStructure,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { hasPermission } from '../middleware/auth.middleware.js';
import { fromPaise, toPaise } from '../utils/money.js';
import { logAudit } from '../services/audit.service.js';
import { notifyOrganizationUsers } from '../services/notification.service.js';
import { calculatePayrollRun, transitionPayrollStatus } from '../services/payroll.service.js';
import { generatePayslipPdf } from '../services/pdf.service.js';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

// --- Salary Components & Structures ---
export const listComponents = asyncHandler(async (req, res) => {
  const items = await SalaryComponent.find({ organizationId: req.organizationId, isArchived: false }).sort('type name');
  return sendSuccess(res, items);
});

export const createComponent = asyncHandler(async (req, res) => {
  const item = await SalaryComponent.create({ ...req.body, organizationId: req.organizationId });
  return sendSuccess(res, item, 'Salary component created', 201);
});

export const listStructures = asyncHandler(async (req, res) => {
  const items = await SalaryStructure.find({ organizationId: req.organizationId, isArchived: false }).sort('name');
  return sendSuccess(res, items);
});

export const createStructure = asyncHandler(async (req, res) => {
  const item = await SalaryStructure.create({ ...req.body, organizationId: req.organizationId });
  return sendSuccess(res, item, 'Salary structure created', 201);
});

export const assignEmployeeSalary = asyncHandler(async (req, res) => {
  const { employeeId, salaryStructureId, monthlyCtcRupees, earnings, fixedDeductions, effectiveFrom, revisionReason } = req.body;
  const monthlyCtcPaise = toPaise(monthlyCtcRupees || 0);

  let computedEarnings = (earnings || []).map((e) => ({
    code: e.code,
    name: e.name,
    amountPaise: e.amountPaise !== undefined ? e.amountPaise : toPaise(e.amountRupees || 0),
    prorateOnAttendance: e.prorateOnAttendance !== false,
    isTaxable: e.isTaxable !== false,
  }));

  if (computedEarnings.length === 0 && salaryStructureId) {
    const structure = await SalaryStructure.findOne({ _id: salaryStructureId, organizationId: req.organizationId });
    if (!structure) throw new ApiError(404, 'Salary structure not found');

    const basicComp = structure.components.find((c) => c.code === 'BASIC');
    const basicPaise = basicComp
      ? basicComp.calculationType === 'percentage_of_gross'
        ? Math.round((monthlyCtcPaise * basicComp.value) / 100)
        : basicComp.value
      : Math.round(monthlyCtcPaise * 0.4);

    computedEarnings = structure.components
      .filter((c) => c.type === 'earning')
      .map((c) => {
        let amt = c.value;
        if (c.calculationType === 'percentage_of_gross') amt = Math.round((monthlyCtcPaise * c.value) / 100);
        else if (c.calculationType === 'percentage_of_basic') amt = Math.round((basicPaise * c.value) / 100);
        return {
          code: c.code,
          name: c.name,
          amountPaise: amt,
          prorateOnAttendance: c.prorateOnAttendance !== false,
          isTaxable: true,
        };
      });
  }

  await EmployeeSalary.updateMany(
    { organizationId: req.organizationId, employeeId, isActive: true },
    { $set: { isActive: false, effectiveTo: effectiveFrom ? new Date(effectiveFrom) : new Date() } }
  );

  const salary = await EmployeeSalary.create({
    organizationId: req.organizationId,
    employeeId,
    salaryStructureId: salaryStructureId || null,
    effectiveFrom: effectiveFrom ? new Date(effectiveFrom) : new Date(),
    monthlyCtcPaise,
    earnings: computedEarnings,
    fixedDeductions: (fixedDeductions || []).map((d) => ({
      code: d.code,
      name: d.name,
      amountPaise: d.amountPaise !== undefined ? d.amountPaise : toPaise(d.amountRupees || 0),
    })),
    revisionReason: revisionReason || '',
    createdBy: req.user._id,
  });

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'ASSIGN_SALARY',
    module: 'payroll',
    recordId: salary._id,
    summary: `Assigned salary (CTC INR ${fromPaise(monthlyCtcPaise)}) to employee ${employeeId}`,
    req,
  });

  return sendSuccess(res, salary, 'Employee salary assigned', 201);
});

export const listEmployeeSalaries = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.organizationId, isActive: true };
  if (req.query.employeeId) filter.employeeId = req.query.employeeId;
  const items = await EmployeeSalary.find(filter)
    .populate('employeeId', 'fullName employeeCode departmentId')
    .populate('salaryStructureId', 'name code')
    .sort('-effectiveFrom');
  return sendSuccess(res, items);
});

// --- Payroll Runs ---
export const listPayrollRuns = asyncHandler(async (req, res) => {
  const runs = await PayrollRun.find({ organizationId: req.organizationId }).sort('-year -month');
  return sendSuccess(res, runs);
});

export const createPayrollRun = asyncHandler(async (req, res) => {
  const month = Number(req.body.month);
  const year = Number(req.body.year);
  if (!month || month < 1 || month > 12 || !year) {
    throw new ApiError(400, 'Valid month (1-12) and year are required');
  }
  const periodLabel = `${MONTH_NAMES[month - 1]} ${year}`;
  const run = await PayrollRun.create({
    organizationId: req.organizationId,
    month,
    year,
    periodLabel,
    payDate: req.body.payDate ? new Date(req.body.payDate) : null,
    status: 'draft',
    workflowHistory: [
      {
        fromStatus: 'none',
        toStatus: 'draft',
        actorId: req.user._id,
        actorName: req.user.fullName,
        comment: 'Payroll run initialized',
      },
    ],
  });
  return sendSuccess(res, run, 'Payroll run created', 201);
});

export const getPayrollRunDetails = asyncHandler(async (req, res) => {
  const run = await PayrollRun.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!run) throw new ApiError(404, 'Payroll run not found');

  const entries = await PayrollEntry.find({ organizationId: req.organizationId, payrollRunId: run._id })
    .populate({
      path: 'employeeId',
      select: 'fullName employeeCode departmentId financialDetails.bankName financialDetails.accountNumber financialDetails.ifscCode',
      populate: { path: 'departmentId', select: 'name' },
    })
    .sort('createdAt');

  return sendSuccess(res, { run, entries });
});

export const calculatePayroll = asyncHandler(async (req, res) => {
  const run = await calculatePayrollRun({
    organizationId: req.organizationId,
    payrollRunId: req.params.id,
    actor: req.user,
  });

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'CALCULATE_PAYROLL',
    module: 'payroll',
    recordId: run._id,
    summary: `Calculated payroll for ${run.periodLabel} (${run.totals.employeeCount} employees)`,
    req,
  });

  return sendSuccess(res, run, 'Payroll calculated');
});

export const reviewPayroll = asyncHandler(async (req, res) => {
  const run = await transitionPayrollStatus({
    organizationId: req.organizationId,
    payrollRunId: req.params.id,
    targetStatus: 'reviewed',
    actor: req.user,
    comment: req.body.comment || 'Payroll reviewed',
  });
  return sendSuccess(res, run, 'Payroll marked as reviewed');
});

export const approvePayroll = asyncHandler(async (req, res) => {
  const run = await transitionPayrollStatus({
    organizationId: req.organizationId,
    payrollRunId: req.params.id,
    targetStatus: 'approved',
    actor: req.user,
    comment: req.body.comment || 'Payroll approved',
  });
  return sendSuccess(res, run, 'Payroll approved');
});

export const processPayroll = asyncHandler(async (req, res) => {
  const run = await transitionPayrollStatus({
    organizationId: req.organizationId,
    payrollRunId: req.params.id,
    targetStatus: 'processed',
    actor: req.user,
    comment: req.body.comment || 'Payroll processed and payslips generated',
  });

  await notifyOrganizationUsers({
    organizationId: req.organizationId,
    title: `Payslip Available — ${run.periodLabel}`,
    message: `Your payslip for ${run.periodLabel} has been generated and is ready for download.`,
    category: 'payroll',
    link: '/payroll',
  });

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'PROCESS_PAYROLL',
    module: 'payroll',
    recordId: run._id,
    summary: `Processed payroll for ${run.periodLabel}`,
    req,
  });

  return sendSuccess(res, run, 'Payroll processed and payslips generated');
});

export const lockPayroll = asyncHandler(async (req, res) => {
  const run = await transitionPayrollStatus({
    organizationId: req.organizationId,
    payrollRunId: req.params.id,
    targetStatus: 'locked',
    actor: req.user,
    comment: req.body.comment || 'Payroll permanently locked',
  });

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'LOCK_PAYROLL',
    module: 'payroll',
    recordId: run._id,
    summary: `Locked payroll for ${run.periodLabel}`,
    req,
  });

  return sendSuccess(res, run, 'Payroll locked');
});

export const adjustPayrollEntry = asyncHandler(async (req, res) => {
  const run = await PayrollRun.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!run) throw new ApiError(404, 'Payroll run not found');
  if (['processed', 'locked'].includes(run.status)) {
    throw new ApiError(409, 'Cannot adjust a processed or locked payroll run', [], 'PAYROLL_LOCKED');
  }

  const entry = await PayrollEntry.findOne({
    _id: req.params.entryId,
    payrollRunId: run._id,
    organizationId: req.organizationId,
  });
  if (!entry) throw new ApiError(404, 'Payroll entry not found');

  const { description, type, amountRupees } = req.body;
  const amountPaise = toPaise(amountRupees);
  entry.adjustments.push({ description, type, amountPaise, addedBy: req.user._id });

  if (type === 'earning') {
    entry.bonusPaise += amountPaise;
    entry.grossEarningsPaise += amountPaise;
  } else {
    entry.deductionsBreakdown.push({ code: 'ADJ', name: description || 'Adjustment', amountPaise });
    entry.totalDeductionsPaise += amountPaise;
  }
  entry.netPayPaise = Math.max(0, entry.grossEarningsPaise - entry.totalDeductionsPaise);
  await entry.save();

  // Recompute run totals
  const allEntries = await PayrollEntry.find({ payrollRunId: run._id });
  run.totals.grossEarningsPaise = allEntries.reduce((s, e) => s + e.grossEarningsPaise, 0);
  run.totals.totalDeductionsPaise = allEntries.reduce((s, e) => s + e.totalDeductionsPaise, 0);
  run.totals.netPayPaise = allEntries.reduce((s, e) => s + e.netPayPaise, 0);
  await run.save();

  return sendSuccess(res, entry, 'Payroll entry adjusted');
});

// --- Payslips & Exports ---
export const listPayslips = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.organizationId };
  const canReadOrg = hasPermission(req.permissions, ['payroll.read', 'payroll.manage']);

  if (!canReadOrg || req.query.mine === 'true') {
    if (!req.user.employeeId) throw new ApiError(400, 'Employee profile missing');
    filter.employeeId = req.user.employeeId;
  } else if (req.query.employeeId) {
    filter.employeeId = req.query.employeeId;
  }

  const payslips = await Payslip.find(filter)
    .populate('employeeId', 'fullName employeeCode')
    .sort('-year -month');
  return sendSuccess(res, payslips);
});

export const downloadPayslipPdf = asyncHandler(async (req, res) => {
  const payslip = await Payslip.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!payslip) throw new ApiError(404, 'Payslip not found');

  const isOwner = req.user.employeeId && String(req.user.employeeId) === String(payslip.employeeId);
  if (!isOwner && !hasPermission(req.permissions, ['payroll.read', 'payroll.manage'])) {
    throw new ApiError(403, 'Forbidden: cannot download another employee payslip');
  }

  const org = await Organization.findById(req.organizationId);
  const pdfBuffer = await generatePayslipPdf(payslip, org);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${payslip.payslipNumber}.pdf"`);
  return res.send(pdfBuffer);
});

export const exportBankTransfer = asyncHandler(async (req, res) => {
  const run = await PayrollRun.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!run) throw new ApiError(404, 'Payroll run not found');

  const entries = await PayrollEntry.find({ organizationId: req.organizationId, payrollRunId: run._id })
    .populate('employeeId', 'fullName employeeCode financialDetails');

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Bank Transfer');
  sheet.columns = [
    { header: 'Employee Code', key: 'employeeCode', width: 16 },
    { header: 'Account Holder', key: 'accountHolder', width: 24 },
    { header: 'Bank Name', key: 'bankName', width: 20 },
    { header: 'Account Number', key: 'accountNumber', width: 22 },
    { header: 'IFSC Code', key: 'ifscCode', width: 15 },
    { header: 'Net Pay (INR)', key: 'netPay', width: 16 },
    { header: 'Period', key: 'period', width: 18 },
  ];

  entries.forEach((e) => {
    const fin = e.employeeId?.financialDetails || {};
    sheet.addRow({
      employeeCode: e.employeeId?.employeeCode || '',
      accountHolder: fin.accountHolderName || e.employeeId?.fullName || '',
      bankName: fin.bankName || '',
      accountNumber: fin.accountNumber || '',
      ifscCode: fin.ifscCode || '',
      netPay: fromPaise(e.netPayPaise),
      period: run.periodLabel,
    });
  });

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="bank-transfer-${run.year}-${run.month}.csv"`);
  const buffer = await workbook.csv.writeBuffer();
  return res.send(buffer);
});
