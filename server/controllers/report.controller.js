import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import {
  AttendanceRecord,
  Candidate,
  Employee,
  JobPosting,
  LeaveApplication,
  LeaveBalance,
  PayrollEntry,
  PayrollRun,
} from '../models/index.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { fromPaise } from '../utils/money.js';

async function buildReportData(type, organizationId, query = {}) {
  const month = Number(query.month) || new Date().getMonth() + 1;
  const year = Number(query.year) || new Date().getFullYear();

  if (type === 'hr') {
    const employees = await Employee.find({ organizationId, isArchived: false })
      .populate('departmentId', 'name')
      .populate('branchId', 'name')
      .populate('designationId', 'title');
    return {
      title: 'HR Workforce Report',
      columns: ['Employee Code', 'Full Name', 'Department', 'Branch', 'Designation', 'Type', 'Status', 'Joining Date'],
      rows: employees.map((e) => [
        e.employeeCode,
        e.fullName,
        e.departmentId?.name || 'Unassigned',
        e.branchId?.name || 'Main',
        e.designationId?.title || '',
        e.employmentType,
        e.status,
        e.joiningDate ? e.joiningDate.toISOString().slice(0, 10) : '',
      ]),
    };
  }

  if (type === 'attendance') {
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
    const endDate = `${year}-${String(month).padStart(2, '0')}-31`;
    const records = await AttendanceRecord.find({
      organizationId,
      attendanceDate: { $gte: startDate, $lte: endDate },
    })
      .populate('employeeId', 'fullName employeeCode')
      .sort('-attendanceDate');
    return {
      title: `Attendance Report (${year}-${String(month).padStart(2, '0')})`,
      columns: ['Date', 'Employee Code', 'Employee Name', 'Status', 'Working Mins', 'Overtime Mins', 'Late Mins'],
      rows: records.map((r) => [
        r.attendanceDate,
        r.employeeId?.employeeCode || '',
        r.employeeId?.fullName || '',
        r.status,
        r.effectiveWorkingMinutes || 0,
        r.overtimeMinutes || 0,
        r.lateByMinutes || 0,
      ]),
    };
  }

  if (type === 'leave') {
    const applications = await LeaveApplication.find({ organizationId })
      .populate('employeeId', 'fullName employeeCode')
      .populate('leaveTypeId', 'name code')
      .sort('-createdAt')
      .limit(500);
    return {
      title: 'Leave Utilization Report',
      columns: ['Employee Code', 'Employee Name', 'Leave Type', 'Start Date', 'End Date', 'Days', 'Status'],
      rows: applications.map((a) => [
        a.employeeId?.employeeCode || '',
        a.employeeId?.fullName || '',
        a.leaveTypeId?.name || '',
        a.startDate.toISOString().slice(0, 10),
        a.endDate.toISOString().slice(0, 10),
        a.totalDays,
        a.status,
      ]),
    };
  }

  if (type === 'payroll') {
    const run = await PayrollRun.findOne({ organizationId, month, year });
    const entries = run
      ? await PayrollEntry.find({ organizationId, payrollRunId: run._id }).populate('employeeId', 'fullName employeeCode')
      : [];
    return {
      title: `Payroll Register (${year}-${String(month).padStart(2, '0')})`,
      columns: ['Employee Code', 'Employee Name', 'Payable Days', 'Gross (INR)', 'Deductions (INR)', 'Net Pay (INR)'],
      rows: entries.map((e) => [
        e.employeeId?.employeeCode || '',
        e.employeeId?.fullName || '',
        `${e.payableDays}/${e.calendarDays}`,
        fromPaise(e.grossEarningsPaise),
        fromPaise(e.totalDeductionsPaise),
        fromPaise(e.netPayPaise),
      ]),
    };
  }

  // Recruitment
  const candidates = await Candidate.find({ organizationId, isArchived: false })
    .populate('jobPostingId', 'title requisitionCode')
    .sort('-createdAt');
  return {
    title: 'Recruitment Pipeline Report',
    columns: ['Candidate Name', 'Email', 'Job Requisition', 'Stage', 'Status', 'Experience (Yrs)'],
    rows: candidates.map((c) => [
      c.fullName,
      c.email,
      c.jobPostingId?.title || '',
      c.stage,
      c.status,
      c.experienceYears || 0,
    ]),
  };
}

export const getReport = asyncHandler(async (req, res) => {
  const { type } = req.params;
  const report = await buildReportData(type, req.organizationId, req.query);
  return sendSuccess(res, report);
});

export const exportReport = asyncHandler(async (req, res) => {
  const { type } = req.params;
  const format = (req.query.format || 'csv').toLowerCase();
  const report = await buildReportData(type, req.organizationId, req.query);

  if (format === 'pdf') {
    const doc = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${type}-report.pdf"`);
      res.send(Buffer.concat(chunks));
    });
    doc.fontSize(15).font('Helvetica-Bold').text(report.title, 36, 36);
    doc.fontSize(9).font('Helvetica').text(`Generated: ${new Date().toISOString()}`, 36, 56);
    let y = 80;
    doc.font('Helvetica-Bold').fontSize(8.5).text(report.columns.join('  |  '), 36, y);
    y += 16;
    doc.font('Helvetica').fontSize(8);
    for (const row of report.rows.slice(0, 80)) {
      doc.text(row.map((v) => String(v)).join('  |  '), 36, y);
      y += 14;
      if (y > 540) {
        doc.addPage();
        y = 36;
      }
    }
    doc.end();
    return;
  }

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(type.toUpperCase());
  sheet.addRow(report.columns);
  report.rows.forEach((r) => sheet.addRow(r));

  if (format === 'xlsx') {
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${type}-report.xlsx"`);
    return res.send(await workbook.xlsx.writeBuffer());
  }

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${type}-report.csv"`);
  return res.send(await workbook.csv.writeBuffer());
});
