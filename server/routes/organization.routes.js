import express from 'express';
import { authenticate, authorize, requireOrganization } from '../middleware/auth.middleware.js';
import * as orgController from '../controllers/organization.controller.js';

export const organizationRouter = express.Router();
organizationRouter.use(authenticate);

organizationRouter.get('/', orgController.listOrganizations);
organizationRouter.post('/', authorize('organizations.manage'), orgController.createOrganization);
organizationRouter.get('/current', requireOrganization, orgController.getCurrentOrganization);
organizationRouter.put('/current', requireOrganization, authorize('org_structure.manage', 'settings.manage'), orgController.updateCurrentOrganization);
organizationRouter.put('/:id', authorize('organizations.manage', 'settings.manage'), orgController.updateCurrentOrganization);

export const orgStructureRouter = express.Router();
orgStructureRouter.use(authenticate, requireOrganization);

// Branches
orgStructureRouter.get('/branches', orgController.branchHandlers.list);
orgStructureRouter.post('/branches', authorize('org_structure.manage'), orgController.branchHandlers.create);
orgStructureRouter.put('/branches/:id', authorize('org_structure.manage'), orgController.branchHandlers.update);
orgStructureRouter.delete('/branches/:id', authorize('org_structure.manage'), orgController.branchHandlers.archive);

// Departments
orgStructureRouter.get('/departments', orgController.departmentHandlers.list);
orgStructureRouter.post('/departments', authorize('org_structure.manage'), orgController.departmentHandlers.create);
orgStructureRouter.put('/departments/:id', authorize('org_structure.manage'), orgController.departmentHandlers.update);
orgStructureRouter.delete('/departments/:id', authorize('org_structure.manage'), orgController.departmentHandlers.archive);

// Designations
orgStructureRouter.get('/designations', orgController.designationHandlers.list);
orgStructureRouter.post('/designations', authorize('org_structure.manage'), orgController.designationHandlers.create);
orgStructureRouter.put('/designations/:id', authorize('org_structure.manage'), orgController.designationHandlers.update);
orgStructureRouter.delete('/designations/:id', authorize('org_structure.manage'), orgController.designationHandlers.archive);

// Holidays
orgStructureRouter.get('/holidays', orgController.holidayHandlers.list);
orgStructureRouter.post('/holidays', authorize('org_structure.manage'), orgController.holidayHandlers.create);
orgStructureRouter.put('/holidays/:id', authorize('org_structure.manage'), orgController.holidayHandlers.update);
orgStructureRouter.delete('/holidays/:id', authorize('org_structure.manage'), orgController.holidayHandlers.archive);

// HR Policies
orgStructureRouter.get('/policies', orgController.policyHandlers.list);
orgStructureRouter.post('/policies', authorize('org_structure.manage'), orgController.policyHandlers.create);
orgStructureRouter.put('/policies/:id', authorize('org_structure.manage'), orgController.policyHandlers.update);
orgStructureRouter.delete('/policies/:id', authorize('org_structure.manage'), orgController.policyHandlers.archive);
orgStructureRouter.post('/policies/:id/acknowledge', orgController.acknowledgePolicy);
