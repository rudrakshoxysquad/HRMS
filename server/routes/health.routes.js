import express from 'express';
import { getDatabaseStatus } from '../config/db.js';
import { sendSuccess } from '../utils/ApiResponse.js';

const router = express.Router();

/**
 * @openapi
 * /api/health:
 *   get:
 *     summary: Service and database health check
 *     tags: [System]
 *     responses:
 *       200:
 *         description: Health status returned
 */
router.get('/', (req, res) => {
  const db = getDatabaseStatus();
  return sendSuccess(
    res,
    {
      status: db.readyState === 1 ? 'healthy' : 'degraded',
      service: 'hrms-platform-api',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      database: db,
    },
    'Service operational'
  );
});

export default router;
