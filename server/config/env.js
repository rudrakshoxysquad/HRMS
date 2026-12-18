import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5001,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/hrms_enterprise',
  useInMemoryDb: process.env.USE_IN_MEMORY_DB === 'true' && process.env.NODE_ENV !== 'production',
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET || 'dev_access_secret_change_in_production_64chars_min',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET || 'dev_refresh_secret_change_in_production_64chars_min',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  cookieSameSite: process.env.COOKIE_SAME_SITE || 'lax',
  uploadDir:
    process.env.UPLOAD_DIR ||
    (process.env.VERCEL ? '/tmp/hrms-uploads' : path.resolve(__dirname, '../storage/uploads')),
  maxFileSizeMb: Number(process.env.MAX_FILE_SIZE_MB) || 10,
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    fromName: process.env.SMTP_FROM_NAME || 'NexusHR Enterprise',
    fromEmail: process.env.SMTP_FROM_EMAIL || 'noreply@nexushr.local',
  },
};

export default env;
