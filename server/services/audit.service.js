import { AuditLog } from '../models/index.js';

export async function logAudit({
  organizationId = null,
  user = null,
  action,
  module,
  recordId = null,
  summary = '',
  previousValue = null,
  newValue = null,
  metadata = {},
  req = null,
}) {
  try {
    await AuditLog.create({
      organizationId: organizationId || user?.organizationId || null,
      userId: user?._id || null,
      actorName: user?.fullName || 'System',
      actorRole: user?.roleSlug || 'system',
      action,
      module,
      recordId: recordId ? String(recordId) : null,
      summary,
      previousValue,
      newValue,
      metadata,
      ipAddress: req?.ip || req?.headers?.['x-forwarded-for'] || '',
    });
  } catch (err) {
    console.error('[AuditLog] Failed to record audit entry:', err.message);
  }
}
