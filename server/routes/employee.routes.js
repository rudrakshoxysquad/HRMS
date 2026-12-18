import express from 'express';
import { authenticate, authorize, requireOrganization } from '../middleware/auth.middleware.js';
import { upload } from '../middleware/upload.middleware.js';
import * as employeeController from '../controllers/employee.controller.js';

const router = express.Router();

router.use(authenticate, requireOrganization);

router.get('/', authorize('employees.read', 'employees.manage'), employeeController.listEmployees);
router.get('/export', authorize('employees.read', 'employees.manage'), employeeController.exportEmployees);
router.post('/import', authorize('employees.manage'), upload.single('file'), employeeController.importEmployees);
router.post('/', authorize('employees.manage'), employeeController.createEmployee);
router.get('/:id', employeeController.getEmployee);
router.get('/:id/profile', employeeController.getEmployeeProfileBundle);
router.put('/:id', authorize('employees.manage'), employeeController.updateEmployee);
router.delete('/:id', authorize('employees.manage'), employeeController.archiveEmployee);

export default router;
