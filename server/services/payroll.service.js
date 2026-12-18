import {
  AttendanceRecord,
  Employee,
  EmployeeLoan,
  EmployeeSalary,
  Expense,
  Organization,
  PayrollEntry,
  PayrollRun,
  Payslip,
  Reimbursement,
  StatutoryRule,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { percentOfPaise, proratePaise } from '../utils/money.js';

const VALID_TRANSITIONS = {
  draft: ['calculated'],
  calculated: ['reviewed', 'calculated'],
  reviewed: ['approved', 'calculated'],
  approved: ['processed'],
  processed: ['locked'],
  locked: [],
};

export function getFinancialYearLabel(year, month, fyStartMonth = 4) {
  const startYear = month >= fyStartMonth ? year : year - 1;
  return `${startYear}-${startYear + 1}`;
}

export function getDaysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Evaluates a list of effective-dated StatutoryRule documents for one employee's monthly gross & basic.
 * Never uses permanently hardcoded rates: only rules stored & enabled in StatutoryRule are applied.
 */
export function evaluateStatutoryRules({
  rules = [],
  basicPaise = 0,
  grossPaise = 0,
  employeeState = 'ALL',
  taxRegime = 'new',
}) {
  const deductions = [];
  const employerContributions = [];

  for (const rule of rules) {
    if (!rule.isEnabled) continue;
    const ruleState = (rule.state || 'ALL').toLowerCase();
    const empState = (employeeState || 'ALL').toLowerCase();
    if (ruleState !== 'all' && empState !== 'all' && ruleState !== empState) {
      continue;
    }

    const cfg = rule.config || {};

    if (rule.ruleType === 'EPF') {
      const ceiling = cfg.wageCeilingPaise > 0 ? Math.min(basicPaise, cfg.wageCeilingPaise) : basicPaise;
      const empAmt = percentOfPaise(ceiling, cfg.employeeRatePercent || 0);
      const erAmt = percentOfPaise(ceiling, cfg.employerRatePercent || 0);
      if (empAmt > 0) deductions.push({ code: 'EPF', name: rule.name || 'Employee PF', amountPaise: empAmt });
      if (erAmt > 0) employerContributions.push({ code: 'EPF_ER', name: 'Employer PF', amountPaise: erAmt });
    } else if (rule.ruleType === 'ESI') {
      if (cfg.eligibilityCeilingPaise > 0 && grossPaise > cfg.eligibilityCeilingPaise) {
        continue;
      }
      const empAmt = percentOfPaise(grossPaise, cfg.employeeRatePercent || 0);
      const erAmt = percentOfPaise(grossPaise, cfg.employerRatePercent || 0);
      if (empAmt > 0) deductions.push({ code: 'ESI', name: rule.name || 'Employee ESI', amountPaise: empAmt });
      if (erAmt > 0) employerContributions.push({ code: 'ESI_ER', name: 'Employer ESI', amountPaise: erAmt });
    } else if (rule.ruleType === 'PT') {
      const matchingSlab = (cfg.slabs || []).find((s) => {
        const minOk = grossPaise >= (s.minPaise || 0);
        const maxOk = s.maxPaise === null || s.maxPaise === undefined || grossPaise <= s.maxPaise;
        return minOk && maxOk;
      });
      const ptAmount = matchingSlab?.fixedAmountPaise || 0;
      if (ptAmount > 0) {
        deductions.push({ code: 'PT', name: rule.name || 'Professional Tax', amountPaise: ptAmount });
      }
    } else if (rule.ruleType === 'LWF') {
      const empAmt = cfg.slabs?.[0]?.fixedAmountPaise || percentOfPaise(grossPaise, cfg.employeeRatePercent || 0);
      const erAmt = percentOfPaise(grossPaise, cfg.employerRatePercent || 0);
      if (empAmt > 0) deductions.push({ code: 'LWF', name: rule.name || 'Labour Welfare Fund', amountPaise: empAmt });
      if (erAmt > 0) employerContributions.push({ code: 'LWF_ER', name: 'Employer LWF', amountPaise: erAmt });
    } else if (rule.ruleType === 'TDS') {
      // Annualized progressive slab TDS calculation using configured slabs
      const annualGross = grossPaise * 12;
      const stdDed = taxRegime === 'new' ? cfg.standardDeductionPaise || 0 : 0;
      const taxableAnnual = Math.max(0, annualGross - stdDed);
      let annualTax = 0;

      const sortedSlabs = [...(cfg.slabs || [])].sort((a, b) => (a.minPaise || 0) - (b.minPaise || 0));
      for (const slab of sortedSlabs) {
        const min = slab.minPaise || 0;
        const max = slab.maxPaise === null || slab.maxPaise === undefined ? Infinity : slab.maxPaise;
        if (taxableAnnual > min) {
          const taxableInSlab = Math.min(taxableAnnual, max) - min;
          annualTax += percentOfPaise(taxableInSlab, slab.ratePercent || 0);
        }
      }
      const monthlyTds = Math.round(annualTax / 12);
      if (monthlyTds > 0) {
        deductions.push({ code: 'TDS', name: rule.name || 'Income Tax (TDS)', amountPaise: monthlyTds });
      }
    }
  }

  return { deductions, employerContributions };
}

export async function calculatePayrollRun({ organizationId, payrollRunId, actor }) {
  const run = await PayrollRun.findOne({ _id: payrollRunId, organizationId });
  if (!run) throw new ApiError(404, 'Payroll run not found');
  if (run.status === 'locked' || run.status === 'processed') {
    throw new ApiError(409, `Cannot recalculate payroll in status '${run.status}'`, [], 'PAYROLL_LOCKED');
  }

  const org = await Organization.findById(organizationId);
  const calendarDays = getDaysInMonth(run.year, run.month);
  const periodStart = new Date(Date.UTC(run.year, run.month - 1, 1));
  const periodEnd = new Date(Date.UTC(run.year, run.month - 1, calendarDays, 23, 59, 59));
  const startDateStr = `${run.year}-${String(run.month).padStart(2, '0')}-01`;
  const endDateStr = `${run.year}-${String(run.month).padStart(2, '0')}-${String(calendarDays).padStart(2, '0')}`;
  const fyLabel = getFinancialYearLabel(run.year, run.month, org?.financialYearStartMonth || 4);

  const [employees, statutoryRules] = await Promise.all([
    Employee.find({
      organizationId,
      isArchived: false,
      status: { $in: ['active', 'probation', 'on_leave', 'notice_period'] },
      joiningDate: { $lte: periodEnd },
    }).populate('branchId', 'address'),
    StatutoryRule.find({
      organizationId,
      financialYear: fyLabel,
      isEnabled: true,
      effectiveFrom: { $lte: periodEnd },
      $or: [{ effectiveTo: null }, { effectiveTo: { $gte: periodStart } }],
    }),
  ]);

  let totalGross = 0;
  let totalDeductions = 0;
  let totalNet = 0;
  let totalEmployer = 0;
  let totalReimb = 0;
  let totalLoanRec = 0;
  let processedCount = 0;

  // Clear previous draft/calculated entries before fresh calculation
  await PayrollEntry.deleteMany({ organizationId, payrollRunId: run._id });

  for (const emp of employees) {
    const salary = await EmployeeSalary.findOne({
      organizationId,
      employeeId: emp._id,
      effectiveFrom: { $lte: periodEnd },
      $or: [{ effectiveTo: null }, { effectiveTo: { $gte: periodStart } }],
    }).sort('-effectiveFrom');

    if (!salary) continue;

    const [attendanceRecords, approvedExpenses, activeLoans] = await Promise.all([
      AttendanceRecord.find({
        organizationId,
        employeeId: emp._id,
        attendanceDate: { $gte: startDateStr, $lte: endDateStr },
      }),
      Expense.find({
        organizationId,
        employeeId: emp._id,
        status: 'finance_approved',
        reimbursedInPayrollRunId: null,
      }),
      EmployeeLoan.find({
        organizationId,
        employeeId: emp._id,
        status: { $in: ['approved', 'active'] },
        outstandingBalancePaise: { $gt: 0 },
      }),
    ]);

    let unpaidLeaveDays = 0;
    let overtimeMinutes = 0;
    for (const rec of attendanceRecords) {
      if (rec.status === 'unpaid_leave' || rec.status === 'absent') unpaidLeaveDays += 1;
      else if (rec.status === 'half_day') unpaidLeaveDays += 0.5;
      overtimeMinutes += rec.overtimeMinutes || 0;
    }

    const payableDays = Math.max(0, calendarDays - unpaidLeaveDays);

    const earningsBreakdown = salary.earnings.map((e) => {
      const earnedAmountPaise = e.prorateOnAttendance
        ? proratePaise(e.amountPaise, payableDays, calendarDays)
        : e.amountPaise;
      return {
        code: e.code,
        name: e.name,
        baseAmountPaise: e.amountPaise,
        earnedAmountPaise,
      };
    });

    const baseEarningsSum = earningsBreakdown.reduce((s, e) => s + e.earnedAmountPaise, 0);
    const basicItem = earningsBreakdown.find((e) => e.code === 'BASIC');
    const basicEarnedPaise = basicItem ? basicItem.earnedAmountPaise : Math.round(baseEarningsSum * 0.4);

    // Overtime pay calculation based on hourly rate if org enables overtime
    const overtimeHours = Math.round((overtimeMinutes / 60) * 100) / 100;
    const hourlyRatePaise = Math.round(salary.monthlyCtcPaise / (calendarDays * 8));
    const overtimePayPaise =
      org?.attendancePolicy?.overtimeEligible && overtimeHours > 0
        ? Math.round(hourlyRatePaise * overtimeHours)
        : 0;

    const reimbursementsPaise = approvedExpenses.reduce((s, ex) => s + (ex.amountPaise || 0), 0);

    // Loan recovery for this (month, year)
    let loanRecoveryPaise = 0;
    if (org?.payrollSettings?.autoDeductLoanInstallments !== false) {
      for (const loan of activeLoans) {
        const dueInstallment = loan.installmentSchedule.find(
          (inst) => inst.month === run.month && inst.year === run.year && inst.status === 'pending'
        );
        if (dueInstallment) {
          loanRecoveryPaise += Math.min(dueInstallment.amountPaise, loan.outstandingBalancePaise);
        }
      }
    }

    const grossEarningsPaise = baseEarningsSum + overtimePayPaise + reimbursementsPaise;

    const employeeState = emp.branchId?.address?.state || emp.address?.current?.state || org?.address?.state || 'ALL';
    const { deductions: statutoryDeductions, employerContributions } = evaluateStatutoryRules({
      rules: statutoryRules,
      basicPaise: basicEarnedPaise,
      grossPaise: baseEarningsSum + overtimePayPaise,
      employeeState,
      taxRegime: emp.financialDetails?.taxRegime || 'new',
    });

    const fixedDeductions = (salary.fixedDeductions || []).map((d) => ({
      code: d.code,
      name: d.name,
      amountPaise: d.amountPaise,
    }));

    const deductionsBreakdown = [...statutoryDeductions, ...fixedDeductions];
    const deductionsSum = deductionsBreakdown.reduce((s, d) => s + d.amountPaise, 0);
    const totalDeductionsPaise = deductionsSum + loanRecoveryPaise;
    const netPayPaise = Math.max(0, grossEarningsPaise - totalDeductionsPaise);

    await PayrollEntry.create({
      organizationId,
      payrollRunId: run._id,
      employeeId: emp._id,
      month: run.month,
      year: run.year,
      calendarDays,
      payableDays,
      unpaidLeaveDays,
      overtimeHours,
      earningsBreakdown,
      deductionsBreakdown,
      employerContributions,
      reimbursementsPaise,
      overtimePayPaise,
      loanRecoveryPaise,
      grossEarningsPaise,
      totalDeductionsPaise,
      netPayPaise,
    });

    processedCount += 1;
    totalGross += grossEarningsPaise;
    totalDeductions += totalDeductionsPaise;
    totalNet += netPayPaise;
    totalEmployer += employerContributions.reduce((s, c) => s + c.amountPaise, 0);
    totalReimb += reimbursementsPaise;
    totalLoanRec += loanRecoveryPaise;
  }

  const prevStatus = run.status;
  run.status = 'calculated';
  run.totals = {
    employeeCount: processedCount,
    grossEarningsPaise: totalGross,
    totalDeductionsPaise: totalDeductions,
    netPayPaise: totalNet,
    employerContributionsPaise: totalEmployer,
    reimbursementsPaise: totalReimb,
    loanRecoveriesPaise: totalLoanRec,
  };
  run.workflowHistory.push({
    fromStatus: prevStatus,
    toStatus: 'calculated',
    actorId: actor._id,
    actorName: actor.fullName,
    comment: `Calculated payroll for ${processedCount} employee(s)`,
  });
  await run.save();

  return run;
}

export async function transitionPayrollStatus({ organizationId, payrollRunId, targetStatus, actor, comment = '' }) {
  const run = await PayrollRun.findOne({ _id: payrollRunId, organizationId });
  if (!run) throw new ApiError(404, 'Payroll run not found');
  if (run.status === 'locked') {
    throw new ApiError(409, 'Locked payroll cannot be modified', [], 'PAYROLL_LOCKED');
  }

  const allowed = VALID_TRANSITIONS[run.status] || [];
  if (!allowed.includes(targetStatus)) {
    throw new ApiError(
      400,
      `Invalid payroll status transition from '${run.status}' to '${targetStatus}'`,
      [],
      'INVALID_PAYROLL_TRANSITION'
    );
  }

  const fromStatus = run.status;
  run.status = targetStatus;
  run.workflowHistory.push({
    fromStatus,
    toStatus: targetStatus,
    actorId: actor._id,
    actorName: actor.fullName,
    comment,
  });

  if (targetStatus === 'processed') {
    await finalizePayrollProcessingSideEffects(organizationId, run);
  }
  if (targetStatus === 'locked') {
    run.lockedAt = new Date();
    run.lockedBy = actor._id;
  }

  await run.save();
  return run;
}

async function finalizePayrollProcessingSideEffects(organizationId, run) {
  const entries = await PayrollEntry.find({ organizationId, payrollRunId: run._id }).populate({
    path: 'employeeId',
    populate: [
      { path: 'departmentId', select: 'name' },
      { path: 'designationId', select: 'title' },
    ],
  });

  for (const entry of entries) {
    const emp = entry.employeeId;
    if (!emp) continue;

    // 1. Mark approved expenses as reimbursed (prevent duplicate reimbursement)
    if (entry.reimbursementsPaise > 0) {
      const expenses = await Expense.find({
        organizationId,
        employeeId: emp._id,
        status: 'finance_approved',
        reimbursedInPayrollRunId: null,
      });
      for (const exp of expenses) {
        exp.status = 'reimbursed';
        exp.reimbursedInPayrollRunId = run._id;
        await exp.save();
        await Reimbursement.findOneAndUpdate(
          { expenseId: exp._id },
          {
            $set: {
              organizationId,
              employeeId: emp._id,
              amountPaise: exp.amountPaise,
              paymentMode: 'payroll',
              payrollRunId: run._id,
              paidAt: new Date(),
              status: 'paid',
            },
          },
          { upsert: true }
        );
      }
    }

    // 2. Mark due loan installments as deducted (prevent duplicate deductions)
    if (entry.loanRecoveryPaise > 0) {
      const activeLoans = await EmployeeLoan.find({
        organizationId,
        employeeId: emp._id,
        status: { $in: ['approved', 'active'] },
        outstandingBalancePaise: { $gt: 0 },
      });
      for (const loan of activeLoans) {
        const inst = loan.installmentSchedule.find(
          (i) => i.month === run.month && i.year === run.year && i.status === 'pending'
        );
        if (inst) {
          const deductedAmt = Math.min(inst.amountPaise, loan.outstandingBalancePaise);
          inst.status = 'deducted';
          inst.payrollRunId = run._id;
          inst.paidAt = new Date();
          loan.outstandingBalancePaise = Math.max(0, loan.outstandingBalancePaise - deductedAmt);
          loan.status = loan.outstandingBalancePaise === 0 ? 'closed' : 'active';
          await loan.save();
        }
      }
    }

    // 3. Generate immutable Payslip snapshot
    const payslipNumber = `PS-${run.year}${String(run.month).padStart(2, '0')}-${emp.employeeCode}`;
    await Payslip.findOneAndUpdate(
      { payrollEntryId: entry._id },
      {
        $setOnInsert: {
          organizationId,
          payrollRunId: run._id,
          payrollEntryId: entry._id,
          employeeId: emp._id,
          payslipNumber,
          month: run.month,
          year: run.year,
          periodLabel: run.periodLabel,
          snapshot: {
            employee: {
              fullName: emp.fullName,
              employeeCode: emp.employeeCode,
              department: emp.departmentId?.name || '',
              designation: emp.designationId?.title || '',
              pan: emp.financialDetails?.pan || '',
              uan: emp.financialDetails?.uan || '',
            },
            calendarDays: entry.calendarDays,
            payableDays: entry.payableDays,
            unpaidLeaveDays: entry.unpaidLeaveDays,
            earningsBreakdown: entry.earningsBreakdown,
            deductionsBreakdown: entry.deductionsBreakdown,
            employerContributions: entry.employerContributions,
            overtimePayPaise: entry.overtimePayPaise,
            bonusPaise: entry.bonusPaise,
            arrearsPaise: entry.arrearsPaise,
            reimbursementsPaise: entry.reimbursementsPaise,
            loanRecoveryPaise: entry.loanRecoveryPaise,
            grossEarningsPaise: entry.grossEarningsPaise,
            totalDeductionsPaise: entry.totalDeductionsPaise,
            netPayPaise: entry.netPayPaise,
          },
        },
      },
      { upsert: true, new: true }
    );
  }
}
