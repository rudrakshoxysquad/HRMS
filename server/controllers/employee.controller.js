import ExcelJS from 'exceljs';
import {
  Employee,
  EmploymentHistory,
  EmployeeDocument,
  AttendanceRecord,
  LeaveBalance,
  LeaveApplication,
  EmployeeSalary,
  Payslip,
  Asset,
  PerformanceReview,
  User,
  Role,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js';
import { hasPermission } from '../middleware/auth.middleware.js';
import { logAudit } from '../services/audit.service.js';
import { hashPassword } from '../services/auth.service.js';

function maskSensitiveFields(employeeDoc, req) {
  const obj = typeof employeeDoc.toObject === 'function' ? employeeDoc.toObject() : { ...employeeDoc };
  const isSelf = req.user.employeeId && String(req.user.employeeId) === String(obj._id);
  const canReadFinancial = isSelf || hasPermission(req.permissions, ['employees.financial.read']);

  if (!canReadFinancial) {
    delete obj.financialDetails;
    delete obj.bloodGroup;
  }
  return obj;
}

async function generateEmployeeCode(organizationId) {
  const count = await Employee.countDocuments({ organizationId });
  let seq = count + 1;
  while (true) {
    const candidate = `EMP-${String(seq).padStart(4, '0')}`;
    const exists = await Employee.exists({ organizationId, employeeCode: candidate });
    if (!exists) return candidate;
    seq += 1;
  }
}

export const listEmployees = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort, search } = parsePagination(req.query, 'createdAt');
  const filter = { organizationId: req.organizationId, isArchived: false };

  // Department managers without full org-wide HR/admin roles can filter or see their org directory
  if (req.query.departmentId) filter.departmentId = req.query.departmentId;
  if (req.query.branchId) filter.branchId = req.query.branchId;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.employmentType) filter.employmentType = req.query.employmentType;
  if (req.query.reportingManagerId) filter.reportingManagerId = req.query.reportingManagerId;

  if (search) {
    filter.$or = [
      { fullName: { $regex: search, $options: 'i' } },
      { employeeCode: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
    ];
  }

  const [items, total] = await Promise.all([
    Employee.find(filter)
      .populate('branchId', 'name code')
      .populate('departmentId', 'name code')
      .populate('designationId', 'title jobLevel')
      .populate('reportingManagerId', 'fullName employeeCode')
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Employee.countDocuments(filter),
  ]);

  const sanitized = items.map((e) => maskSensitiveFields(e, req));
  return sendSuccess(res, sanitized, 'Employees fetched', 200, buildPaginationMeta(total, page, limit));
});

export const createEmployee = asyncHandler(async (req, res) => {
  const payload = { ...req.body, organizationId: req.organizationId };
  if (!payload.employeeCode) {
    payload.employeeCode = await generateEmployeeCode(req.organizationId);
  }

  if (payload.financialDetails && !hasPermission(req.permissions, ['employees.financial.manage'])) {
    delete payload.financialDetails;
  }

  const employee = await Employee.create(payload);

  // Optionally create login user account if createUserAccount flag is true
  if (req.body.createUserAccount && req.body.initialPassword) {
    const empRole = await Role.findOne({ organizationId: null, slug: 'employee' });
    if (empRole) {
      const user = await User.create({
        organizationId: req.organizationId,
        employeeId: employee._id,
        fullName: employee.fullName,
        email: employee.email,
        passwordHash: await hashPassword(req.body.initialPassword),
        roleId: empRole._id,
        roleSlug: 'employee',
        mustChangePassword: true,
      });
      employee.userId = user._id;
      await employee.save();
    }
  }

  await EmploymentHistory.create({
    organizationId: req.organizationId,
    employeeId: employee._id,
    eventType: 'hired',
    effectiveDate: employee.joiningDate || new Date(),
    title: 'Employee Joined',
    description: `Employee ${employee.fullName} (${employee.employeeCode}) created.`,
    newData: { status: employee.status, employmentType: employee.employmentType },
    recordedBy: req.user._id,
  });

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'CREATE',
    module: 'employees',
    recordId: employee._id,
    summary: `Created employee ${employee.fullName} (${employee.employeeCode})`,
    req,
  });

  return sendSuccess(res, maskSensitiveFields(employee, req), 'Employee created', 201);
});

export const getEmployee = asyncHandler(async (req, res) => {
  const isSelf = req.user.employeeId && String(req.user.employeeId) === String(req.params.id);
  if (!isSelf && !hasPermission(req.permissions, ['employees.read', 'employees.manage'])) {
    throw new ApiError(403, 'Forbidden: cannot access another employee profile');
  }

  const employee = await Employee.findOne({
    _id: req.params.id,
    organizationId: req.organizationId,
  })
    .populate('branchId', 'name code')
    .populate('departmentId', 'name code')
    .populate('designationId', 'title jobLevel')
    .populate('reportingManagerId', 'fullName employeeCode email');

  if (!employee) throw new ApiError(404, 'Employee not found');
  return sendSuccess(res, maskSensitiveFields(employee, req));
});

export const getEmployeeProfileBundle = asyncHandler(async (req, res) => {
  const employeeId = req.params.id;
  const isSelf = req.user.employeeId && String(req.user.employeeId) === String(employeeId);
  if (!isSelf && !hasPermission(req.permissions, ['employees.read', 'employees.manage'])) {
    throw new ApiError(403, 'Forbidden');
  }

  const employee = await Employee.findOne({ _id: employeeId, organizationId: req.organizationId })
    .populate('branchId', 'name code')
    .populate('departmentId', 'name code')
    .populate('designationId', 'title jobLevel')
    .populate('reportingManagerId', 'fullName employeeCode email');

  if (!employee) throw new ApiError(404, 'Employee not found');

  const canViewPayroll = isSelf || hasPermission(req.permissions, ['payroll.read', 'payroll.manage', 'employees.financial.read']);
  const year = new Date().getFullYear();

  const [attendance, leaveBalances, leaveApplications, documents, assets, reviews, history, salary, payslips] =
    await Promise.all([
      AttendanceRecord.find({ organizationId: req.organizationId, employeeId }).sort('-attendanceDate').limit(30),
      LeaveBalance.find({ organizationId: req.organizationId, employeeId, year }).populate('leaveTypeId', 'name code isPaid'),
      LeaveApplication.find({ organizationId: req.organizationId, employeeId }).populate('leaveTypeId', 'name code').sort('-createdAt').limit(20),
      EmployeeDocument.find({ organizationId: req.organizationId, employeeId, isArchived: false }).sort('-createdAt'),
      Asset.find({ organizationId: req.organizationId, assignedToEmployeeId: employeeId }),
      PerformanceReview.find({ organizationId: req.organizationId, employeeId }).populate('cycleId', 'name startDate endDate').sort('-createdAt'),
      EmploymentHistory.find({ organizationId: req.organizationId, employeeId }).sort('-effectiveDate -createdAt'),
      canViewPayroll ? EmployeeSalary.findOne({ organizationId: req.organizationId, employeeId, isActive: true }).populate('salaryStructureId', 'name code') : null,
      canViewPayroll ? Payslip.find({ organizationId: req.organizationId, employeeId }).sort('-year -month').limit(12) : [],
    ]);

  return sendSuccess(res, {
    employee: maskSensitiveFields(employee, req),
    attendance,
    leaveBalances,
    leaveApplications,
    documents,
    assets,
    reviews,
    history,
    salary,
    payslips,
  });
});

export const updateEmployee = asyncHandler(async (req, res) => {
  const employee = await Employee.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!employee) throw new ApiError(404, 'Employee not found');

  const prev = employee.toObject();
  const updates = { ...req.body };

  if (updates.financialDetails && !hasPermission(req.permissions, ['employees.financial.manage'])) {
    delete updates.financialDetails;
  }

  Object.assign(employee, updates);
  await employee.save();

  if (prev.status !== employee.status || String(prev.designationId) !== String(employee.designationId)) {
    await EmploymentHistory.create({
      organizationId: req.organizationId,
      employeeId: employee._id,
      eventType: prev.status !== employee.status ? 'status_change' : 'role_change',
      effectiveDate: new Date(),
      title: prev.status !== employee.status ? `Status changed to ${employee.status}` : 'Designation/Profile updated',
      previousData: { status: prev.status, designationId: prev.designationId, departmentId: prev.departmentId },
      newData: { status: employee.status, designationId: employee.designationId, departmentId: employee.departmentId },
      recordedBy: req.user._id,
    });
  }

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'UPDATE',
    module: 'employees',
    recordId: employee._id,
    summary: `Updated employee ${employee.fullName} (${employee.employeeCode})`,
    req,
  });

  return sendSuccess(res, maskSensitiveFields(employee, req), 'Employee updated');
});

export const archiveEmployee = asyncHandler(async (req, res) => {
  const employee = await Employee.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!employee) throw new ApiError(404, 'Employee not found');
  employee.isArchived = true;
  employee.status = 'inactive';
  await employee.save();

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'ARCHIVE',
    module: 'employees',
    recordId: employee._id,
    summary: `Archived employee ${employee.fullName} (${employee.employeeCode})`,
    req,
  });

  return sendSuccess(res, null, 'Employee archived');
});

export const exportEmployees = asyncHandler(async (req, res) => {
  const format = (req.query.format || 'xlsx').toLowerCase();
  const employees = await Employee.find({ organizationId: req.organizationId, isArchived: false })
    .populate('departmentId', 'name')
    .populate('designationId', 'title')
    .populate('branchId', 'name')
    .sort('employeeCode');

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Employees');
  sheet.columns = [
    { header: 'Employee Code', key: 'employeeCode', width: 16 },
    { header: 'Full Name', key: 'fullName', width: 24 },
    { header: 'Email', key: 'email', width: 28 },
    { header: 'Phone', key: 'phone', width: 16 },
    { header: 'Department', key: 'department', width: 20 },
    { header: 'Designation', key: 'designation', width: 20 },
    { header: 'Branch', key: 'branch', width: 18 },
    { header: 'Employment Type', key: 'employmentType', width: 16 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'Joining Date', key: 'joiningDate', width: 14 },
  ];

  employees.forEach((emp) => {
    sheet.addRow({
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      email: emp.email,
      phone: emp.phone || '',
      department: emp.departmentId?.name || '',
      designation: emp.designationId?.title || '',
      branch: emp.branchId?.name || '',
      employmentType: emp.employmentType,
      status: emp.status,
      joiningDate: emp.joiningDate ? emp.joiningDate.toISOString().slice(0, 10) : '',
    });
  });

  if (format === 'csv') {
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="employees.csv"');
    const buffer = await workbook.csv.writeBuffer();
    return res.send(buffer);
  }

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="employees.xlsx"');
  const buffer = await workbook.xlsx.writeBuffer();
  return res.send(buffer);
});

export const importEmployees = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'CSV or Excel file is required');

  const workbook = new ExcelJS.Workbook();
  if (req.file.mimetype.includes('csv') || req.file.originalname.endsWith('.csv')) {
    await workbook.csv.readFile(req.file.path);
  } else {
    await workbook.xlsx.readFile(req.file.path);
  }

  const sheet = workbook.worksheets[0];
  if (!sheet) throw new ApiError(400, 'Uploaded spreadsheet has no worksheet');

  const headers = [];
  sheet.getRow(1).eachCell((cell, colNumber) => {
    headers[colNumber] = String(cell.value || '').trim().toLowerCase();
  });

  let createdCount = 0;
  const errors = [];

  for (let rowIdx = 2; rowIdx <= sheet.rowCount; rowIdx += 1) {
    const row = sheet.getRow(rowIdx);
    const record = {};
    headers.forEach((h, idx) => {
      if (h) record[h] = row.getCell(idx).value ? String(row.getCell(idx).value).trim() : '';
    });
    if (!record.email && !record.firstname && !record['first name']) continue;

    try {
      const firstName = record.firstname || record['first name'] || 'Employee';
      const lastName = record.lastname || record['last name'] || 'User';
      const email = (record.email || '').toLowerCase();
      if (!email) throw new Error('Email is missing');

      const employeeCode = record.employeecode || record['employee code'] || (await generateEmployeeCode(req.organizationId));
      await Employee.create({
        organizationId: req.organizationId,
        employeeCode,
        firstName,
        lastName,
        email,
        phone: record.phone || '',
        employmentType: record.employmenttype || 'full_time',
        joiningDate: record.joiningdate ? new Date(record.joiningdate) : new Date(),
        status: 'active',
      });
      createdCount += 1;
    } catch (err) {
      errors.push({ row: rowIdx, error: err.message });
    }
  }

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'IMPORT',
    module: 'employees',
    summary: `Bulk imported ${createdCount} employees (${errors.length} failed)`,
    req,
  });

  return sendSuccess(res, { createdCount, failedCount: errors.length, errors }, 'Bulk import processed');
});
