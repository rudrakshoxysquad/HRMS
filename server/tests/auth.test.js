import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import app from '../app.js';
import { Organization, User } from '../models/index.js';
import { ensurePermissionsAndRoles } from '../services/bootstrap.service.js';
import { hashPassword } from '../services/auth.service.js';

let mongod;
let orgA;
let orgB;
let roles;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  roles = await ensurePermissionsAndRoles();

  orgA = await Organization.create({ name: 'Org Alpha', code: 'ALPHA' });
  orgB = await Organization.create({ name: 'Org Beta', code: 'BETA' });

  await User.create({
    fullName: 'Admin Alpha',
    email: 'admin@alpha.com',
    passwordHash: await hashPassword('Password@123'),
    roleId: roles.org_admin._id,
    roleSlug: 'org_admin',
    organizationId: orgA._id,
  });

  await User.create({
    fullName: 'Employee Alpha',
    email: 'emp@alpha.com',
    passwordHash: await hashPassword('Password@123'),
    roleId: roles.employee._id,
    roleSlug: 'employee',
    organizationId: orgA._id,
  });
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Auth, Refresh Token Rotation, RBAC & Tenant Isolation', () => {
  it('logs in, accesses /me, rotates refresh token, and blocks reuse', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@alpha.com', password: 'Password@123' });

    expect(loginRes.status).toBe(200);
    const { accessToken, refreshToken } = loginRes.body.data;
    expect(accessToken).toBeTruthy();
    expect(refreshToken).toBeTruthy();

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('admin@alpha.com');

    // Rotate refresh token
    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.refreshToken).not.toBe(refreshToken);

    // Reusing old refresh token must fail with 401
    const reuseRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken });
    expect(reuseRes.status).toBe(401);
  });

  it('enforces RBAC and tenant isolation', async () => {
    const empLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'emp@alpha.com', password: 'Password@123' });
    const empToken = empLogin.body.data.accessToken;

    // Employee cannot list users
    const forbiddenRes = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${empToken}`);
    expect(forbiddenRes.status).toBe(403);

    // Cross-organization header rejected for tenant user
    const crossOrgRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${empToken}`)
      .set('X-Organization-Id', String(orgB._id));
    expect(crossOrgRes.status).toBe(403);
  });

  it('supports forgot-password and reset-password flow', async () => {
    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'emp@alpha.com' });
    expect(forgotRes.status).toBe(200);
    const resetToken = forgotRes.body.data.resetToken;
    expect(resetToken).toBeTruthy();

    const resetRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: resetToken, newPassword: 'NewPassword@123' });
    expect(resetRes.status).toBe(200);

    const newLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'emp@alpha.com', password: 'NewPassword@123' });
    expect(newLogin.status).toBe(200);
  });
});
