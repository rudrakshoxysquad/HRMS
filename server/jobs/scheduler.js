import cron from 'node-cron';
import { AttendanceRecord, Employee, EmployeeDocument } from '../models/index.js';
import { createNotification } from '../services/notification.service.js';

let scheduledTasks = [];

export function startScheduledJobs() {
  if (scheduledTasks.length > 0) return;

  // Daily at 21:30 UTC: Flag unclosed check-ins older than 14 hours & notify employees
  const checkoutTask = cron.schedule('30 21 * * *', async () => {
    try {
      const cutoff = new Date(Date.now() - 14 * 60 * 60 * 1000);
      const stale = await AttendanceRecord.find({
        checkInUtc: { $lte: cutoff },
        checkOutUtc: null,
        isMissingCheckout: false,
      });

      for (const rec of stale) {
        rec.isMissingCheckout = true;
        await rec.save();
        const emp = await Employee.findById(rec.employeeId).select('userId');
        if (emp?.userId) {
          await createNotification({
            organizationId: rec.organizationId,
            userId: emp.userId,
            title: 'Missing Check-out Reminder',
            message: `Your attendance record on ${rec.attendanceDate} is missing a check-out timestamp. Please submit a regularization request.`,
            category: 'attendance',
            link: '/attendance',
          });
        }
      }
    } catch (err) {
      console.error('[Scheduler] Missing checkout job failed:', err.message);
    }
  });

  // Daily at 08:00 UTC: Alert HR on documents expiring within 30 days
  const expiryTask = cron.schedule('0 8 * * *', async () => {
    try {
      const horizon = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      const expiring = await EmployeeDocument.find({
        isArchived: false,
        expiryDate: { $gte: new Date(), $lte: horizon },
      }).limit(50);

      for (const doc of expiring) {
        if (doc.uploadedBy) {
          await createNotification({
            organizationId: doc.organizationId,
            userId: doc.uploadedBy,
            title: 'Document Expiry Alert',
            message: `Document "${doc.title}" expires on ${doc.expiryDate.toISOString().slice(0, 10)}.`,
            category: 'document',
            link: '/documents',
          });
        }
      }
    } catch (err) {
      console.error('[Scheduler] Document expiry job failed:', err.message);
    }
  });

  scheduledTasks = [checkoutTask, expiryTask];
}

export function stopScheduledJobs() {
  for (const t of scheduledTasks) {
    t.stop();
  }
  scheduledTasks = [];
}
