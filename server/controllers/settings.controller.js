import { Asset, AuditLog, Employee, JobPosting, SystemSetting } from '../models/index.js';
import { getDatabaseStatus } from '../config/db.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js';
import { isSmtpConfigured } from '../services/email.service.js';
import { logAudit } from '../services/audit.service.js';

export const getSettings = asyncHandler(async (req, res) => {
  let settings = await SystemSetting.findOne({ organizationId: req.organizationId });
  if (!settings) {
    settings = await SystemSetting.create({
      organizationId: req.organizationId,
      scope: req.organizationId ? 'organization' : 'platform',
      integrationSettings: {
        smtpConfigured: isSmtpConfigured(),
        gpsAttendanceEnabled: false,
        biometricWebhookEnabled: false,
      },
    });
  }
  return sendSuccess(res, {
    settings,
    systemHealth: {
      database: getDatabaseStatus(),
      smtpConfigured: isSmtpConfigured(),
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
    },
  });
});

export const updateSettings = asyncHandler(async (req, res) => {
  let settings = await SystemSetting.findOne({ organizationId: req.organizationId });
  if (!settings) {
    settings = new SystemSetting({ organizationId: req.organizationId });
  }
  if (req.body.passwordPolicy) settings.passwordPolicy = { ...settings.passwordPolicy, ...req.body.passwordPolicy };
  if (req.body.notificationSettings) settings.notificationSettings = { ...settings.notificationSettings, ...req.body.notificationSettings };
  if (req.body.dataExportControls) settings.dataExportControls = { ...settings.dataExportControls, ...req.body.dataExportControls };
  settings.updatedBy = req.user._id;
  await settings.save();

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'UPDATE',
    module: 'settings',
    recordId: settings._id,
    summary: 'Updated system & security settings',
    req,
  });

  return sendSuccess(res, settings, 'Settings updated');
});

export const listAuditLogs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, '-createdAt');
  const filter = {};
  if (req.user.roleSlug !== 'super_admin' || req.organizationId) {
    filter.organizationId = req.organizationId;
  }
  if (req.query.module) filter.module = req.query.module;
  if (req.query.action) filter.action = req.query.action;

  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort('-createdAt').skip(skip).limit(limit),
    AuditLog.countDocuments(filter),
  ]);

  return sendSuccess(res, items, 'Audit logs fetched', 200, buildPaginationMeta(total, page, limit));
});

export const globalSearch = asyncHandler(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2 || !req.organizationId) {
    return sendSuccess(res, { employees: [], jobs: [], assets: [] });
  }

  const regex = { $regex: q, $options: 'i' };
  const [employees, jobs, assets] = await Promise.all([
    Employee.find({
      organizationId: req.organizationId,
      isArchived: false,
      $or: [{ fullName: regex }, { employeeCode: regex }, { email: regex }],
    })
      .select('fullName employeeCode email status')
      .limit(6),
    JobPosting.find({
      organizationId: req.organizationId,
      isArchived: false,
      $or: [{ title: regex }, { requisitionCode: regex }],
    })
      .select('title requisitionCode status')
      .limit(4),
    Asset.find({
      organizationId: req.organizationId,
      $or: [{ name: regex }, { assetCode: regex }, { serialNumber: regex }],
    })
      .select('name assetCode status')
      .limit(4),
  ]);

  return sendSuccess(res, { employees, jobs, assets });
});
