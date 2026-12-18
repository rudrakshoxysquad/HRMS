import mongoose from 'mongoose';

const { Schema } = mongoose;

const notificationSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true },
    category: {
      type: String,
      enum: ['leave', 'attendance', 'payroll', 'document', 'training', 'announcement', 'helpdesk', 'system'],
      default: 'system',
    },
    link: { type: String, default: '' },
    isRead: { type: Boolean, default: false, index: true },
    readAt: { type: Date, default: null },
    emailDeliveryStatus: { type: String, enum: ['not_requested', 'sent', 'skipped_unconfigured', 'failed'], default: 'not_requested' },
  },
  { timestamps: true }
);
notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });

const announcementSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    title: { type: String, required: true, trim: true },
    content: { type: String, required: true },
    priority: { type: String, enum: ['normal', 'important', 'urgent'], default: 'normal' },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    expiresAt: { type: Date, default: null },
    publishedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const helpdeskTicketSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    ticketNumber: { type: String, required: true, unique: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    category: { type: String, enum: ['payroll', 'leave', 'attendance', 'it', 'documents', 'general'], default: 'general' },
    priority: { type: String, enum: ['low', 'medium', 'high', 'urgent'], default: 'medium' },
    subject: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    status: { type: String, enum: ['open', 'in_progress', 'resolved', 'closed'], default: 'open', index: true },
    assignedToUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    comments: [
      {
        authorId: { type: Schema.Types.ObjectId, ref: 'User' },
        authorName: String,
        body: String,
        createdAt: { type: Date, default: Date.now },
      },
    ],
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const Notification = mongoose.model('Notification', notificationSchema);
export const Announcement = mongoose.model('Announcement', announcementSchema);
export const HelpdeskTicket = mongoose.model('HelpdeskTicket', helpdeskTicketSchema);
