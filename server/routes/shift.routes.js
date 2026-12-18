import express from 'express';
import { authenticate, authorize, requireOrganization } from '../middleware/auth.middleware.js';
import * as shiftController from '../controllers/shift.controller.js';

const router = express.Router();
router.use(authenticate, requireOrganization);

router.get('/', shiftController.listShifts);
router.post('/', authorize('shifts.manage'), shiftController.createShift);
router.put('/:id', authorize('shifts.manage'), shiftController.updateShift);
router.delete('/:id', authorize('shifts.manage'), shiftController.archiveShift);

router.get('/assignments', shiftController.listAssignments);
router.post('/assignments', authorize('shifts.manage'), shiftController.assignShift);

router.get('/swaps', shiftController.listSwapRequests);
router.post('/swaps', shiftController.createSwapRequest);
router.patch('/swaps/:id/:action(approve|reject)', authorize('shifts.manage'), shiftController.reviewSwapRequest);

export default router;
