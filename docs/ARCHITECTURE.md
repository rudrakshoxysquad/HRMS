# System Architecture — NexusHR Enterprise Platform

## Modular Monolith Design
- **Frontend (`client/`)**: React 18, Vite 6, Tailwind CSS, TanStack Query, React Hook Form + Zod, Recharts, Lucide Icons, Axios with silent refresh-token interceptor.
- **Backend (`server/`)**: Node.js, Express 4, Mongoose 8, JWT access tokens + HTTP-only refresh token rotation with reuse detection, Multer private document storage, PDFKit PDF generation, ExcelJS CSV/XLSX import/export, Nodemailer SMTP integration, `node-cron` scheduled jobs, Swagger/OpenAPI at `/api/docs`.
- **Database (`MongoDB`)**: Multi-tenant schema isolation via `organizationId` indexed on every tenant-owned collection.

## Financial & Payroll Precision
- Monetary values are stored in integer paise (`1 INR = 100 paise`) and evaluated via `decimal.js` (`server/utils/money.js`) to eliminate IEEE-754 floating-point drift.
- Payroll workflow enforces strict transitions: `draft -> calculated -> reviewed -> approved -> processed -> locked`. Locked runs reject modifications and recalculations.
- Statutory compliance rules (`EPF`, `ESI`, `PT`, `TDS`, `LWF`, `GRATUITY`, `BONUS`, `MIN_WAGES`) are effective-dated and organization-configurable—never hardcoded.

## Security & RBAC
- 6 system roles (`super_admin`, `org_admin`, `hr_manager`, `payroll_manager`, `department_manager`, `employee`) plus custom organization roles with granular permission keys.
- Field-level protection masks `financialDetails` and `bloodGroup` unless the caller holds `employees.financial.read` or owns the record.
- `AuditLog` collection enforces Mongoose pre-hooks prohibiting updates or deletions.
