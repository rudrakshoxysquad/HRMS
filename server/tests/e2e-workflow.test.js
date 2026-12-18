import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import app from '../app.js';
import { seedDevelopmentData } from '../scripts/seed.js';
import { AuditLog, Department, Employee, LeaveType } from '../models/index.js';

let mongod;
let org;
let adminToken;
let managerToken;
let payrollToken;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  org = await seedDevelopmentData({ silent: true });

  const [adminLogin, mgrLogin, payLogin] = await Promise.all([
    request(app).post('/api/auth/login').send({ email: 'admin@acme.dev', password: 'Password@123' }),
    request(app).post('/api/auth/login').send({ email: 'manager@acme.dev', password: 'Password@123' }),
    request(app).post('/api/auth/login').send({ email: 'payroll@acme.dev', password: 'Password@123' }),
  ]);

  adminToken = adminLogin.body.data.accessToken;
  managerToken = mgrLogin.body.data.accessToken;
  payrollToken = payLogin.body.data.accessToken;
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Full Enterprise HRMS End-to-End Lifecycle', () => {
  it('executes employee creation -> login -> attendance -> leave approval -> payroll -> payslip PDF -> immutable lock', async () => {
    const dept = await Department.findOne({ organizationId: org._id, code: 'ENG' });
    const manager = await Employee.findOne({ organizationId: org._id, employeeCode: 'EMP-0001' });

    // 1. Admin creates new employee with login account
    const createEmpRes = await request(app)
      .post('/api/employees')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        firstName: 'Kiran',
        lastName: 'Desai',
        email: 'kiran.desai@acme.dev',
        departmentId: dept._id,
        reportingManagerId: manager._id,
        joiningDate: '2026-01-01',
        createUserAccount: true,
        initialPassword: 'KiranPass@123',
        financialDetails: {
          bankName: 'SBI',
          accountNumber: '30012345678',
          ifscCode: 'SBIN0000123',
          pan: 'ZZZZZ9999Z',
        },
      });
    expect(createEmpRes.status).toBe(201);
    const newEmpId = createEmpRes.body.data._id;

    // 2. New employee logs in
    const empLoginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'kiran.desai@acme.dev', password: 'KiranPass@123' });
    expect(empLoginRes.status).toBe(200);
    const empToken = empLoginRes.body.data.accessToken;

    // 3. Employee checks in (and duplicate check-in is blocked)
    const checkInRes = await request(app)
      .post('/api/attendance/check-in')
      .set('Authorization', `Bearer ${empToken}`)
      .send({ source: 'web' });
    expect(checkInRes.status).toBe(201);

    const dupCheckInRes = await request(app)
      .post('/api/attendance/check-in')
      .set('Authorization', `Bearer ${empToken}`)
      .send({ source: 'web' });
    expect(dupCheckInRes.status).toBe(409);

    // Check out
    const checkOutRes = await request(app)
      .post('/api/attendance/check-out')
      .set('Authorization', `Bearer ${empToken}`);
    expect(checkOutRes.status).toBe(200);

    // 4. Employee applies for Casual Leave (2026-12-21 Monday to 2026-12-22 Tuesday)
    const cl = await LeaveType.findOne({ organizationId: org._id, code: 'CL' });
    const leaveRes = await request(app)
      .post('/api/leaves')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        leaveTypeId: cl._id,
        startDate: '2026-12-21',
        endDate: '2026-12-22',
        reason: 'Family function',
      });
    expect(leaveRes.status).toBe(201);
    expect(leaveRes.body.data.totalDays).toBe(2);

    // Overlapping leave must be rejected with 409
    const overlapRes = await request(app)
      .post('/api/leaves')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        leaveTypeId: cl._id,
        startDate: '2026-12-22',
        endDate: '2026-12-23',
        reason: 'Overlap test',
      });
    expect(overlapRes.status).toBe(409);

    // 5. Manager approves leave
    const approveLeaveRes = await request(app)
      .patch(`/api/leaves/${leaveRes.body.data._id}/approve`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ comment: 'Approved' });
    expect(approveLeaveRes.status).toBe(200);
    expect(approveLeaveRes.body.data.status).toBe('approved');

    // 6. Payroll Manager assigns salary & runs December 2026 payroll
    const assignSalRes = await request(app)
      .post('/api/payroll/salaries')
      .set('Authorization', `Bearer ${payrollToken}`)
      .send({
        employeeId: newEmpId,
        monthlyCtcRupees: 60000,
        effectiveFrom: '2026-04-01',
        earnings: [
          { code: 'BASIC', name: 'Basic Salary', amountRupees: 30000, prorateOnAttendance: true },
          { code: 'HRA', name: 'HRA', amountRupees: 15000, prorateOnAttendance: true },
          { code: 'SPECIAL', name: 'Special Allowance', amountRupees: 15000, prorateOnAttendance: true },
        ],
      });
    expect(assignSalRes.status).toBe(201);

    const runRes = await request(app)
      .post('/api/payroll/run')
      .set('Authorization', `Bearer ${payrollToken}`)
      .send({ month: 12, year: 2026 });
    expect(runRes.status).toBe(201);
    const runId = runRes.body.data._id;

    const calcRes = await request(app)
      .post(`/api/payroll/${runId}/calculate`)
      .set('Authorization', `Bearer ${payrollToken}`);
    expect(calcRes.status).toBe(200);
    expect(calcRes.body.data.status).toBe('calculated');
    expect(calcRes.body.data.totals.employeeCount).toBeGreaterThanOrEqual(3);

    await request(app).post(`/api/payroll/${runId}/review`).set('Authorization', `Bearer ${payrollToken}`).send({});
    await request(app).post(`/api/payroll/${runId}/approve`).set('Authorization', `Bearer ${payrollToken}`).send({});
    const procRes = await request(app).post(`/api/payroll/${runId}/process`).set('Authorization', `Bearer ${payrollToken}`).send({});
    expect(procRes.status).toBe(200);
    expect(procRes.body.data.status).toBe('processed');

    const lockRes = await request(app).post(`/api/payroll/${runId}/lock`).set('Authorization', `Bearer ${payrollToken}`).send({});
    expect(lockRes.status).toBe(200);
    expect(lockRes.body.data.status).toBe('locked');

    // Locked payroll must reject recalculation
    const recalcLocked = await request(app)
      .post(`/api/payroll/${runId}/calculate`)
      .set('Authorization', `Bearer ${payrollToken}`);
    expect(recalcLocked.status).toBe(409);

    // 7. Employee lists & downloads their PDF payslip
    const payslipsRes = await request(app)
      .get('/api/payroll/payslips')
      .set('Authorization', `Bearer ${empToken}`);
    expect(payslipsRes.status).toBe(200);
    expect(payslipsRes.body.data.length).toBeGreaterThanOrEqual(1);

    const pdfRes = await request(app)
      .get(`/api/payroll/payslips/${payslipsRes.body.data[0]._id}/pdf`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.toString('utf8', 0, 5)).toBe('%PDF-');

    // 8. Verify Audit Logs exist and cannot be mutated
    const logCount = await AuditLog.countDocuments({ organizationId: org._id });
    expect(logCount).toBeGreaterThan(0);
    await expect(AuditLog.deleteMany({ organizationId: org._id })).rejects.toThrow(/immutable/i);
  });
});
