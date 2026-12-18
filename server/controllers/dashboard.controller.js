import {
  Announcement,
  AttendanceRecord,
  AuditLog,
  Candidate,
  Employee,
  Expense,
  Holiday,
  JobPosting,
  LeaveApplication,
  LeaveBalance,
  Notification,
  OnboardingTask,
  Organization,
  PayrollRun,
  Payslip,
} from '../models/index.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getOrgDateString } from '../services/attendance.service.js';
import { computeAvailableBalance } from '../services/leave.service.js';

export const getDashboardOverview = asyncHandler(async (req, res) => {
  const orgId = req.organizationId;
  const role = req.user.roleSlug;
  const org = orgId ? await Organization.findById(orgId).select('timezone currency name') : null;
  const timezone = org?.timezone || 'Asia/Kolkata';
  const todayStr = getOrgDateString(new Date(), timezone);
  const now = new Date();
  const year = now.getFullYear();

  // Personal ESS metrics (returned for all employees + employee dashboard)
  let personal = null;
  if (req.user.employeeId) {
    const [todayAttendance, monthlyAttendanceCount, leaveBalances, pendingLeaves, latestPayslip, upcomingHolidays] =
      await Promise.all([
        AttendanceRecord.findOne({
          organizationId: orgId,
          employeeId: req.user.employeeId,
          attendanceDate: todayStr,
        }),
        AttendanceRecord.countDocuments({
          organizationId: orgId,
          employeeId: req.user.employeeId,
          attendanceDate: { $gte: `${year}-${String(now.getMonth() + 1).padStart(2, '0')}-01` },
          status: { $in: ['present', 'half_day'] },
        }),
        LeaveBalance.find({ organizationId: orgId, employeeId: req.user.employeeId, year }).populate(
          'leaveTypeId',
          'name code'
        ),
        LeaveApplication.countDocuments({
          organizationId: orgId,
          employeeId: req.user.employeeId,
          status: { $in: ['pending', 'manager_approved'] },
        }),
        Payslip.findOne({ organizationId: orgId, employeeId: req.user.employeeId }).sort('-year -month'),
        Holiday.find({
          organizationId: orgId,
          date: { $gte: now },
          isArchived: false,
        })
          .sort('date')
          .limit(5),
      ]);

    personal = {
      todayAttendance,
      monthlyAttendanceCount,
      leaveBalances: leaveBalances.map((b) => ({
        name: b.leaveTypeId?.name,
        code: b.leaveTypeId?.code,
        available: computeAvailableBalance(b),
      })),
      pendingLeaves,
      latestPayslip,
      upcomingHolidays,
    };
  }

  const [announcements, unreadNotifications] = await Promise.all([
    orgId
      ? Announcement.find({ organizationId: orgId, isActive: true }).sort('-createdAt').limit(5)
      : [],
    Notification.countDocuments({ userId: req.user._id, isRead: false }),
  ]);

  if (role === 'employee') {
    return sendSuccess(res, {
      role,
      personal,
      announcements,
      unreadNotifications,
    });
  }

  // Organization-level metrics for Admin, HR, Payroll, Manager
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [
    employees,
    todayRecords,
    pendingLeavesCount,
    pendingExpensesCount,
    latestPayroll,
    payrollHistory,
    openJobsCount,
    candidatesByStageAgg,
    pendingOnboardingCount,
    recentAuditLogs,
  ] = await Promise.all([
    Employee.find({ organizationId: orgId, isArchived: false })
      .populate('departmentId', 'name')
      .select('fullName employeeCode status joiningDate dateOfBirth departmentId reportingManagerId'),
    AttendanceRecord.find({ organizationId: orgId, attendanceDate: todayStr }),
    LeaveApplication.countDocuments({ organizationId: orgId, status: { $in: ['pending', 'manager_approved'] } }),
    Expense.countDocuments({ organizationId: orgId, status: { $in: ['submitted', 'manager_approved'] } }),
    PayrollRun.findOne({ organizationId: orgId }).sort('-year -month'),
    PayrollRun.find({ organizationId: orgId }).sort('-year -month').limit(6),
    JobPosting.countDocuments({ organizationId: orgId, status: 'open', isArchived: false }),
    Candidate.aggregate([
      { $match: { organizationId: org?._id, isArchived: false } },
      { $group: { _id: '$stage', count: { $sum: 1 } } },
    ]),
    OnboardingTask.countDocuments({ organizationId: orgId, status: { $ne: 'completed' } }),
    AuditLog.find({ organizationId: orgId }).sort('-createdAt').limit(8),
  ]);

  const activeEmployees = employees.filter((e) => ['active', 'probation', 'on_leave', 'notice_period'].includes(e.status));
  const newJoiners = employees.filter((e) => e.joiningDate && new Date(e.joiningDate) >= thirtyDaysAgo).length;

  const presentToday = todayRecords.filter((r) => ['present', 'checked_in', 'half_day'].includes(r.status)).length;
  const onLeaveToday = todayRecords.filter((r) => ['paid_leave', 'unpaid_leave'].includes(r.status)).length;
  const lateToday = todayRecords.filter((r) => r.isLate).length;
  const absentToday = Math.max(0, activeEmployees.length - presentToday - onLeaveToday);

  // Department distribution
  const deptCounts = {};
  for (const e of activeEmployees) {
    const deptName = e.departmentId?.name || 'Unassigned';
    deptCounts[deptName] = (deptCounts[deptName] || 0) + 1;
  }
  const departmentDistribution = Object.entries(deptCounts).map(([name, count]) => ({ name, count }));

  // Attendance trend last 7 days
  const sevenDaysAgoStr = getOrgDateString(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000), timezone);
  const recentAttendance = await AttendanceRecord.find({
    organizationId: orgId,
    attendanceDate: { $gte: sevenDaysAgoStr, $lte: todayStr },
  });
  const trendMap = {};
  for (const rec of recentAttendance) {
    if (!trendMap[rec.attendanceDate]) {
      trendMap[rec.attendanceDate] = { date: rec.attendanceDate, present: 0, leave: 0, absent: 0 };
    }
    if (['present', 'checked_in', 'half_day'].includes(rec.status)) trendMap[rec.attendanceDate].present += 1;
    else if (['paid_leave', 'unpaid_leave'].includes(rec.status)) trendMap[rec.attendanceDate].leave += 1;
    else if (rec.status === 'absent') trendMap[rec.attendanceDate].absent += 1;
  }

  // Team filter if department_manager
  const teamMembers =
    role === 'department_manager' && req.user.employeeId
      ? activeEmployees.filter((e) => String(e.reportingManagerId) === String(req.user.employeeId))
      : activeEmployees;

  // Upcoming Birthdays & Anniversaries (next 30 days)
  const upcomingEvents = [];
  for (const emp of activeEmployees) {
    if (emp.dateOfBirth) {
      const dob = new Date(emp.dateOfBirth);
      if (dob.getUTCMonth() === now.getUTCMonth()) {
        upcomingEvents.push({ type: 'Birthday', employeeName: emp.fullName, date: `${dob.getUTCDate()} ${now.toLocaleString('en-US', { month: 'short' })}` });
      }
    }
    if (emp.joiningDate) {
      const jd = new Date(emp.joiningDate);
      if (jd.getUTCMonth() === now.getUTCMonth() && jd.getUTCFullYear() < now.getUTCFullYear()) {
        upcomingEvents.push({
          type: 'Work Anniversary',
          employeeName: emp.fullName,
          years: now.getUTCFullYear() - jd.getUTCFullYear(),
          date: `${jd.getUTCDate()} ${now.toLocaleString('en-US', { month: 'short' })}`,
        });
      }
    }
  }

  return sendSuccess(res, {
    role,
    summary: {
      totalEmployees: employees.length,
      activeEmployees: activeEmployees.length,
      newJoiners,
      presentToday,
      absentToday,
      onLeaveToday,
      lateToday,
      pendingApprovals: pendingLeavesCount + pendingExpensesCount,
      pendingLeavesCount,
      pendingExpensesCount,
      pendingOnboardingCount,
      openJobsCount,
      teamCount: teamMembers.length,
    },
    latestPayroll,
    payrollHistory: payrollHistory.reverse().map((p) => ({
      period: p.periodLabel,
      grossRupees: Math.round((p.totals?.grossEarningsPaise || 0) / 100),
      netRupees: Math.round((p.totals?.netPayPaise || 0) / 100),
      deductionsRupees: Math.round((p.totals?.totalDeductionsPaise || 0) / 100),
    })),
    departmentDistribution,
    attendanceTrend: Object.values(trendMap).sort((a, b) => a.date.localeCompare(b.date)),
    recruitmentPipeline: candidatesByStageAgg.map((s) => ({ stage: s._id, count: s.count })),
    upcomingEvents: upcomingEvents.slice(0, 8),
    recentAuditLogs,
    announcements,
    personal,
    unreadNotifications,
  });
});
