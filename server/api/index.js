import fs from 'fs';
import env from '../config/env.js';
import { connectDatabase } from '../config/db.js';
import { ensurePermissionsAndRoles } from '../services/bootstrap.service.js';
import app from '../app.js';

let initialized = false;
let initPromise = null;

async function ensureInitialized() {
  if (initialized) return;
  if (!initPromise) {
    initPromise = (async () => {
      fs.mkdirSync(env.uploadDir, { recursive: true });
      if (process.env.MONGODB_URI) {
        await connectDatabase();
        await ensurePermissionsAndRoles();
      }
      initialized = true;
    })().catch((err) => {
      initPromise = null;
      console.error('[Vercel API] Initialization error:', err.message);
    });
  }
  await initPromise;
}

export default async function handler(req, res) {
  await ensureInitialized();
  return app(req, res);
}
