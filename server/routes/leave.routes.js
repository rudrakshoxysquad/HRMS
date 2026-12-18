import express from 'express';
import { authenticate, authorize, requireOrganization } from '../middleware/auth.middleware.js';
import * as leaveController from '../controllers/leave.controller.js';

const router = express.Router();
router.use(authenticate, requireOrganization);

router.get('/types', leaveController.listLeaveTypes);
router.post('/types', authorize('leave.manage'), leaveController.createLeaveType);
router.put('/types/:id', authorize('leave.manage'), leaveController.updateLeaveType);

router.get('/policies', leaveController.listLeavePolicies);
router.post('/policies', authorize('leave.manage'), leaveController.createLeavePolicy);

router.get('/balances', leaveController.listLeaveBalances);
router.post('/balances/adjust', authorize('leave.manage'), leaveController.adjustLeaveBalance);
router.get('/transactions', leaveController.listLeaveTransactions);

router.get('/', leaveController.listLeaveApplications);
router.post('/', authorize('leave.self'), leaveController.applyForLeave);
router.patch('/:id/approve', authorize('leave.approve', 'leave.manage'), leaveController.approveLeave);
router.patch('/:id/reject', authorize('leave.approve', 'leave.manage'), leaveController.rejectLeave);
router.patch('/:id/cancel', leaveController.cancelLeave);

export default router;
