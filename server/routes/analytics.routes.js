import express from 'express';
import { authenticate, authorize, requireOrganization } from '../middleware/auth.middleware.js';
import * as dashboardCtrl from '../controllers/dashboard.controller.js';
import * as reportCtrl from '../controllers/report.controller.js';
import * as commCtrl from '../controllers/communication.controller.js';
import * as settingsCtrl from '../controllers/settings.controller.js';

export const dashboardRouter = express.Router();
dashboardRouter.use(authenticate);
dashboardRouter.get('/', dashboardCtrl.getDashboardOverview);

export const reportRouter = express.Router();
reportRouter.use(authenticate, requireOrganization, authorize('reports.read'));
reportRouter.get('/:type(hr|attendance|leave|payroll|recruitment)', reportCtrl.getReport);
reportRouter.get('/:type(hr|attendance|leave|payroll|recruitment)/export', reportCtrl.exportReport);

export const notificationRouter = express.Router();
notificationRouter.use(authenticate);
notificationRouter.get('/', commCtrl.listNotifications);
notificationRouter.patch('/read-all', commCtrl.markAllRead);
notificationRouter.patch('/:id/read', commCtrl.markNotificationRead);

export const announcementRouter = express.Router();
announcementRouter.use(authenticate, requireOrganization);
announcementRouter.get('/', commCtrl.listAnnouncements);
announcementRouter.post('/', authorize('announcements.manage'), commCtrl.createAnnouncement);

export const helpdeskRouter = express.Router();
helpdeskRouter.use(authenticate, requireOrganization);
helpdeskRouter.get('/', commCtrl.listTickets);
helpdeskRouter.post('/', commCtrl.createTicket);
helpdeskRouter.patch('/:id', commCtrl.updateTicket);

export const settingsRouter = express.Router();
settingsRouter.use(authenticate);
settingsRouter.get('/', settingsCtrl.getSettings);
settingsRouter.put('/', authorize('settings.manage'), settingsCtrl.updateSettings);
settingsRouter.get('/audit-logs', authorize('audit_logs.read'), settingsCtrl.listAuditLogs);

export const searchRouter = express.Router();
searchRouter.use(authenticate);
searchRouter.get('/', settingsCtrl.globalSearch);
