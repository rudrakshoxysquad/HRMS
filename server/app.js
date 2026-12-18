import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import env from './config/env.js';
import { mountSwagger } from './config/swagger.js';

import healthRoutes from './routes/health.routes.js';
import authRoutes from './routes/auth.routes.js';
import { roleRouter, userRouter } from './routes/rbac.routes.js';
import { organizationRouter, orgStructureRouter } from './routes/organization.routes.js';
import employeeRoutes from './routes/employee.routes.js';
import attendanceRoutes from './routes/attendance.routes.js';
import shiftRoutes from './routes/shift.routes.js';
import leaveRoutes from './routes/leave.routes.js';
import payrollRoutes from './routes/payroll.routes.js';
import complianceRoutes from './routes/compliance.routes.js';
import {
  recruitmentRouter,
  onboardingRouter,
  expenseRouter,
  loanRouter,
  performanceRouter,
  documentRouter,
  assetRouter,
  trainingRouter,
  exitRouter,
} from './routes/lifecycle.routes.js';
import {
  dashboardRouter,
  reportRouter,
  notificationRouter,
  announcementRouter,
  helpdeskRouter,
  settingsRouter,
  searchRouter,
} from './routes/analytics.routes.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';

const app = express();

app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

const allowedOrigins = env.clientUrl.split(',').map((s) => s.trim()).filter(Boolean);
if (process.env.VERCEL_URL) {
  allowedOrigins.push(`https://${process.env.VERCEL_URL}`);
}
if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
  allowedOrigins.push(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
}

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Organization-Id'],
  })
);

app.use(
  '/api',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.nodeEnv === 'test' ? 10000 : 1500,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

app.use(express.json({ limit: '4mb' }));
app.use(express.urlencoded({ extended: true, limit: '4mb' }));
app.use(cookieParser());

if (env.nodeEnv !== 'test') {
  app.use(morgan('dev'));
}

function sanitizeObject(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeObject);
  const clean = {};
  for (const [key, val] of Object.entries(obj)) {
    if (key.startsWith('$') || key.includes('.')) continue;
    clean[key] = sanitizeObject(val);
  }
  return clean;
}

app.use((req, res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }
  next();
});

// Mount Swagger API Docs
mountSwagger(app);

// Core & All 20 Modules
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/roles', roleRouter);
app.use('/api/users', userRouter);
app.use('/api/organizations', organizationRouter);
app.use('/api/org', orgStructureRouter);
app.use('/api/employees', employeeRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/shifts', shiftRoutes);
app.use('/api/leaves', leaveRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/compliance', complianceRoutes);
app.use('/api/recruitment', recruitmentRouter);
app.use('/api/onboarding', onboardingRouter);
app.use('/api/expenses', expenseRouter);
app.use('/api/loans', loanRouter);
app.use('/api/performance', performanceRouter);
app.use('/api/documents', documentRouter);
app.use('/api/assets', assetRouter);
app.use('/api/training', trainingRouter);
app.use('/api/exits', exitRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/reports', reportRouter);
app.use('/api/notifications', notificationRouter);
app.use('/api/announcements', announcementRouter);
app.use('/api/helpdesk', helpdeskRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/search', searchRouter);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
