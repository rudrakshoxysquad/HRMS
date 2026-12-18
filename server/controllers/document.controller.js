import fs from 'fs';
import path from 'path';
import { EmployeeDocument } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { hasPermission } from '../middleware/auth.middleware.js';
import { logAudit } from '../services/audit.service.js';

export const listDocuments = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.organizationId, isArchived: false };
  const canManage = hasPermission(req.permissions, ['documents.manage']);

  if (!canManage) {
    // Employees can see company-wide documents and their own documents
    filter.$or = [{ scope: 'company' }, { employeeId: req.user.employeeId }];
  } else if (req.query.employeeId) {
    filter.employeeId = req.query.employeeId;
  }

  if (req.query.category) filter.category = req.query.category;
  if (req.query.scope) filter.scope = req.query.scope;

  const docs = await EmployeeDocument.find(filter)
    .populate('employeeId', 'fullName employeeCode')
    .populate('uploadedBy', 'fullName')
    .sort('-createdAt');
  return sendSuccess(res, docs);
});

export const uploadDocument = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'File upload is required');

  const scope = req.body.scope === 'company' ? 'company' : 'employee';
  const employeeId = scope === 'company' ? null : req.body.employeeId || req.user.employeeId;

  if (scope === 'employee' && !employeeId) {
    throw new ApiError(400, 'Employee ID required for employee documents');
  }

  const doc = await EmployeeDocument.create({
    organizationId: req.organizationId,
    employeeId,
    scope,
    category: req.body.category || 'other',
    title: req.body.title || req.file.originalname,
    fileName: req.file.filename,
    originalName: req.file.originalname,
    mimeType: req.file.mimetype,
    sizeBytes: req.file.size,
    storagePath: req.file.path,
    expiryDate: req.body.expiryDate ? new Date(req.body.expiryDate) : null,
    uploadedBy: req.user._id,
  });

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'UPLOAD_DOCUMENT',
    module: 'documents',
    recordId: doc._id,
    summary: `Uploaded ${doc.scope} document "${doc.title}"`,
    req,
  });

  return sendSuccess(res, doc, 'Document uploaded', 201);
});

export const verifyDocument = asyncHandler(async (req, res) => {
  const doc = await EmployeeDocument.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!doc) throw new ApiError(404, 'Document not found');

  doc.verificationStatus = req.body.status === 'rejected' ? 'rejected' : 'verified';
  doc.verifiedBy = req.user._id;
  doc.verifiedAt = new Date();
  doc.rejectionReason = req.body.rejectionReason || '';
  await doc.save();

  return sendSuccess(res, doc, `Document ${doc.verificationStatus}`);
});

export const downloadDocument = asyncHandler(async (req, res) => {
  const doc = await EmployeeDocument.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!doc) throw new ApiError(404, 'Document not found');

  const isOwner = doc.employeeId && req.user.employeeId && String(doc.employeeId) === String(req.user.employeeId);
  if (doc.scope !== 'company' && !isOwner && !hasPermission(req.permissions, ['documents.manage'])) {
    throw new ApiError(403, 'Forbidden: cannot access this private document');
  }

  const resolvedPath = path.resolve(doc.storagePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new ApiError(404, 'Stored file not found on server');
  }

  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${doc.originalName}"`);
  return res.sendFile(resolvedPath);
});

export const archiveDocument = asyncHandler(async (req, res) => {
  const doc = await EmployeeDocument.findOneAndUpdate(
    { _id: req.params.id, organizationId: req.organizationId },
    { $set: { isArchived: true } },
    { new: true }
  );
  if (!doc) throw new ApiError(404, 'Document not found');
  return sendSuccess(res, null, 'Document archived');
});
