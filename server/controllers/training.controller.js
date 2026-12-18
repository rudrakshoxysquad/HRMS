import { TrainingProgram } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listTrainings = asyncHandler(async (req, res) => {
  const programs = await TrainingProgram.find({ organizationId: req.organizationId })
    .populate('enrollments.employeeId', 'fullName employeeCode')
    .sort('-startDate');
  return sendSuccess(res, programs);
});

export const createTraining = asyncHandler(async (req, res) => {
  const program = await TrainingProgram.create({ ...req.body, organizationId: req.organizationId });
  return sendSuccess(res, program, 'Training program created', 201);
});

export const enrollInTraining = asyncHandler(async (req, res) => {
  const program = await TrainingProgram.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!program) throw new ApiError(404, 'Training program not found');

  const employeeId = req.body.employeeId || req.user.employeeId;
  if (!employeeId) throw new ApiError(400, 'Employee ID required');

  const exists = program.enrollments.some((e) => String(e.employeeId) === String(employeeId));
  if (exists) throw new ApiError(409, 'Employee is already enrolled');

  if (program.enrollments.length >= program.maxParticipants) {
    throw new ApiError(400, 'Training program has reached maximum participant capacity');
  }

  program.enrollments.push({ employeeId });
  await program.save();
  return sendSuccess(res, program, 'Enrolled in training program');
});

export const updateEnrollment = asyncHandler(async (req, res) => {
  const program = await TrainingProgram.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!program) throw new ApiError(404, 'Training program not found');

  const enrollment = program.enrollments.find((e) => String(e.employeeId) === String(req.params.employeeId));
  if (!enrollment) throw new ApiError(404, 'Enrollment not found');

  if (req.body.attendanceStatus) enrollment.attendanceStatus = req.body.attendanceStatus;
  if (req.body.assessmentScore !== undefined) enrollment.assessmentScore = Number(req.body.assessmentScore);
  if (req.body.completed !== undefined) enrollment.completed = Boolean(req.body.completed);
  if (req.body.certificateIssued !== undefined) enrollment.certificateIssued = Boolean(req.body.certificateIssued);
  if (req.body.feedbackRating !== undefined) enrollment.feedbackRating = Number(req.body.feedbackRating);
  if (req.body.feedbackComment !== undefined) enrollment.feedbackComment = req.body.feedbackComment;

  await program.save();
  return sendSuccess(res, program, 'Training enrollment updated');
});
