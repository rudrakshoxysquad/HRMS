import express from 'express';
import { authenticate, authorize, requireOrganization } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { createUserSchema, createRoleSchema } from '../validators/auth.validator.js';
import * as rbacController from '../controllers/rbac.controller.js';

export const roleRouter = express.Router();
roleRouter.use(authenticate);
roleRouter.get('/permissions', rbacController.listPermissions);
roleRouter.get('/', rbacController.listRoles);
roleRouter.post('/', requireOrganization, authorize('roles.manage'), validate(createRoleSchema), rbacController.createRole);
roleRouter.put('/:id', authorize('roles.manage'), rbacController.updateRole);
roleRouter.delete('/:id', authorize('roles.manage'), rbacController.deleteRole);

export const userRouter = express.Router();
userRouter.use(authenticate);
userRouter.get('/', authorize('users.manage'), rbacController.listUsers);
userRouter.post('/', authorize('users.manage'), validate(createUserSchema), rbacController.createUser);
userRouter.patch('/:id', authorize('users.manage'), rbacController.updateUser);
