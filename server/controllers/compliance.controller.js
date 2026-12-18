import { StatutoryRule, PayrollEntry, PayrollRun } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logAudit } from '../services/audit.service.js';

export const listStatutoryRules = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.organizationId };
  if (req.query.ruleType) filter.ruleType = req.query.ruleType;
  if (req.query.financialYear) filter.financialYear = req.query.financialYear;
  if (req.query.state) filter.state = req.query.state;

  const rules = await StatutoryRule.find(filter).sort('-effectiveFrom ruleType');
  return sendSuccess(res, rules);
});

export const createStatutoryRule = asyncHandler(async (req, res) => {
  const rule = await StatutoryRule.create({
    ...req.body,
    organizationId: req.organizationId,
  });

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'CREATE',
    module: 'compliance',
    recordId: rule._id,
    summary: `Configured statutory rule ${rule.ruleType} (${rule.name}) for FY ${rule.financialYear}`,
    newValue: rule.toObject(),
    req,
  });

  return sendSuccess(res, rule, 'Statutory rule created', 201);
});

export const updateStatutoryRule = asyncHandler(async (req, res) => {
  const rule = await StatutoryRule.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!rule) throw new ApiError(404, 'Statutory rule not found');

  const prevConfig = rule.config;
  rule.changeHistory.push({
    changedBy: req.user._id,
    summary: req.body.changeSummary || 'Rule parameters updated',
    previousConfig: prevConfig,
  });

  Object.assign(rule, req.body);
  await rule.save();

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'UPDATE',
    module: 'compliance',
    recordId: rule._id,
    summary: `Updated statutory rule ${rule.ruleType} (${rule.name})`,
    previousValue: prevConfig,
    newValue: rule.config,
    req,
  });

  return sendSuccess(res, rule, 'Statutory rule updated');
});

export const getComplianceSummary = asyncHandler(async (req, res) => {
  const month = Number(req.query.month) || new Date().getMonth() + 1;
  const year = Number(req.query.year) || new Date().getFullYear();

  const run = await PayrollRun.findOne({ organizationId: req.organizationId, month, year });
  if (!run) {
    return sendSuccess(res, {
      month,
      year,
      totalsByCode: {},
      entriesCount: 0,
      disclaimer:
        'All statutory rates and thresholds are organization-configured. Validate rules with qualified payroll or legal counsel prior to statutory filing.',
    });
  }

  const entries = await PayrollEntry.find({ organizationId: req.organizationId, payrollRunId: run._id })
    .populate('employeeId', 'fullName employeeCode financialDetails.pan financialDetails.uan financialDetails.esicNumber');

  const totalsByCode = {};
  for (const e of entries) {
    for (const d of [...e.deductionsBreakdown, ...e.employerContributions]) {
      totalsByCode[d.code] = (totalsByCode[d.code] || 0) + (d.amountPaise || 0);
    }
  }

  return sendSuccess(res, {
    month,
    year,
    payrollStatus: run.status,
    entriesCount: entries.length,
    totalsByCode,
    register: entries.map((e) => ({
      employeeCode: e.employeeId?.employeeCode,
      fullName: e.employeeId?.fullName,
      pan: e.employeeId?.financialDetails?.pan || '',
      uan: e.employeeId?.financialDetails?.uan || '',
      esicNumber: e.employeeId?.financialDetails?.esicNumber || '',
      grossEarningsPaise: e.grossEarningsPaise,
      deductionsBreakdown: e.deductionsBreakdown,
      employerContributions: e.employerContributions,
    })),
    disclaimer:
      'All statutory rates and thresholds are organization-configured. Validate rules with qualified payroll or legal counsel prior to statutory filing.',
  });
});
