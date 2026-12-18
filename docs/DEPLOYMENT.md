# Production Deployment & Operations Guide

## 1. Environment Preparation
Copy `.env.example` to `.env` (or configure secrets in your hosting provider's secret manager):
- Set `NODE_ENV=production`
- Set `USE_IN_MEMORY_DB=false`
- Set `MONGODB_URI` to your MongoDB Atlas SRV connection string (`mongodb+srv://...`)
- Generate strong 64+ character random secrets for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`
- Set `COOKIE_SECURE=true` and `COOKIE_SAME_SITE=strict` (or `lax` if cross-subdomain) behind HTTPS
- Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM_EMAIL` for real email notifications and password reset delivery

## 2. Docker Deployment (Recommended for VPS / Cloud VM)
```bash
docker compose up -d --build
```
- Nginx serves the production Vite React bundle on port 80 with SPA fallback (`try_files $uri $uri/ /index.html`) and proxies `/api/*` to the Node.js API container.
- Persistent volumes store MongoDB data (`mongo_data`) and private uploaded documents (`uploads_data`).

## 3. VPS / Bare-Metal Node.js Deployment (PM2 + Nginx)
1. Install Node.js 20+ and build the frontend:
   ```bash
   cd client && npm ci && npm run build
   ```
2. Install server dependencies and start with PM2:
   ```bash
   cd server && npm ci --omit=dev
   pm2 start server.js --name nexushr-api
   pm2 save
   ```
3. Configure Nginx with `client/nginx.conf` (pointing `/api/` to `http://127.0.0.1:5001/api/` and `root` to `client/dist`).
4. Issue SSL certificate using Certbot (`certbot --nginx -d hrms.yourdomain.com`).

## 4. Managed Hosting (Render / Railway / Vercel)
- **Backend (`server/`)**: Deploy as a Node.js web service with `npm start`, health check `/api/health`, and persistent disk mounted at `UPLOAD_DIR` (or swap storage adapter for AWS S3 / GCS).
- **Frontend (`client/`)**: Deploy `dist/` to Vercel/Netlify/Cloudflare Pages with `VITE_API_BASE_URL=https://api.yourdomain.com/api` and SPA rewrite `/* -> /index.html`.
- **Database**: MongoDB Atlas M10+ with automated daily snapshots, IP allowlisting, and TLS enabled.

## 5. Backup & Restore Strategy
- Enable MongoDB Atlas Continuous Cloud Backup or run scheduled `mongodump --uri="$MONGODB_URI" --archive=backup.gz --gzip`.
- Back up `server/storage/uploads` daily to encrypted object storage.
- Verify restore drills quarterly before statutory payroll cycles.
