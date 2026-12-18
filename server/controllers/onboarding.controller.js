import { Employee, OnboardingTask, Organization } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { generateHrLetterPdf } from '../services/pdf.service.js';

export const listOnboardingTasks = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.organizationId };
  if (req.query.employeeId) filter.employeeId = req.query.employeeId;
  if (req.query.status) filter.status = req.query.status;

  const tasks = await OnboardingTask.find(filter)
    .populate('employeeId', 'fullName employeeCode status joiningDate')
    .sort('createdAt');
  return sendSuccess(res, tasks);
});

export const createOnboardingTask = asyncHandler(async (req, res) => {
  const task = await OnboardingTask.create({ ...req.body, organizationId: req.organizationId });
  return sendSuccess(res, task, 'Onboarding task created', 201);
});

export const updateOnboardingTask = asyncHandler(async (req, res) => {
  const task = await OnboardingTask.findOne({ _id: req.params.id, organizationId: req.organizationId });
  if (!task) throw new ApiError(404, 'Onboarding task not found');

  if (req.body.status) {
    task.status = req.body.status;
    if (req.body.status === 'completed') {
      task.completedAt = new Date();
      task.completedBy = req.user._id;
    }
  }
  if (req.body.title) task.title = req.body.title;
  if (req.body.documentId) task.documentId = req.body.documentId;
  await task.save();

  // If all tasks for employee are completed, activate employee if still onboarding
  const remaining = await OnboardingTask.countDocuments({
    organizationId: req.organizationId,
    employeeId: task.employeeId,
    status: { $ne: 'completed' },
  });
  if (remaining === 0) {
    await Employee.updateOne(
      { _id: task.employeeId, status: 'onboarding' },
      { $set: { status: 'probation' } }
    );
  }

  return sendSuccess(res, task, 'Onboarding task updated');
});

export const getOnboardingSummary = asyncHandler(async (req, res) => {
  const [onboardingEmployees, tasks] = await Promise.all([
    Employee.find({ organizationId: req.organizationId, isArchived: false, status: 'onboarding' })
      .populate('departmentId', 'name')
      .select('fullName employeeCode joiningDate status departmentId'),
    OnboardingTask.find({ organizationId: req.organizationId }),
  ]);

  const progressByEmployee = onboardingEmployees.map((emp) => {
    const empTasks = tasks.filter((t) => String(t.employeeId) === String(emp._id));
    const completed = empTasks.filter((t) => t.status === 'completed').length;
    return {
      employee: emp,
      totalTasks: empTasks.length,
      completedTasks: completed,
      progressPercent: empTasks.length > 0 ? Math.round((completed / empTasks.length) * 100) : 0,
    };
  });

  return sendSuccess(res, {
    onboardingCount: onboardingEmployees.length,
    totalTasks: tasks.length,
    completedTasks: tasks.filter((t) => t.status === 'completed').length,
    progressByEmployee,
  });
});

export const downloadOnboardingLetter = asyncHandler(async (req, res) => {
  const { employeeId, type } = req.params;
  const employee = await Employee.findOne({ _id: employeeId, organizationId: req.organizationId })
    .populate('departmentId', 'name')
    .populate('designationId', 'title');
  if (!employee) throw new ApiError(404, 'Employee not found');

  const org = await Organization.findById(req.organizationId);
  const title = type === 'appointment' ? 'APPOINTMENT LETTER' : 'OFFER LETTER';
  const bodyParagraphs = [
    `Dear ${employee.fullName},`,
    `We are pleased to issue this ${title.toLowerCase()} for your role as ${employee.designationId?.title || 'Team Member'} in the ${employee.departmentId?.name || 'Organization'} department at ${org?.name || 'our company'}.`,
    `Your date of joining is ${employee.joiningDate ? employee.joiningDate.toDateString() : 'as agreed'}, and your employment type is ${employee.employmentType.replace(/_/g, ' ')}.`,
    `Please acknowledge this letter and complete all onboarding formalities through the NexusHR portal.`,
  ];

  const buffer = await generateHrLetterPdf({ title, organization: org, employee, bodyParagraphs });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${type}-letter-${employee.employeeCode}.pdf"`);
  return res.send(buffer);
});
