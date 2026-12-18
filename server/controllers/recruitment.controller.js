import { Candidate, Employee, Interview, JobPosting, OnboardingTask } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js';
import { logAudit } from '../services/audit.service.js';

export const listJobs = asyncHandler(async (req, res) => {
  const { page, limit, skip, search } = parsePagination(req.query);
  const filter = { organizationId: req.organizationId, isArchived: false };
  if (req.query.status) filter.status = req.query.status;
  if (search) {
    filter.$or = [
      { title: { $regex: search, $options: 'i' } },
      { requisitionCode: { $regex: search, $options: 'i' } },
    ];
  }
  const [items, total] = await Promise.all([
    JobPosting.find(filter)
      .populate('departmentId', 'name')
      .populate('branchId', 'name')
      .sort('-createdAt')
      .skip(skip)
      .limit(limit),
    JobPosting.countDocuments(filter),
  ]);
  return sendSuccess(res, items, 'Job postings fetched', 200, buildPaginationMeta(total, page, limit));
});

export const createJob = asyncHandler(async (req, res) => {
  const code = req.body.requisitionCode || `JOB-${Date.now().toString().slice(-5)}`;
  const job = await JobPosting.create({ ...req.body, requisitionCode: code, organizationId: req.organizationId });
  return sendSuccess(res, job, 'Job requisition created', 201);
});

export const updateJob = asyncHandler(async (req, res) => {
  const job = await JobPosting.findOneAndUpdate(
    { _id: req.params.id, organizationId: req.organizationId },
    { $set: req.body },
    { new: true }
  );
  if (!job) throw new ApiError(404, 'Job posting not found');
  return sendSuccess(res, job, 'Job posting updated');
});

export const listCandidates = asyncHandler(async (req, res) => {
  const { page, limit, skip, search } = parsePagination(req.query);
  const filter = { organizationId: req.organizationId, isArchived: false };
  if (req.query.jobPostingId) filter.jobPostingId = req.query.jobPostingId;
  if (req.query.stage) filter.stage = req.query.stage;
  if (req.query.status) filter.status = req.query.status;
  if (search) {
    filter.$or = [
      { fullName: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
    ];
  }
  const [items, total] = await Promise.all([
    Candidate.find(filter).populate('jobPostingId', 'title requisitionCode stages').sort('-createdAt').skip(skip).limit(limit),
    Candidate.countDocuments(filter),
  ]);
  return sendSuccess(res, items, 'Candidates fetched', 200, buildPaginationMeta(total, page, limit));
});

export const createCandidate = asyncHandler(async (req, res) => {
  const payload = { ...req.body, organizationId: req.organizationId };
  if (req.file) {
    payload.resumeFile = {
      fileName: req.file.filename,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      storagePath: req.file.path,
    };
  }
  const candidate = await Candidate.create(payload);
  return sendSuccess(res, candidate, 'Candidate registered', 201);
});

export const getCandidate = asyncHandler(async (req, res) => {
  const candidate = await Candidate.findOne({ _id: req.params.id, organizationId: req.organizationId })
    .populate('jobPostingId', 'title requisitionCode departmentId stages');
  if (!candidate) throw new ApiError(404, 'Candidate not found');
  const interviews = await Interview.find({ organizationId: req.organizationId, candidateId: candidate._id })
    .populate('panelEmployeeIds', 'fullName employeeCode');
  return sendSuccess(res, { candidate, interviews });
});

export const updateCandidateStage = asyncHandler(async (req, res) => {
  const candidate = await Candidate.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!candidate) throw new ApiError(404, 'Candidate not found');

  if (req.body.stage) candidate.stage = req.body.stage;
  if (req.body.status) candidate.status = req.body.status;
  if (req.body.rejectionReason !== undefined) candidate.rejectionReason = req.body.rejectionReason;
  if (req.body.offerDetails) candidate.offerDetails = { ...candidate.offerDetails, ...req.body.offerDetails };
  if (req.body.notes !== undefined) candidate.notes = req.body.notes;
  await candidate.save();

  return sendSuccess(res, candidate, 'Candidate pipeline updated');
});

export const scheduleInterview = asyncHandler(async (req, res) => {
  const interview = await Interview.create({
    ...req.body,
    organizationId: req.organizationId,
  });
  return sendSuccess(res, interview, 'Interview scheduled', 201);
});

export const submitInterviewFeedback = asyncHandler(async (req, res) => {
  const interview = await Interview.findOne({ _id: req.params.interviewId, organizationId: req.organizationId });
  if (!interview) throw new ApiError(404, 'Interview not found');

  interview.status = 'completed';
  interview.feedback = {
    rating: req.body.rating,
    recommendation: req.body.recommendation,
    comments: req.body.comments,
    submittedBy: req.user._id,
    submittedAt: new Date(),
  };
  await interview.save();
  return sendSuccess(res, interview, 'Interview feedback recorded');
});

export const hireCandidate = asyncHandler(async (req, res) => {
  const candidate = await Candidate.findOne({ _id: req.params.id, organizationId: req.organizationId }).populate('jobPostingId');
  if (!candidate) throw new ApiError(404, 'Candidate not found');
  if (candidate.convertedEmployeeId) {
    throw new ApiError(409, 'Candidate already converted to an employee');
  }

  const nameParts = candidate.fullName.trim().split(/\s+/);
  const firstName = nameParts[0] || 'New';
  const lastName = nameParts.slice(1).join(' ') || 'Hire';
  const empCount = await Employee.countDocuments({ organizationId: req.organizationId });
  const employeeCode = `EMP-${String(empCount + 1).padStart(4, '0')}`;

  const employee = await Employee.create({
    organizationId: req.organizationId,
    employeeCode,
    firstName,
    lastName,
    email: candidate.email,
    phone: candidate.phone,
    departmentId: candidate.jobPostingId?.departmentId || req.body.departmentId || null,
    branchId: candidate.jobPostingId?.branchId || req.body.branchId || null,
    employmentType: candidate.jobPostingId?.employmentType || 'full_time',
    joiningDate: candidate.offerDetails?.joiningDate || new Date(),
    status: 'onboarding',
  });

  candidate.stage = 'Hired';
  candidate.status = 'hired';
  candidate.convertedEmployeeId = employee._id;
  await candidate.save();

  // Create default onboarding checklist tasks
  const defaultTasks = [
    { title: 'Submit Identity Proof (PAN / Aadhaar / Passport)', category: 'identity_verification', requiresDocument: true },
    { title: 'Upload Educational Certificates', category: 'document_collection', requiresDocument: true },
    { title: 'Submit Previous Employment & Relieving Letters', category: 'document_collection', requiresDocument: true },
    { title: 'Acknowledge HR & Security Policies', category: 'policy_ack', requiresDocument: false },
    { title: 'Complete IT Account & Laptop Allocation', category: 'it_setup', requiresDocument: false },
  ];

  await OnboardingTask.insertMany(
    defaultTasks.map((t) => ({
      ...t,
      organizationId: req.organizationId,
      employeeId: employee._id,
      dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    }))
  );

  await logAudit({
    organizationId: req.organizationId,
    user: req.user,
    action: 'HIRE_CANDIDATE',
    module: 'recruitment',
    recordId: candidate._id,
    summary: `Hired ${candidate.fullName} and initiated onboarding (${employee.employeeCode})`,
    req,
  });

  return sendSuccess(res, { candidate, employee }, 'Candidate hired and onboarding initiated', 201);
});

export const getRecruitmentAnalytics = asyncHandler(async (req, res) => {
  const [jobs, candidates] = await Promise.all([
    JobPosting.find({ organizationId: req.organizationId, isArchived: false }),
    Candidate.find({ organizationId: req.organizationId, isArchived: false }),
  ]);

  const byStage = {};
  for (const c of candidates) {
    byStage[c.stage] = (byStage[c.stage] || 0) + 1;
  }

  const hiredCount = candidates.filter((c) => c.status === 'hired').length;
  return sendSuccess(res, {
    openPositions: jobs.filter((j) => j.status === 'open').reduce((s, j) => s + (j.openings || 1), 0),
    totalJobs: jobs.length,
    totalCandidates: candidates.length,
    hiredCount,
    selectionRatePercent: candidates.length > 0 ? Math.round((hiredCount / candidates.length) * 1000) / 10 : 0,
    byStage,
  });
});
