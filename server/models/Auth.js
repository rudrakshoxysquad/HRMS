import mongoose from 'mongoose';

const { Schema } = mongoose;

const permissionSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, trim: true }, // e.g. 'employees.read'
    module: { type: String, required: true, trim: true },
    action: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
  },
  { timestamps: true }
);

const roleSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, lowercase: true, trim: true },
    description: { type: String, default: '' },
    isSystem: { type: Boolean, default: false },
    permissions: [{ type: String }], // permission keys or '*'
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);
roleSchema.index({ organizationId: 1, slug: 1 }, { unique: true });

const userSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    passwordHash: { type: String, required: true, select: false },
    roleId: { type: Schema.Types.ObjectId, ref: 'Role', required: true },
    roleSlug: {
      type: String,
      required: true,
      enum: [
        'super_admin',
        'org_admin',
        'hr_manager',
        'payroll_manager',
        'department_manager',
        'employee',
        'custom',
      ],
    },
    customPermissions: { type: [String], default: [] },
    isActive: { type: Boolean, default: true },
    mustChangePassword: { type: Boolean, default: false },
    lastLoginAt: { type: Date, default: null },
    lastLoginIp: { type: String, default: '' },
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
    passwordResetTokenHash: { type: String, select: false, default: null },
    passwordResetExpiresAt: { type: Date, select: false, default: null },
    loginHistory: [
      {
        timestamp: { type: Date, default: Date.now },
        ip: String,
        userAgent: String,
        success: Boolean,
      },
    ],
  },
  { timestamps: true }
);
userSchema.index({ organizationId: 1, roleSlug: 1 });

const refreshTokenSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    familyId: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true, index: true },
    revokedAt: { type: Date, default: null },
    replacedByTokenHash: { type: String, default: null },
    createdByIp: String,
    userAgent: String,
  },
  { timestamps: true }
);

const auditLogSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    actorName: { type: String, default: 'System' },
    actorRole: { type: String, default: '' },
    action: { type: String, required: true, index: true }, // CREATE, UPDATE, DELETE, APPROVE, LOCK, LOGIN, etc.
    module: { type: String, required: true, index: true },
    recordId: { type: String, default: null, index: true },
    summary: { type: String, default: '' },
    previousValue: { type: Schema.Types.Mixed, default: null },
    newValue: { type: Schema.Types.Mixed, default: null },
    metadata: { type: Schema.Types.Mixed, default: {} },
    ipAddress: { type: String, default: '' },
  },
  { timestamps: true }
);
auditLogSchema.index({ organizationId: 1, createdAt: -1 });
auditLogSchema.index({ organizationId: 1, module: 1, createdAt: -1 });

// Immutability enforcement for audit logs
function preventAuditModification() {
  throw new Error('Audit logs are immutable and cannot be modified or deleted.');
}
auditLogSchema.pre('updateOne', preventAuditModification);
auditLogSchema.pre('updateMany', preventAuditModification);
auditLogSchema.pre('findOneAndUpdate', preventAuditModification);
auditLogSchema.pre('deleteOne', preventAuditModification);
auditLogSchema.pre('deleteMany', preventAuditModification);
auditLogSchema.pre('findOneAndDelete', preventAuditModification);

const systemSettingSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    scope: { type: String, enum: ['platform', 'organization'], default: 'organization' },
    passwordPolicy: {
      minLength: { type: Number, default: 8 },
      requireUppercase: { type: Boolean, default: true },
      requireNumber: { type: Boolean, default: true },
      requireSpecialChar: { type: Boolean, default: false },
      maxLoginAttempts: { type: Number, default: 5 },
      sessionTimeoutMinutes: { type: Number, default: 60 },
    },
    notificationSettings: {
      emailEnabled: { type: Boolean, default: false },
      inAppEnabled: { type: Boolean, default: true },
      missingCheckoutReminderHour: { type: Number, default: 20 },
      documentExpiryAlertDays: { type: Number, default: 30 },
    },
    integrationSettings: {
      smtpConfigured: { type: Boolean, default: false },
      gpsAttendanceEnabled: { type: Boolean, default: false },
      biometricWebhookEnabled: { type: Boolean, default: false },
    },
    dataExportControls: {
      allowCsvExport: { type: Boolean, default: true },
      allowPdfExport: { type: Boolean, default: true },
      retentionYears: { type: Number, default: 7 },
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

export const Permission = mongoose.model('Permission', permissionSchema);
export const Role = mongoose.model('Role', roleSchema);
export const User = mongoose.model('User', userSchema);
export const RefreshToken = mongoose.model('RefreshToken', refreshTokenSchema);
export const AuditLog = mongoose.model('AuditLog', auditLogSchema);
export const SystemSetting = mongoose.model('SystemSetting', systemSettingSchema);
