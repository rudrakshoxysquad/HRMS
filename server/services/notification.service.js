import { Notification, User } from '../models/index.js';
import { sendEmail } from './email.service.js';

export async function createNotification({
  organizationId = null,
  userId,
  title,
  message,
  category = 'system',
  link = '',
  sendEmailToo = false,
}) {
  if (!userId) return null;

  let emailDeliveryStatus = 'not_requested';
  if (sendEmailToo) {
    const user = await User.findById(userId).select('email fullName');
    if (user?.email) {
      const emailResult = await sendEmail({
        to: user.email,
        subject: `[NexusHR] ${title}`,
        html: `<p>Hi ${user.fullName},</p><p>${message}</p>`,
      });
      emailDeliveryStatus = emailResult.status;
    }
  }

  return Notification.create({
    organizationId,
    userId,
    title,
    message,
    category,
    link,
    emailDeliveryStatus,
  });
}

export async function notifyOrganizationUsers({ organizationId, roleSlugs = [], title, message, category = 'system', link = '' }) {
  const filter = { organizationId, isActive: true };
  if (roleSlugs.length > 0) {
    filter.roleSlug = { $in: roleSlugs };
  }
  const users = await User.find(filter).select('_id');
  if (users.length === 0) return [];
  const docs = users.map((u) => ({
    organizationId,
    userId: u._id,
    title,
    message,
    category,
    link,
    emailDeliveryStatus: 'not_requested',
  }));
  return Notification.insertMany(docs);
}
