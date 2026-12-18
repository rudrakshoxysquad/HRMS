import { PerformanceCycle, PerformanceReview } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { hasPermission } from '../middleware/auth.middleware.js';

export const listCycles = asyncHandler(async (req, res) => {
  const cycles = await PerformanceCycle.find({ organizationId: req.organizationId }).sort('-startDate');
  return sendSuccess(res, cycles);
});

export const createCycle = asyncHandler(async (req, res) => {
  const cycle = await PerformanceCycle.create({ ...req.body, organizationId: req.organizationId });
  return sendSuccess(res, cycle, 'Performance cycle created', 201);
});

export const listReviews = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.organizationId };
  const canManage = hasPermission(req.permissions, ['performance.manage']);
  if (!canManage || req.query.mine === 'true') {
    filter.employeeId = req.user.employeeId;
  } else if (req.query.employeeId) {
    filter.employeeId = req.query.employeeId;
  }
  if (req.query.cycleId) filter.cycleId = req.query.cycleId;

  const reviews = await PerformanceReview.find(filter)
    .populate('cycleId', 'name startDate endDate ratingScaleMax')
    .populate('employeeId', 'fullName employeeCode departmentId')
    .populate('reviewerId', 'fullName employeeCode')
    .sort('-createdAt');
  return sendSuccess(res, reviews);
});

export const createReview = asyncHandler(async (req, res) => {
  const review = await PerformanceReview.create({
    ...req.body,
    organizationId: req.organizationId,
  });
  return sendSuccess(res, review, 'Performance review initialized', 201);
});

export const updateReview = asyncHandler(async (req, res) => {
  const review = await PerformanceReview.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!review) throw new ApiError(404, 'Performance review not found');

  const isOwner = req.user.employeeId && String(req.user.employeeId) === String(review.employeeId);
  const canManage = hasPermission(req.permissions, ['performance.manage']);
  if (!isOwner && !canManage) throw new ApiError(403, 'Forbidden');

  if (Array.isArray(req.body.goals)) review.goals = req.body.goals;

  if (req.body.selfAssessment) {
    review.selfAssessment = { ...req.body.selfAssessment, submittedAt: new Date() };
    if (review.status === 'goal_setting' || review.status === 'self_review') {
      review.status = 'manager_review';
    }
  }

  if (req.body.managerAssessment && canManage) {
    review.managerAssessment = { ...req.body.managerAssessment, submittedAt: new Date() };
    review.finalRating = req.body.finalRating ?? req.body.managerAssessment.rating ?? review.finalRating;
    review.status = 'completed';
  }

  if (req.body.peerFeedback) {
    review.peerFeedback.push({
      fromEmployeeId: req.user.employeeId,
      rating: req.body.peerFeedback.rating,
      comments: req.body.peerFeedback.comments,
    });
  }

  await review.save();
  return sendSuccess(res, review, 'Performance review updated');
});
