/**
 * DEVELOPMENT SEED SCRIPT (NOT FOR PRODUCTION)
 * Seeds a realistic sample organization ("Acme Technologies Pvt Ltd") with
 * all 6 roles, departments, shifts, leave types, configurable statutory rules,
 * salary structures, employees, attendance, and sample workflow records.
 */
import { pathToFileURL } from 'url';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { ensurePermissionsAndRoles } from '../services/bootstrap.service.js';
import { hashPassword } from '../services/auth.service.js';
import { toPaise } from '../utils/money.js';
import {
  Announcement,
  Asset,
  AttendanceRecord,
  Branch,
  Candidate,
  Department,
  Designation,
  Employee,
  EmployeeLoan,
  EmployeeSalary,
  Expense,
  Holiday,
  HrPolicy,
  JobPosting,
  LeaveBalance,
  LeavePolicy,
  LeaveType,
  Organization,
  PerformanceCycle,
  PerformanceReview,
  SalaryComponent,
  SalaryStructure,
  Shift,
  ShiftAssignment,
  StatutoryRule,
  TrainingProgram,
  User,
} from '../models/index.js';

export async function seedDevelopmentData({ silent = false } = {}) {
  const existingOrg = await Organization.findOne({ code: 'ACME' });
  if (existingOrg) {
    if (!silent) console.log('[Seed] Development data already present (ACME). Skipping.');
    return existingOrg;
  }

  const roles = await ensurePermissionsAndRoles();
  const passwordHash = await hashPassword('Password@123');

  // 1. Sample Organization
  const org = await Organization.create({
    name: 'Acme Technologies Pvt Ltd',
    code: 'ACME',
    legalName: 'Acme Technologies Private Limited',
    registrationNumber: 'U72900KA2020PTC135790',
    pan: 'AABCA1234F',
    email: 'hr@acme.dev',
    phone: '+91-80-4000-1200',
    address: { line1: '100 Outer Ring Road', city: 'Bengaluru', state: 'Karnataka', country: 'India', postalCode: '560103' },
    timezone: 'Asia/Kolkata',
    currency: 'INR',
  });

  // 2. Branches, Departments, Designations
  const hqBranch = await Branch.create({
    organizationId: org._id,
    name: 'Bengaluru HQ',
    code: 'BLR-HQ',
    isHeadOffice: true,
    address: { city: 'Bengaluru', state: 'Karnataka', country: 'India' },
  });
  await Branch.create({
    organizationId: org._id,
    name: 'Mumbai Regional Office',
    code: 'BOM-RO',
    address: { city: 'Mumbai', state: 'Maharashtra', country: 'India' },
  });

  const [engDept, hrDept, finDept] = await Department.create([
    { organizationId: org._id, branchId: hqBranch._id, name: 'Engineering', code: 'ENG', description: 'Product & Platform Engineering' },
    { organizationId: org._id, branchId: hqBranch._id, name: 'Human Resources', code: 'HR', description: 'People Operations & Talent' },
    { organizationId: org._id, branchId: hqBranch._id, name: 'Finance & Payroll', code: 'FIN', description: 'Payroll & Statutory Finance' },
  ]);

  const [sweDesig, emDesig, hrDesig, finDesig] = await Designation.create([
    { organizationId: org._id, departmentId: engDept._id, title: 'Senior Software Engineer', code: 'SSE', jobLevel: 'L3' },
    { organizationId: org._id, departmentId: engDept._id, title: 'Engineering Manager', code: 'EM', jobLevel: 'L5' },
    { organizationId: org._id, departmentId: hrDept._id, title: 'HR Manager', code: 'HRM', jobLevel: 'L4' },
    { organizationId: org._id, departmentId: finDept._id, title: 'Payroll Lead', code: 'PAYL', jobLevel: 'L4' },
  ]);

  // 3. Holidays & Policies
  const year = new Date().getFullYear();
  await Holiday.create([
    { organizationId: org._id, name: 'Republic Day', date: new Date(`${year}-01-26`), type: 'national', year },
    { organizationId: org._id, name: 'Independence Day', date: new Date(`${year}-08-15`), type: 'national', year },
    { organizationId: org._id, name: 'Gandhi Jayanti', date: new Date(`${year}-10-02`), type: 'national', year },
  ]);

  await HrPolicy.create({
    organizationId: org._id,
    title: 'Work Hours, Attendance & Leave Policy',
    category: 'attendance',
    version: '2.0',
    content: 'Standard office hours are 09:30 AM to 06:30 PM IST with a 15-minute grace window.',
    requiresAcknowledgement: true,
  });

  // 4. Shifts
  const [dayShift, nightShift] = await Shift.create([
    {
      organizationId: org._id,
      name: 'General Day Shift',
      code: 'GEN-DAY',
      startTime: '09:30',
      endTime: '18:30',
      isOvernight: false,
      isDefault: true,
    },
    {
      organizationId: org._id,
      name: 'Global Night Shift',
      code: 'NIGHT-OPS',
      startTime: '22:00',
      endTime: '06:00',
      isOvernight: true,
    },
  ]);

  // 5. Leave Types & Policies
  const [clType, slType, elType, ulType] = await LeaveType.create([
    { organizationId: org._id, name: 'Casual Leave', code: 'CL', isPaid: true, annualQuota: 12, approvalLevels: 1 },
    { organizationId: org._id, name: 'Sick Leave', code: 'SL', isPaid: true, annualQuota: 10, approvalLevels: 1 },
    { organizationId: org._id, name: 'Earned Leave', code: 'EL', isPaid: true, annualQuota: 15, allowCarryForward: true, maxCarryForwardDays: 10, allowEncashment: true, maxEncashmentDays: 15, approvalLevels: 2 },
    { organizationId: org._id, name: 'Unpaid Leave', code: 'LWP', isPaid: false, annualQuota: 0, approvalLevels: 1 },
  ]);
  await LeavePolicy.create({
    organizationId: org._id,
    name: 'Standard Earned Leave Policy',
    leaveTypeId: elType._id,
    probationRestricted: true,
  });

  // 6. Employees & 6 Role Accounts
  const mgrEmp = await Employee.create({
    organizationId: org._id,
    employeeCode: 'EMP-0001',
    firstName: 'Arjun',
    lastName: 'Mehta',
    email: 'manager@acme.dev',
    phone: '+91-9876500001',
    branchId: hqBranch._id,
    departmentId: engDept._id,
    designationId: emDesig._id,
    joiningDate: new Date(`${year - 2}-03-15`),
    status: 'active',
    financialDetails: {
      bankName: 'HDFC Bank',
      accountHolderName: 'Arjun Mehta',
      accountNumber: '50100234567890',
      ifscCode: 'HDFC0000123',
      pan: 'ABCDE1234F',
      uan: '100900800701',
      taxRegime: 'new',
    },
  });

  const devEmp = await Employee.create({
    organizationId: org._id,
    employeeCode: 'EMP-0002',
    firstName: 'Priya',
    lastName: 'Sharma',
    email: 'employee@acme.dev',
    phone: '+91-9876500002',
    branchId: hqBranch._id,
    departmentId: engDept._id,
    designationId: sweDesig._id,
    reportingManagerId: mgrEmp._id,
    joiningDate: new Date(`${year - 1}-06-01`),
    status: 'active',
    financialDetails: {
      bankName: 'ICICI Bank',
      accountHolderName: 'Priya Sharma',
      accountNumber: '000401234567',
      ifscCode: 'ICIC0000004',
      pan: 'BCDEF2345G',
      uan: '100900800702',
      taxRegime: 'new',
    },
  });

  const hrEmp = await Employee.create({
    organizationId: org._id,
    employeeCode: 'EMP-0003',
    firstName: 'Neha',
    lastName: 'Kapoor',
    email: 'hr@acme.dev',
    phone: '+91-9876500003',
    branchId: hqBranch._id,
    departmentId: hrDept._id,
    designationId: hrDesig._id,
    joiningDate: new Date(`${year - 2}-01-10`),
    status: 'active',
  });

  const payEmp = await Employee.create({
    organizationId: org._id,
    employeeCode: 'EMP-0004',
    firstName: 'Rohan',
    lastName: 'Verma',
    email: 'payroll@acme.dev',
    phone: '+91-9876500004',
    branchId: hqBranch._id,
    departmentId: finDept._id,
    designationId: finDesig._id,
    joiningDate: new Date(`${year - 1}-02-01`),
    status: 'active',
  });

  const adminEmp = await Employee.create({
    organizationId: org._id,
    employeeCode: 'EMP-0005',
    firstName: 'Vikram',
    lastName: 'Rao',
    email: 'admin@acme.dev',
    phone: '+91-9876500005',
    branchId: hqBranch._id,
    departmentId: hrDept._id,
    joiningDate: new Date(`${year - 3}-01-01`),
    status: 'active',
  });

  const [superUser, adminUser, hrUser, payUser, mgrUser, empUser] = await User.create([
    { fullName: 'Platform Super Admin', email: 'superadmin@nexushr.dev', passwordHash, roleId: roles.super_admin._id, roleSlug: 'super_admin', organizationId: null },
    { fullName: 'Vikram Rao', email: 'admin@acme.dev', passwordHash, roleId: roles.org_admin._id, roleSlug: 'org_admin', organizationId: org._id, employeeId: adminEmp._id },
    { fullName: 'Neha Kapoor', email: 'hr@acme.dev', passwordHash, roleId: roles.hr_manager._id, roleSlug: 'hr_manager', organizationId: org._id, employeeId: hrEmp._id },
    { fullName: 'Rohan Verma', email: 'payroll@acme.dev', passwordHash, roleId: roles.payroll_manager._id, roleSlug: 'payroll_manager', organizationId: org._id, employeeId: payEmp._id },
    { fullName: 'Arjun Mehta', email: 'manager@acme.dev', passwordHash, roleId: roles.department_manager._id, roleSlug: 'department_manager', organizationId: org._id, employeeId: mgrEmp._id },
    { fullName: 'Priya Sharma', email: 'employee@acme.dev', passwordHash, roleId: roles.employee._id, roleSlug: 'employee', organizationId: org._id, employeeId: devEmp._id },
  ]);
  void superUser;
  void nightShift;

  await Promise.all([
    Employee.updateOne({ _id: adminEmp._id }, { userId: adminUser._id }),
    Employee.updateOne({ _id: hrEmp._id }, { userId: hrUser._id }),
    Employee.updateOne({ _id: payEmp._id }, { userId: payUser._id }),
    Employee.updateOne({ _id: mgrEmp._id }, { userId: mgrUser._id }),
    Employee.updateOne({ _id: devEmp._id }, { userId: empUser._id }),
  ]);

  // 7. Shift Assignments, Sample Attendance & Leave Balances
  const todayIso = new Date().toISOString().slice(0, 10);
  const yesterdayIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  for (const emp of [mgrEmp, devEmp, hrEmp, payEmp, adminEmp]) {
    await AttendanceRecord.create([
      {
        organizationId: org._id,
        employeeId: emp._id,
        shiftId: dayShift._id,
        attendanceDate: yesterdayIso,
        checkInUtc: new Date(`${yesterdayIso}T04:00:00Z`),
        checkOutUtc: new Date(`${yesterdayIso}T13:15:00Z`),
        totalDurationMinutes: 555,
        effectiveWorkingMinutes: 495,
        overtimeMinutes: 15,
        status: 'present',
        source: 'web',
      },
      {
        organizationId: org._id,
        employeeId: emp._id,
        shiftId: dayShift._id,
        attendanceDate: todayIso,
        checkInUtc: new Date(`${todayIso}T04:05:00Z`),
        checkOutUtc: new Date(`${todayIso}T13:05:00Z`),
        totalDurationMinutes: 540,
        effectiveWorkingMinutes: 480,
        status: 'present',
        source: 'web',
      },
    ]);
    await ShiftAssignment.create({
      organizationId: org._id,
      employeeId: emp._id,
      shiftId: dayShift._id,
      effectiveFrom: new Date(`${year}-01-01`),
    });
    for (const lt of [clType, slType, elType, ulType]) {
      await LeaveBalance.create({
        organizationId: org._id,
        employeeId: emp._id,
        leaveTypeId: lt._id,
        year,
        allocated: lt.annualQuota,
      });
    }
  }

  // 8. Salary Structures & Configurable Statutory Rules (Editable by Payroll Admin)
  await SalaryComponent.create([
    { organizationId: org._id, name: 'Basic Salary', code: 'BASIC', type: 'earning', calculationType: 'percentage_of_gross', defaultValue: 50, isPartOfBasic: true },
    { organizationId: org._id, name: 'House Rent Allowance', code: 'HRA', type: 'earning', calculationType: 'percentage_of_basic', defaultValue: 40 },
    { organizationId: org._id, name: 'Special Allowance', code: 'SPECIAL', type: 'earning', calculationType: 'fixed', defaultValue: 0 },
  ]);

  const stdStructure = await SalaryStructure.create({
    organizationId: org._id,
    name: 'Standard Monthly CTC Structure',
    code: 'STD-CTC',
    isDefault: true,
    components: [
      { code: 'BASIC', name: 'Basic Salary', type: 'earning', calculationType: 'percentage_of_gross', value: 50 },
      { code: 'HRA', name: 'House Rent Allowance', type: 'earning', calculationType: 'percentage_of_basic', value: 40 },
      { code: 'SPECIAL', name: 'Special Allowance', type: 'earning', calculationType: 'percentage_of_gross', value: 30 },
    ],
  });

  await EmployeeSalary.create([
    {
      organizationId: org._id,
      employeeId: mgrEmp._id,
      salaryStructureId: stdStructure._id,
      effectiveFrom: new Date(`${year}-04-01`),
      monthlyCtcPaise: toPaise(150000),
      earnings: [
        { code: 'BASIC', name: 'Basic Salary', amountPaise: toPaise(75000), prorateOnAttendance: true },
        { code: 'HRA', name: 'House Rent Allowance', amountPaise: toPaise(30000), prorateOnAttendance: true },
        { code: 'SPECIAL', name: 'Special Allowance', amountPaise: toPaise(45000), prorateOnAttendance: true },
      ],
    },
    {
      organizationId: org._id,
      employeeId: devEmp._id,
      salaryStructureId: stdStructure._id,
      effectiveFrom: new Date(`${year}-04-01`),
      monthlyCtcPaise: toPaise(90000),
      earnings: [
        { code: 'BASIC', name: 'Basic Salary', amountPaise: toPaise(45000), prorateOnAttendance: true },
        { code: 'HRA', name: 'House Rent Allowance', amountPaise: toPaise(18000), prorateOnAttendance: true },
        { code: 'SPECIAL', name: 'Special Allowance', amountPaise: toPaise(27000), prorateOnAttendance: true },
      ],
    },
  ]);

  const fy = `${year}-${year + 1}`;
  await StatutoryRule.create([
    {
      organizationId: org._id,
      ruleType: 'EPF',
      name: 'EPF Contribution (Sample Configurable Rule)',
      financialYear: fy,
      state: 'ALL',
      effectiveFrom: new Date(`${year}-04-01`),
      config: { employeeRatePercent: 12, employerRatePercent: 12, wageCeilingPaise: toPaise(15000), notes: 'Verify ceiling & rates with payroll advisor' },
    },
    {
      organizationId: org._id,
      ruleType: 'PT',
      name: 'Karnataka Professional Tax (Sample Slab)',
      financialYear: fy,
      state: 'Karnataka',
      effectiveFrom: new Date(`${year}-04-01`),
      config: {
        slabs: [
          { minPaise: 0, maxPaise: toPaise(24999), fixedAmountPaise: 0 },
          { minPaise: toPaise(25000), maxPaise: null, fixedAmountPaise: toPaise(200) },
        ],
      },
    },
  ]);

  // 9. Sample Recruitment, Asset, Expense, Training, Performance, Announcement
  const job = await JobPosting.create({
    organizationId: org._id,
    requisitionCode: 'JOB-101',
    title: 'Full Stack MERN Engineer',
    departmentId: engDept._id,
    branchId: hqBranch._id,
    hiringManagerId: mgrEmp._id,
    description: 'Build enterprise HR and payroll capabilities with Node.js, MongoDB, and React.',
    requiredSkills: ['React', 'Node.js', 'MongoDB', 'Tailwind CSS'],
    openings: 2,
    status: 'open',
  });

  await Candidate.create({
    organizationId: org._id,
    jobPostingId: job._id,
    fullName: 'Siddharth Nair',
    email: 'siddharth.nair@example.com',
    phone: '+91-9876543210',
    experienceYears: 4,
    skills: ['React', 'Node.js', 'MongoDB'],
    stage: 'Interview',
    status: 'active',
  });

  await Asset.create({
    organizationId: org._id,
    assetCode: 'AST-1001',
    name: 'MacBook Pro 14 M3',
    category: 'laptop',
    serialNumber: 'C02YM123JG5H',
    purchaseValuePaise: toPaise(185000),
    status: 'assigned',
    assignedToEmployeeId: devEmp._id,
    assignedAt: new Date(),
  });

  await Expense.create({
    organizationId: org._id,
    employeeId: devEmp._id,
    title: 'Client Visit Cab & Meals',
    category: 'travel',
    expenseDate: new Date(),
    amountPaise: toPaise(1450),
    businessPurpose: 'Enterprise onboarding workshop travel',
    status: 'submitted',
  });

  await EmployeeLoan.create({
    organizationId: org._id,
    employeeId: devEmp._id,
    loanType: 'salary_advance',
    principalPaise: toPaise(20000),
    tenureMonths: 4,
    monthlyInstallmentPaise: toPaise(5000),
    totalPayablePaise: toPaise(20000),
    outstandingBalancePaise: toPaise(20000),
    purpose: 'Relocation deposit assistance',
    startMonth: new Date().getMonth() + 1,
    startYear: year,
    status: 'active',
    installmentSchedule: [1, 2, 3, 4].map((n) => ({
      installmentNumber: n,
      month: ((new Date().getMonth() + n - 1) % 12) + 1,
      year: year + Math.floor((new Date().getMonth() + n - 1) / 12),
      amountPaise: toPaise(5000),
      status: 'pending',
    })),
  });

  const cycle = await PerformanceCycle.create({
    organizationId: org._id,
    name: `Annual Review FY ${fy}`,
    startDate: new Date(`${year}-04-01`),
    endDate: new Date(`${year + 1}-03-31`),
    status: 'active',
  });

  await PerformanceReview.create({
    organizationId: org._id,
    cycleId: cycle._id,
    employeeId: devEmp._id,
    reviewerId: mgrEmp._id,
    goals: [
      { title: 'Deliver Payroll Automation Module', type: 'OKR', weightPercent: 50, target: '100% test coverage' },
      { title: 'Mentor Junior Engineers', type: 'KPI', weightPercent: 50, target: '2 mentees onboarded' },
    ],
    status: 'self_review',
  });

  await TrainingProgram.create({
    organizationId: org._id,
    title: 'POSH & Information Security Awareness',
    category: 'Compliance',
    trainerName: 'Neha Kapoor',
    startDate: new Date(),
    endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    mode: 'online',
    enrollments: [{ employeeId: devEmp._id }],
  });

  await Announcement.create({
    organizationId: org._id,
    title: `Welcome to NexusHR Enterprise FY ${fy}`,
    content: 'All attendance regularizations, leave applications, and monthly payslips are now live on NexusHR.',
    priority: 'important',
    publishedBy: hrUser._id,
  });

  if (!silent) {
    console.log('[Seed] Development seed complete for Acme Technologies Pvt Ltd (ACME).');
  }
  return org;
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  connectDatabase()
    .then(() => seedDevelopmentData())
    .then(() => disconnectDatabase())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Seed] Error:', err);
      process.exit(1);
    });
}
