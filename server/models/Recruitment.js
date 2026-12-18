import mongoose from 'mongoose';

const { Schema } = mongoose;

const jobPostingSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    requisitionCode: { type: String, required: true, uppercase: true, trim: true },
    title: { type: String, required: true, trim: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', default: null },
    hiringManagerId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
    employmentType: {
      type: String,
      enum: ['full_time', 'part_time', 'contract', 'intern', 'consultant'],
      default: 'full_time',
    },
    description: { type: String, required: true },
    requiredSkills: { type: [String], default: [] },
    minExperienceYears: { type: Number, default: 0 },
    maxExperienceYears: { type: Number, default: 10 },
    salaryRange: {
      min: { type: Number, default: 0 },
      max: { type: Number, default: 0 },
      currency: { type: String, default: 'INR' },
    },
    openings: { type: Number, min: 1, default: 1 },
    stages: {
      type: [String],
      default: ['Applied', 'Screening', 'Shortlisted', 'Interview', 'Selected', 'Offer Released', 'Hired'],
    },
    status: {
      type: String,
      enum: ['draft', 'open', 'on_hold', 'closed', 'filled'],
      default: 'open',
      index: true,
    },
    targetHireDate: { type: Date, default: null },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);
jobPostingSchema.index({ organizationId: 1, requisitionCode: 1 }, { unique: true });

const candidateSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    jobPostingId: { type: Schema.Types.ObjectId, ref: 'JobPosting', required: true, index: true },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    source: { type: String, default: 'direct' },
    experienceYears: { type: Number, default: 0 },
    currentCompany: String,
    currentCtc: Number,
    expectedCtc: Number,
    noticePeriodDays: { type: Number, default: 30 },
    skills: { type: [String], default: [] },
    resumeFile: {
      fileName: String,
      originalName: String,
      mimeType: String,
      sizeBytes: Number,
      storagePath: String,
    },
    stage: { type: String, default: 'Applied', index: true },
    status: {
      type: String,
      enum: ['active', 'rejected', 'withdrawn', 'hired'],
      default: 'active',
    },
    rejectionReason: { type: String, default: '' },
    offerDetails: {
      offeredCtc: Number,
      joiningDate: Date,
      offerStatus: { type: String, enum: ['none', 'draft', 'released', 'accepted', 'declined'], default: 'none' },
      releasedAt: Date,
      respondedAt: Date,
    },
    convertedEmployeeId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
    notes: String,
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);
candidateSchema.index({ organizationId: 1, jobPostingId: 1, stage: 1 });

const interviewSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    candidateId: { type: Schema.Types.ObjectId, ref: 'Candidate', required: true, index: true },
    jobPostingId: { type: Schema.Types.ObjectId, ref: 'JobPosting', required: true },
    roundName: { type: String, required: true },
    scheduledAt: { type: Date, required: true },
    durationMinutes: { type: Number, default: 45 },
    mode: { type: String, enum: ['video', 'in_person', 'phone'], default: 'video' },
    meetingLinkOrLocation: { type: String, default: '' },
    panelEmployeeIds: [{ type: Schema.Types.ObjectId, ref: 'Employee' }],
    status: { type: String, enum: ['scheduled', 'completed', 'cancelled', 'no_show'], default: 'scheduled' },
    feedback: {
      rating: { type: Number, min: 1, max: 5 },
      recommendation: { type: String, enum: ['strong_hire', 'hire', 'hold', 'no_hire', ''] , default: '' },
      comments: String,
      submittedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      submittedAt: Date,
    },
  },
  { timestamps: true }
);

const onboardingTaskSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    title: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ['document_collection', 'identity_verification', 'it_setup', 'policy_ack', 'orientation', 'asset_allocation', 'other'],
      default: 'other',
    },
    description: { type: String, default: '' },
    assignedToUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    dueDate: { type: Date, default: null },
    status: { type: String, enum: ['pending', 'in_progress', 'completed', 'blocked'], default: 'pending' },
    completedAt: { type: Date, default: null },
    completedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    requiresDocument: { type: Boolean, default: false },
    documentId: { type: Schema.Types.ObjectId, ref: 'EmployeeDocument', default: null },
  },
  { timestamps: true }
);

export const JobPosting = mongoose.model('JobPosting', jobPostingSchema);
export const Candidate = mongoose.model('Candidate', candidateSchema);
export const Interview = mongoose.model('Interview', interviewSchema);
export const OnboardingTask = mongoose.model('OnboardingTask', onboardingTaskSchema);
