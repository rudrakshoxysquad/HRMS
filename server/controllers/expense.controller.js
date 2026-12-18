import { Expense, Reimbursement, Employee } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js';
import { hasPermission } from '../middleware/auth.middleware.js';
import { toPaise } from '../utils/money.js';
import { logAudit } from '../services/audit.service.js';

export const listExpenses = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, '-createdAt');
  const filter = { organizationId: req.organizationId };
  const canApprove = hasPermission(req.permissions, ['expenses.approve']);

  if (!canApprove || req.query.mine === 'true') {
    if (!req.user.employeeId) throw new ApiError(400, 'Employee profile missing');
    filter.employeeId = req.user.employeeId;
  }
  if (req.query.status) filter.status = req.query.status;
  if (req.query.category) filter.category = req.query.category;

  const [items, total] = await Promise.all([
    Expense.find(filter)
      .populate('employeeId', 'fullName employeeCode departmentId')
      .sort('-createdAt')
      .skip(skip)
      .limit(limit),
    Expense.countDocuments(filter),
  ]);

  return sendSuccess(res, items, 'Expenses fetched', 200, buildPaginationMeta(total, page, limit));
});

export const createExpense = asyncHandler(async (req, res) => {
  const employeeId = req.user.employeeId || req.body.employeeId;
  if (!employeeId) throw new ApiError(400, 'Employee profile required');

  const amountPaise = req.body.amountPaise !== undefined ? Number(req.body.amountPaise) : toPaise(req.body.amountRupees);
  if (!amountPaise || amountPaise <= 0) throw new ApiError(400, 'Valid positive expense amount required');

  const payload = {
    organizationId: req.organizationId,
    employeeId,
    title: req.body.title,
    category: req.body.category || 'other',
    expenseDate: new Date(req.body.expenseDate || Date.now()),
    amountPaise,
    businessPurpose: req.body.businessPurpose,
    status: 'submitted',
  };

  if (req.file) {
    payload.receiptFile = {
      fileName: req.file.filename,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      storagePath: req.file.path,
    };
  }

  const expense = await Expense.create(payload);
  return sendSuccess(res, expense, 'Expense submitted', 201);
});

export const reviewExpense = asyncHandler(async (req, res) => {
  const { action } = req.params; // 'approve' or 'reject'
  const expense = await Expense.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!expense) throw new ApiError(404, 'Expense claim not found');
  if (['reimbursed', 'rejected'].includes(expense.status)) {
    throw new ApiError(400, `Expense already ${expense.status}`);
  }

  if (action === 'reject') {
    expense.status = 'rejected';
    expense.rejectionReason = req.body.comment || req.body.rejectionReason || 'Rejected';
    expense.approvalHistory.push({
      stage: expense.status,
      actorId: req.user._id,
      action: 'rejected',
      comment: expense.rejectionReason,
    });
    await expense.save();
    return sendSuccess(res, expense, 'Expense rejected');
  }

  const isFinanceOrAdmin = ['super_admin', 'org_admin', 'payroll_manager'].includes(req.user.roleSlug);
  if (expense.status === 'submitted' && !isFinanceOrAdmin) {
    expense.status = 'manager_approved';
  } else {
    expense.status = 'finance_approved';
    await Reimbursement.findOneAndUpdate(
      { expenseId: expense._id },
      {
        $setOnInsert: {
          organizationId: req.organizationId,
          expenseId: expense._id,
          employeeId: expense.employeeId,
          amountPaise: expense.amountPaise,
          status: 'pending',
        },
      },
      { upsert: true }
    );
  }

  expense.approvalHistory.push({
    stage: expense.status,
    actorId: req.user._id,
    action: 'approved',
    comment: req.body.comment || '',
  });
  await expense.save();

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'APPROVE_EXPENSE',
    module: 'expenses',
    recordId: expense._id,
    summary: `Updated expense ${expense.title} to ${expense.status}`,
    req,
  });

  return sendSuccess(res, expense, `Expense marked as ${expense.status}`);
});
