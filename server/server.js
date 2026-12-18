import fs from 'fs';
import env from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { ensurePermissionsAndRoles } from './services/bootstrap.service.js';
import { startScheduledJobs, stopScheduledJobs } from './jobs/scheduler.js';
import app from './app.js';

let server = null;

async function startServer() {
  fs.mkdirSync(env.uploadDir, { recursive: true });
  await connectDatabase();
  await ensurePermissionsAndRoles();

  // Optional dev-only auto-seed when running with an ephemeral in-memory database
  if (env.useInMemoryDb || process.env.AUTO_SEED_DEV === 'true') {
    const { seedDevelopmentData } = await import('./scripts/seed.js');
    await seedDevelopmentData({ silent: true });
  }

  startScheduledJobs();

  server = app.listen(env.port, () => {
    console.log(`[API] NexusHR Server running on port ${env.port} (${env.nodeEnv})`);
  });
}

async function shutdown(signal) {
  console.log(`[API] Received ${signal}. Closing server gracefully...`);
  stopScheduledJobs();
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDatabase();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer().catch((err) => {
  console.error('[API] Failed to start server:', err);
  process.exit(1);
});
