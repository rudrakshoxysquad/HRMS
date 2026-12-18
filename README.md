# NexusHR — Enterprise HRMS, Payroll & Attendance Management System

A full-stack MERN (MongoDB, Express.js, React.js, Node.js) JavaScript application managing the complete employee lifecycle across 20 integrated enterprise modules.

## Implemented Modules (All 20)
1. **Organization & HR Administration** — Multi-tenant organizations, branches, departments, designations, holiday calendars, HR policies & acknowledgements.
2. **Employee Management** — Employee directory, auto employee codes, 10-tab 360° profile, field-level financial protection, Excel/CSV bulk import & export.
3. **Recruitment & ATS** — Job requisitions, configurable candidate stages, interviews & feedback, hire-to-onboarding conversion.
4. **Employee Onboarding** — Automated checklists, task tracking, offer & appointment letter PDFs.
5. **Attendance Management** — UTC timestamps with org-timezone display, duplicate check-in prevention, breaks, overnight shift metrics, overtime, corrections, HR regularization.
6. **Shift & Roster Management** — Day/overnight shifts, individual & bulk department assignment, shift swap requests.
7. **Leave Management** — Leave types/policies, accrual & balances, overlap prevention, 1- or 2-level approval, transaction ledger, attendance sync.
8. **Payroll Management** — Decimal-safe paise engine, salary structures, attendance/leave/overtime/expense/loan integration, `Draft -> Calculated -> Reviewed -> Approved -> Processed -> Locked` workflow, PDF payslips, bank transfer CSV export.
9. **Employee Self-Service (My Workspace)** — Personal dashboard, punch in/out, leave balances, payslips, policies, holidays, helpdesk tickets.
10. **Performance Management** — Review cycles, KPI/OKR goals, self & manager assessments, peer feedback.
11. **Expenses & Reimbursements** — Receipt uploads, two-stage manager/finance approval, payroll reimbursement sync.
12. **Loans & Advances** — Installment schedule generator, approvals, payroll EMI recovery, early repayment.
13. **Statutory Compliance (India)** — Effective-dated, state-specific configurable rules (`EPF`, `ESI`, `PT`, `TDS`, `LWF`, `GRATUITY`, `BONUS`, `MIN_WAGES`).
14. **Document Management** — Private storage, document verification, expiry tracking, authorized downloads.
15. **Asset Management** — Asset inventory, assignment/return/transfer history, maintenance logs.
16. **Training & Development** — Training programs, enrollments, assessments, certifications.
17. **Exit Management & Final Settlement** — Resignation, clearances (Dept/IT/Finance/Assets), F&F calculator, experience & relieving letter PDFs.
18. **Reports & Analytics** — HR, Attendance, Leave, Payroll, and Recruitment reports with CSV, Excel, PDF, and Print exports.
19. **Notifications & Communication** — In-app notifications, SMTP email support (when configured), announcements, helpdesk tickets.
20. **Settings, RBAC & Audit Logs** — Custom roles, granular permissions, user management, immutable audit logs, system health.

## Quick Start (Development)
1. Install dependencies:
   ```bash
   npm install && npm --prefix server install && npm --prefix client install
   ```
2. Configure `server/.env` (set `MONGODB_URI` or `USE_IN_MEMORY_DB=true` if no local MongoDB daemon is running).
3. Run development servers (API on `:5001`, Vite Web on `:5173`):
   ```bash
   npm run dev
   ```
4. API Documentation (Swagger/OpenAPI): `http://localhost:5001/api/docs`

### Development Seed Accounts (Password: `Password@123`)
- Super Admin: `superadmin@nexushr.dev`
- Organization Admin: `admin@acme.dev`
- HR Manager: `hr@acme.dev`
- Payroll Manager: `payroll@acme.dev`
- Department Manager: `manager@acme.dev`
- Employee: `employee@acme.dev`

## Testing
```bash
npm test
```
- Backend (`server/`): Vitest + Supertest + MongoDB Memory Server (`health`, `auth`, `business-logic`, `e2e-workflow`).
- Frontend (`client/`): Vitest + React Testing Library (`App.test.jsx`).
