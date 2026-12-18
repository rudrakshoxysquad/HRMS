import mongoose from 'mongoose';

const { Schema } = mongoose;

const performanceCycleSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    ratingScaleMax: { type: Number, default: 5 },
    status: { type: String, enum: ['draft', 'active', 'completed', 'archived'], default: 'active' },
  },
  { timestamps: true }
);

const performanceReviewSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    cycleId: { type: Schema.Types.ObjectId, ref: 'PerformanceCycle', required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    reviewerId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
    goals: [
      {
        title: String,
        type: { type: String, enum: ['KPI', 'OKR', 'Development'], default: 'KPI' },
        weightPercent: { type: Number, default: 25 },
        target: String,
        achieved: String,
        selfRating: Number,
        managerRating: Number,
      },
    ],
    selfAssessment: {
      summary: String,
      rating: Number,
      submittedAt: Date,
    },
    managerAssessment: {
      summary: String,
      rating: Number,
      promotionRecommended: { type: Boolean, default: false },
      improvementPlanRequired: { type: Boolean, default: false },
      submittedAt: Date,
    },
    peerFeedback: [
      {
        fromEmployeeId: { type: Schema.Types.ObjectId, ref: 'Employee' },
        rating: Number,
        comments: String,
        submittedAt: { type: Date, default: Date.now },
      },
    ],
    finalRating: { type: Number, default: null },
    status: {
      type: String,
      enum: ['goal_setting', 'self_review', 'manager_review', 'completed'],
      default: 'goal_setting',
    },
  },
  { timestamps: true }
);
performanceReviewSchema.index({ organizationId: 1, cycleId: 1, employeeId: 1 }, { unique: true });

const trainingProgramSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    title: { type: String, required: true, trim: true },
    category: { type: String, default: 'Technical', trim: true },
    trainerName: { type: String, default: '' },
    description: { type: String, default: '' },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    mode: { type: String, enum: ['online', 'classroom', 'hybrid'], default: 'online' },
    maxParticipants: { type: Number, default: 50 },
    status: { type: String, enum: ['upcoming', 'ongoing', 'completed', 'cancelled'], default: 'upcoming' },
    enrollments: [
      {
        employeeId: { type: Schema.Types.ObjectId, ref: 'Employee' },
        enrolledAt: { type: Date, default: Date.now },
        attendanceStatus: { type: String, enum: ['enrolled', 'attended', 'absent'], default: 'enrolled' },
        assessmentScore: { type: Number, default: null },
        completed: { type: Boolean, default: false },
        certificateIssued: { type: Boolean, default: false },
        feedbackRating: { type: Number, default: null },
        feedbackComment: { type: String, default: '' },
      },
    ],
  },
  { timestamps: true }
);

const assetSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    assetCode: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ['laptop', 'desktop', 'mobile', 'accessory', 'monitor', 'other'],
      default: 'laptop',
    },
    serialNumber: { type: String, trim: true, default: '' },
    purchaseDate: { type: Date, default: null },
    purchaseValuePaise: { type: Number, default: 0 },
    condition: { type: String, enum: ['new', 'good', 'fair', 'damaged', 'retired'], default: 'good' },
    status: { type: String, enum: ['available', 'assigned', 'maintenance', 'disposed'], default: 'available', index: true },
    assignedToEmployeeId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null, index: true },
    assignedAt: { type: Date, default: null },
    assignmentHistory: [
      {
        employeeId: { type: Schema.Types.ObjectId, ref: 'Employee' },
        action: { type: String, enum: ['assigned', 'returned', 'transferred', 'maintenance', 'disposed'] },
        date: { type: Date, default: Date.now },
        notes: String,
      },
    ],
    maintenanceHistory: [
      {
        date: { type: Date, default: Date.now },
        issue: String,
        costPaise: { type: Number, default: 0 },
        resolved: { type: Boolean, default: false },
      },
    ],
  },
  { timestamps: true }
);
assetSchema.index({ organizationId: 1, assetCode: 1 }, { unique: true });

const exitRequestSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    resignationDate: { type: Date, required: true, default: Date.now },
    requestedLastWorkingDay: { type: Date, required: true },
    approvedLastWorkingDay: { type: Date, default: null },
    noticePeriodDays: { type: Number, default: 30 },
    noticePeriodWaived: { type: Boolean, default: false },
    exitReason: { type: String, required: true },
    status: {
      type: String,
      enum: ['submitted', 'approved', 'clearance_in_progress', 'settled', 'completed', 'withdrawn', 'rejected'],
      default: 'submitted',
      index: true,
    },
    clearances: {
      department: { cleared: { type: Boolean, default: false }, clearedBy: { type: Schema.Types.ObjectId, ref: 'User' }, clearedAt: Date, notes: String },
      it: { cleared: { type: Boolean, default: false }, clearedBy: { type: Schema.Types.ObjectId, ref: 'User' }, clearedAt: Date, notes: String },
      finance: { cleared: { type: Boolean, default: false }, clearedBy: { type: Schema.Types.ObjectId, ref: 'User' }, clearedAt: Date, notes: String },
      assetsReturned: { type: Boolean, default: false },
    },
    exitInterview: {
      conductedAt: Date,
      feedback: String,
      wouldRecommend: Boolean,
    },
    finalSettlement: {
      pendingSalaryPaise: { type: Number, default: 0 },
      leaveEncashmentPaise: { type: Number, default: 0 },
      reimbursementsPaise: { type: Number, default: 0 },
      recoveriesPaise: { type: Number, default: 0 },
      netSettlementPaise: { type: Number, default: 0 },
      settledAt: Date,
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

export const PerformanceCycle = mongoose.model('PerformanceCycle', performanceCycleSchema);
export const PerformanceReview = mongoose.model('PerformanceReview', performanceReviewSchema);
export const TrainingProgram = mongoose.model('TrainingProgram', trainingProgramSchema);
export const Asset = mongoose.model('Asset', assetSchema);
export const ExitRequest = mongoose.model('ExitRequest', exitRequestSchema);
