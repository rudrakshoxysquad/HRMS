import mongoose from 'mongoose';

const { Schema } = mongoose;

const employeeSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    employeeCode: { type: String, required: true, uppercase: true, trim: true },
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    fullName: { type: String, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    profilePhotoUrl: { type: String, default: '' },
    dateOfBirth: { type: Date, default: null },
    gender: { type: String, enum: ['male', 'female', 'non_binary', 'prefer_not_to_say', ''], default: '' },
    bloodGroup: { type: String, trim: true, default: '' },
    maritalStatus: { type: String, trim: true, default: '' },
    address: {
      current: { line1: String, city: String, state: String, postalCode: String, country: String },
      permanent: { line1: String, city: String, state: String, postalCode: String, country: String },
    },
    emergencyContact: {
      name: String,
      relationship: String,
      phone: String,
    },
    // Employment
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null, index: true },
    designationId: { type: Schema.Types.ObjectId, ref: 'Designation', default: null },
    reportingManagerId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null, index: true },
    workLocation: { type: String, trim: true, default: 'Office' },
    employeeCategory: { type: String, trim: true, default: 'General' },
    employmentType: {
      type: String,
      enum: ['full_time', 'part_time', 'contract', 'intern', 'consultant'],
      default: 'full_time',
    },
    joiningDate: { type: Date, required: true, default: Date.now },
    probationMonths: { type: Number, default: 6 },
    confirmationDate: { type: Date, default: null },
    contractEndDate: { type: Date, default: null },
    exitDate: { type: Date, default: null },
    status: {
      type: String,
      enum: ['onboarding', 'active', 'probation', 'on_leave', 'notice_period', 'inactive', 'terminated', 'resigned'],
      default: 'active',
      index: true,
    },
    // Professional background
    skills: { type: [String], default: [] },
    certifications: [
      { name: String, issuer: String, issuedDate: Date, expiryDate: Date },
    ],
    education: [
      { degree: String, institution: String, fieldOfStudy: String, graduationYear: Number },
    ],
    previousEmployment: [
      { company: String, role: String, startDate: Date, endDate: Date },
    ],
    // Sensitive Financial & Statutory (field-level protected in API responses)
    financialDetails: {
      bankName: { type: String, default: '' },
      accountHolderName: { type: String, default: '' },
      accountNumber: { type: String, default: '' },
      ifscCode: { type: String, uppercase: true, default: '' },
      pan: { type: String, uppercase: true, default: '' },
      uan: { type: String, default: '' },
      esicNumber: { type: String, default: '' },
      taxRegime: { type: String, enum: ['new', 'old'], default: 'new' },
    },
    isArchived: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

employeeSchema.pre('save', function syncFullName(next) {
  this.fullName = `${this.firstName || ''} ${this.lastName || ''}`.trim();
  next();
});

employeeSchema.index({ organizationId: 1, employeeCode: 1 }, { unique: true });
employeeSchema.index({ organizationId: 1, email: 1 }, { unique: true });
employeeSchema.index({ organizationId: 1, status: 1, departmentId: 1 });

const employeeDocumentSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null, index: true },
    scope: { type: String, enum: ['employee', 'company'], default: 'employee' },
    category: {
      type: String,
      enum: [
        'identity',
        'educational',
        'employment',
        'offer_letter',
        'appointment_letter',
        'experience_letter',
        'relieving_letter',
        'salary_certificate',
        'payslip',
        'policy',
        'other',
      ],
      default: 'other',
    },
    title: { type: String, required: true, trim: true },
    fileName: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    storagePath: { type: String, required: true },
    verificationStatus: {
      type: String,
      enum: ['pending', 'verified', 'rejected'],
      default: 'pending',
    },
    verifiedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: '' },
    expiryDate: { type: Date, default: null },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);
employeeDocumentSchema.index({ organizationId: 1, employeeId: 1, category: 1 });

const employmentHistorySchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    eventType: {
      type: String,
      enum: ['hired', 'confirmed', 'promotion', 'transfer', 'salary_revision', 'role_change', 'status_change', 'exit'],
      required: true,
    },
    effectiveDate: { type: Date, default: Date.now },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    previousData: { type: Schema.Types.Mixed, default: null },
    newData: { type: Schema.Types.Mixed, default: null },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

export const Employee = mongoose.model('Employee', employeeSchema);
export const EmployeeDocument = mongoose.model('EmployeeDocument', employeeDocumentSchema);
export const EmploymentHistory = mongoose.model('EmploymentHistory', employmentHistorySchema);
