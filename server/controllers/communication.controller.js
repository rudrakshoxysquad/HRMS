import { Announcement, HelpdeskTicket, Notification } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { hasPermission } from '../middleware/auth.middleware.js';
import { notifyOrganizationUsers } from '../services/notification.service.js';

export const listNotifications = asyncHandler(async (req, res) => {
  const limit = Math.min(100, Number(req.query.limit) || 30);
  const [items, unreadCount] = await Promise.all([
    Notification.find({ userId: req.user._id }).sort('-createdAt').limit(limit),
    Notification.countDocuments({ userId: req.user._id, isRead: false }),
  ]);
  return sendSuccess(res, items, 'Notifications fetched', 200, { unreadCount });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const notif = await Notification.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    { $set: { isRead: true, readAt: new Date() } },
    { new: true }
  );
  if (!notif) throw new ApiError(404, 'Notification not found');
  return sendSuccess(res, notif, 'Marked as read');
});

export const markAllRead = asyncHandler(async (req, res) => {
  await Notification.updateMany(
    { userId: req.user._id, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );
  return sendSuccess(res, null, 'All notifications marked as read');
});

export const listAnnouncements = asyncHandler(async (req, res) => {
  const items = await Announcement.find({ organizationId: req.organizationId, isActive: true })
    .populate('publishedBy', 'fullName')
    .sort('-createdAt');
  return sendSuccess(res, items);
});

export const createAnnouncement = asyncHandler(async (req, res) => {
  const item = await Announcement.create({
    ...req.body,
    organizationId: req.organizationId,
    publishedBy: req.user._id,
  });

  await notifyOrganizationUsers({
    organizationId: req.organizationId,
    title: `Announcement: ${item.title}`,
    message: item.content.slice(0, 140),
    category: 'announcement',
    link: '/notifications',
  });

  return sendSuccess(res, item, 'Announcement published', 201);
});

export const listTickets = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.organizationId };
  if (!hasPermission(req.permissions, ['announcements.manage', 'users.manage']) || req.query.mine === 'true') {
    filter.employeeId = req.user.employeeId;
  }
  const tickets = await HelpdeskTicket.find(filter)
    .populate('employeeId', 'fullName employeeCode')
    .sort('-createdAt');
  return sendSuccess(res, tickets);
});

export const createTicket = asyncHandler(async (req, res) => {
  const employeeId = req.user.employeeId || req.body.employeeId;
  if (!employeeId) throw new ApiError(400, 'Employee profile required to raise helpdesk ticket');

  const ticketNumber = `TKT-${Date.now().toString().slice(-6)}`;
  const ticket = await HelpdeskTicket.create({
    organizationId: req.organizationId,
    ticketNumber,
    employeeId,
    category: req.body.category || 'general',
    priority: req.body.priority || 'medium',
    subject: req.body.subject,
    description: req.body.description,
  });
  return sendSuccess(res, ticket, 'Helpdesk ticket created', 201);
});

export const updateTicket = asyncHandler(async (req, res) => {
  const ticket = await HelpdeskTicket.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!ticket) throw new ApiError(404, 'Ticket not found');

  if (req.body.status) {
    ticket.status = req.body.status;
    if (req.body.status === 'resolved') ticket.resolvedAt = new Date();
  }
  if (req.body.comment) {
    ticket.comments.push({
      authorId: req.user._id,
      authorName: req.user.fullName,
      body: req.body.comment,
    });
  }
  await ticket.save();
  return sendSuccess(res, ticket, 'Helpdesk ticket updated');
});
