import {
  Asset,
  Employee,
  EmployeeSalary,
  ExitRequest,
  Expense,
  LeaveBalance,
  Organization,
  User,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { hasPermission } from '../middleware/auth.middleware.js';
import { toPaise } from '../utils/money.js';
import { computeAvailableBalance } from '../services/leave.service.js';
import { generateHrLetterPdf } from '../services/pdf.service.js';
import { logAudit } from '../services/audit.service.js';

export const listExitRequests = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.organizationId };
  if (!hasPermission(req.permissions, ['exit.manage']) || req.query.mine === 'true') {
    filter.employeeId = req.user.employeeId;
  }
  const items = await ExitRequest.find(filter)
    .populate('employeeId', 'fullName employeeCode departmentId status joiningDate')
    .sort('-createdAt');
  return sendSuccess(res, items);
});

export const submitExitRequest = asyncHandler(async (req, res) => {
  const employeeId = req.user.employeeId || req.body.employeeId;
  if (!employeeId) throw new ApiError(400, 'Employee profile required');

  const existing = await ExitRequest.findOne({
    organizationId: req.organizationId,
    employeeId,
    status: { $in: ['submitted', 'approved', 'clearance_in_progress'] },
  });
  if (existing) throw new ApiError(409, 'An active resignation/exit request already exists');

  const exitReq = await ExitRequest.create({
    organizationId: req.organizationId,
    employeeId,
    resignationDate: new Date(req.body.resignationDate || Date.now()),
    requestedLastWorkingDay: new Date(req.body.requestedLastWorkingDay),
    noticePeriodDays: Number(req.body.noticePeriodDays) || 30,
    exitReason: req.body.exitReason,
  });

  return sendSuccess(res, exitReq, 'Resignation submitted', 201);
});

export const approveExitRequest = asyncHandler(async (req, res) => {
  const exitReq = await ExitRequest.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!exitReq) throw new ApiError(404, 'Exit request not found');

  exitReq.status = 'clearance_in_progress';
  exitReq.approvedLastWorkingDay = req.body.approvedLastWorkingDay
    ? new Date(req.body.approvedLastWorkingDay)
    : exitReq.requestedLastWorkingDay;
  exitReq.noticePeriodWaived = Boolean(req.body.noticePeriodWaived);
  exitReq.reviewedBy = req.user._id;
  await exitReq.save();

  await Employee.updateOne({ _id: exitReq.employeeId }, { $set: { status: 'notice_period' } });
  return sendSuccess(res, exitReq, 'Exit request approved and clearance initiated');
});

export const updateClearance = asyncHandler(async (req, res) => {
  const exitReq = await ExitRequest.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!exitReq) throw new ApiError(404, 'Exit request not found');

  const { department, it, finance, assetsReturned, exitInterview } = req.body;
  if (department !== undefined) {
    exitReq.clearances.department = {
      cleared: Boolean(department.cleared),
      clearedBy: req.user._id,
      clearedAt: new Date(),
      notes: department.notes || '',
    };
  }
  if (it !== undefined) {
    exitReq.clearances.it = {
      cleared: Boolean(it.cleared),
      clearedBy: req.user._id,
      clearedAt: new Date(),
      notes: it.notes || '',
    };
  }
  if (finance !== undefined) {
    exitReq.clearances.finance = {
      cleared: Boolean(finance.cleared),
      clearedBy: req.user._id,
      clearedAt: new Date(),
      notes: finance.notes || '',
    };
  }
  if (assetsReturned !== undefined) {
    exitReq.clearances.assetsReturned = Boolean(assetsReturned);
  }
  if (exitInterview) {
    exitReq.exitInterview = { ...exitInterview, conductedAt: new Date() };
  }

  await exitReq.save();
  return sendSuccess(res, exitReq, 'Clearance status updated');
});

export const calculateAndSettleExit = asyncHandler(async (req, res) => {
  const exitReq = await ExitRequest.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!exitReq) throw new ApiError(404, 'Exit request not found');

  // Verify no unreturned assets
  const unreturnedAssets = await Asset.countDocuments({
    organizationId: req.organizationId,
    assignedToEmployeeId: exitReq.employeeId,
  });
  if (unreturnedAssets > 0 && !req.body.overrideAssetCheck) {
    throw new ApiError(400, `Employee still holds ${unreturnedAssets} assigned asset(s). Return assets before final settlement.`);
  }

  const [salary, balances, approvedExpenses] = await Promise.all([
    EmployeeSalary.findOne({ organizationId: req.organizationId, employeeId: exitReq.employeeId, isActive: true }),
    LeaveBalance.find({
      organizationId: req.organizationId,
      employeeId: exitReq.employeeId,
      year: new Date().getFullYear(),
    }).populate('leaveTypeId', 'allowEncashment'),
    Expense.find({
      organizationId: req.organizationId,
      employeeId: exitReq.employeeId,
      status: 'finance_approved',
    }),
  ]);

  const dailyRatePaise = salary ? Math.round(salary.monthlyCtcPaise / 30) : 0;
  const lastDay = exitReq.approvedLastWorkingDay || exitReq.requestedLastWorkingDay || new Date();
  const workedDaysInMonth = lastDay.getUTCDate();

  const pendingSalaryPaise =
    req.body.pendingSalaryRupees !== undefined
      ? toPaise(req.body.pendingSalaryRupees)
      : dailyRatePaise * workedDaysInMonth;

  const encashableDays = balances
    .filter((b) => b.leaveTypeId?.allowEncashment)
    .reduce((sum, b) => sum + Math.max(0, computeAvailableBalance(b)), 0);

  const leaveEncashmentPaise =
    req.body.leaveEncashmentRupees !== undefined
      ? toPaise(req.body.leaveEncashmentRupees)
      : Math.round(dailyRatePaise * encashableDays);

  const reimbursementsPaise = approvedExpenses.reduce((s, e) => s + (e.amountPaise || 0), 0);
  const recoveriesPaise = toPaise(req.body.recoveriesRupees || 0);
  const netSettlementPaise = Math.max(
    0,
    pendingSalaryPaise + leaveEncashmentPaise + reimbursementsPaise - recoveriesPaise
  );

  exitReq.finalSettlement = {
    pendingSalaryPaise,
    leaveEncashmentPaise,
    reimbursementsPaise,
    recoveriesPaise,
    netSettlementPaise,
    settledAt: new Date(),
  };
  exitReq.status = req.body.completeExit ? 'completed' : 'settled';
  await exitReq.save();

  if (req.body.completeExit) {
    await Employee.updateOne(
      { _id: exitReq.employeeId },
      { $set: { status: 'resigned', exitDate: lastDay } }
    );
    await User.updateOne(
      { employeeId: exitReq.employeeId },
      { $set: { isActive: false } }
    );
  }

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'FINAL_SETTLEMENT',
    module: 'exit',
    recordId: exitReq._id,
    summary: `Processed final settlement for employee ${exitReq.employeeId}`,
    req,
  });

  return sendSuccess(res, exitReq, 'Final settlement processed');
});

export const downloadExitLetter = asyncHandler(async (req, res) => {
  const { id, type } = req.params; // type: 'experience' | 'relieving'
  const exitReq = await ExitRequest.findOne({ _id: id, organizationId: req.organizationId });
  if (!exitReq) throw new ApiError(404, 'Exit request not found');

  const employee = await Employee.findById(exitReq.employeeId)
    .populate('departmentId', 'name')
    .populate('designationId', 'title');
  const org = await Organization.findById(req.organizationId);

  const title = type === 'relieving' ? 'RELIEVING LETTER' : 'EXPERIENCE CERTIFICATE';
  const lastDayStr = (exitReq.approvedLastWorkingDay || exitReq.requestedLastWorkingDay).toDateString();
  const joinStr = employee?.joiningDate ? employee.joiningDate.toDateString() : 'N/A';

  const bodyParagraphs = [
    `To Whomsoever It May Concern,`,
    `This is to certify that ${employee?.fullName} (Employee ID: ${employee?.employeeCode}) was employed with ${org?.name} as ${employee?.designationId?.title || 'Team Member'} in the ${employee?.departmentId?.name || 'Operations'} department from ${joinStr} to ${lastDayStr}.`,
    type === 'relieving'
      ? `Their resignation has been accepted, and they are relieved from their duties at the close of business hours on ${lastDayStr} after completing all handover and clearance formalities.`
      : `During their tenure with us, we found their professional conduct and performance to be commendable. We wish them success in all future endeavors.`,
  ];

  const buffer = await generateHrLetterPdf({ title, organization: org, employee, bodyParagraphs });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${type}-letter-${employee?.employeeCode}.pdf"`);
  return res.send(buffer);
});
