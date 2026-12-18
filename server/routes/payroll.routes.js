import express from 'express';
import { authenticate, authorize, requireOrganization } from '../middleware/auth.middleware.js';
import * as payrollController from '../controllers/payroll.controller.js';

const router = express.Router();
router.use(authenticate, requireOrganization);

router.get('/components', authorize('payroll.read', 'payroll.manage'), payrollController.listComponents);
router.post('/components', authorize('payroll.manage'), payrollController.createComponent);

router.get('/structures', authorize('payroll.read', 'payroll.manage'), payrollController.listStructures);
router.post('/structures', authorize('payroll.manage'), payrollController.createStructure);

router.get('/salaries', authorize('payroll.read', 'payroll.manage'), payrollController.listEmployeeSalaries);
router.post('/salaries', authorize('payroll.manage'), payrollController.assignEmployeeSalary);

router.get('/payslips', payrollController.listPayslips);
router.get('/payslips/:id/pdf', payrollController.downloadPayslipPdf);

router.get('/', authorize('payroll.read', 'payroll.manage'), payrollController.listPayrollRuns);
router.post('/run', authorize('payroll.manage'), payrollController.createPayrollRun);
router.get('/:id', authorize('payroll.read', 'payroll.manage'), payrollController.getPayrollRunDetails);
router.post('/:id/calculate', authorize('payroll.manage'), payrollController.calculatePayroll);
router.post('/:id/review', authorize('payroll.manage'), payrollController.reviewPayroll);
router.post('/:id/approve', authorize('payroll.manage'), payrollController.approvePayroll);
router.post('/:id/process', authorize('payroll.manage'), payrollController.processPayroll);
router.post('/:id/lock', authorize('payroll.manage'), payrollController.lockPayroll);
router.post('/:id/entries/:entryId/adjust', authorize('payroll.manage'), payrollController.adjustPayrollEntry);
router.get('/:id/bank-export', authorize('payroll.read', 'payroll.manage'), payrollController.exportBankTransfer);

export default router;
