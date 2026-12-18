import express from 'express';
import { authenticate, authorize, requireOrganization } from '../middleware/auth.middleware.js';
import * as complianceController from '../controllers/compliance.controller.js';

const router = express.Router();
router.use(authenticate, requireOrganization);

router.get('/rules', authorize('compliance.read', 'compliance.manage'), complianceController.listStatutoryRules);
router.post('/rules', authorize('compliance.manage'), complianceController.createStatutoryRule);
router.put('/rules/:id', authorize('compliance.manage'), complianceController.updateStatutoryRule);
router.get('/summary', authorize('compliance.read', 'compliance.manage'), complianceController.getComplianceSummary);

export default router;
