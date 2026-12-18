import express from 'express';
import { authenticate, authorize, requireOrganization } from '../middleware/auth.middleware.js';
import * as attendanceController from '../controllers/attendance.controller.js';

const router = express.Router();
router.use(authenticate, requireOrganization);

router.get('/', attendanceController.listAttendance);
router.get('/today', attendanceController.getTodayAttendance);
router.get('/summary', attendanceController.getAttendanceSummary);
router.get('/calendar', attendanceController.getAttendanceCalendar);
router.post('/check-in', authorize('attendance.self'), attendanceController.checkIn);
router.post('/check-out', authorize('attendance.self'), attendanceController.checkOut);
router.post('/break/start', authorize('attendance.self'), attendanceController.startBreak);
router.post('/break/end', authorize('attendance.self'), attendanceController.endBreak);
router.get('/corrections', attendanceController.listCorrections);
router.post('/correction', authorize('attendance.self'), attendanceController.requestCorrection);
router.patch('/corrections/:id/:action(approve|reject)', authorize('attendance.manage'), attendanceController.reviewCorrection);
router.post('/regularize', authorize('attendance.manage'), attendanceController.hrRegularizeAttendance);

export default router;
