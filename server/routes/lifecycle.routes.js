import express from 'express';
import { authenticate, authorize, requireOrganization } from '../middleware/auth.middleware.js';
import { upload } from '../middleware/upload.middleware.js';
import * as recruitmentCtrl from '../controllers/recruitment.controller.js';
import * as onboardingCtrl from '../controllers/onboarding.controller.js';
import * as expenseCtrl from '../controllers/expense.controller.js';
import * as loanCtrl from '../controllers/loan.controller.js';
import * as performanceCtrl from '../controllers/performance.controller.js';
import * as documentCtrl from '../controllers/document.controller.js';
import * as assetCtrl from '../controllers/asset.controller.js';
import * as trainingCtrl from '../controllers/training.controller.js';
import * as exitCtrl from '../controllers/exit.controller.js';

// Recruitment
export const recruitmentRouter = express.Router();
recruitmentRouter.use(authenticate, requireOrganization);
recruitmentRouter.get('/analytics', authorize('recruitment.read', 'recruitment.manage'), recruitmentCtrl.getRecruitmentAnalytics);
recruitmentRouter.get('/jobs', authorize('recruitment.read', 'recruitment.manage'), recruitmentCtrl.listJobs);
recruitmentRouter.post('/jobs', authorize('recruitment.manage'), recruitmentCtrl.createJob);
recruitmentRouter.put('/jobs/:id', authorize('recruitment.manage'), recruitmentCtrl.updateJob);
recruitmentRouter.get('/candidates', authorize('recruitment.read', 'recruitment.manage'), recruitmentCtrl.listCandidates);
recruitmentRouter.post('/candidates', authorize('recruitment.manage'), upload.single('resume'), recruitmentCtrl.createCandidate);
recruitmentRouter.get('/candidates/:id', authorize('recruitment.read', 'recruitment.manage'), recruitmentCtrl.getCandidate);
recruitmentRouter.patch('/candidates/:id', authorize('recruitment.manage'), recruitmentCtrl.updateCandidateStage);
recruitmentRouter.post('/candidates/:id/hire', authorize('recruitment.manage'), recruitmentCtrl.hireCandidate);
recruitmentRouter.post('/interviews', authorize('recruitment.manage'), recruitmentCtrl.scheduleInterview);
recruitmentRouter.post('/interviews/:interviewId/feedback', authorize('recruitment.read', 'recruitment.manage'), recruitmentCtrl.submitInterviewFeedback);

// Onboarding
export const onboardingRouter = express.Router();
onboardingRouter.use(authenticate, requireOrganization);
onboardingRouter.get('/summary', authorize('onboarding.read', 'onboarding.manage'), onboardingCtrl.getOnboardingSummary);
onboardingRouter.get('/tasks', onboardingCtrl.listOnboardingTasks);
onboardingRouter.post('/tasks', authorize('onboarding.manage'), onboardingCtrl.createOnboardingTask);
onboardingRouter.patch('/tasks/:id', authorize('onboarding.manage'), onboardingCtrl.updateOnboardingTask);
onboardingRouter.get('/letters/:employeeId/:type(offer|appointment)', authorize('onboarding.read', 'onboarding.manage'), onboardingCtrl.downloadOnboardingLetter);

// Expenses
export const expenseRouter = express.Router();
expenseRouter.use(authenticate, requireOrganization);
expenseRouter.get('/', expenseCtrl.listExpenses);
expenseRouter.post('/', authorize('expenses.self'), upload.single('receipt'), expenseCtrl.createExpense);
expenseRouter.patch('/:id/:action(approve|reject)', authorize('expenses.approve'), expenseCtrl.reviewExpense);

// Loans
export const loanRouter = express.Router();
loanRouter.use(authenticate, requireOrganization);
loanRouter.get('/', loanCtrl.listLoans);
loanRouter.post('/', authorize('loans.self'), loanCtrl.createLoanRequest);
loanRouter.patch('/:id/:action(approve|reject)', authorize('loans.manage'), loanCtrl.reviewLoan);
loanRouter.post('/:id/repay', authorize('loans.manage'), loanCtrl.recordEarlyRepayment);

// Performance
export const performanceRouter = express.Router();
performanceRouter.use(authenticate, requireOrganization);
performanceRouter.get('/cycles', performanceCtrl.listCycles);
performanceRouter.post('/cycles', authorize('performance.manage'), performanceCtrl.createCycle);
performanceRouter.get('/reviews', performanceCtrl.listReviews);
performanceRouter.post('/reviews', authorize('performance.manage'), performanceCtrl.createReview);
performanceRouter.put('/reviews/:id', performanceCtrl.updateReview);

// Documents
export const documentRouter = express.Router();
documentRouter.use(authenticate, requireOrganization);
documentRouter.get('/', documentCtrl.listDocuments);
documentRouter.post('/', upload.single('file'), documentCtrl.uploadDocument);
documentRouter.patch('/:id/verify', authorize('documents.manage', 'onboarding.manage'), documentCtrl.verifyDocument);
documentRouter.get('/:id/download', documentCtrl.downloadDocument);
documentRouter.delete('/:id', authorize('documents.manage'), documentCtrl.archiveDocument);

// Assets
export const assetRouter = express.Router();
assetRouter.use(authenticate, requireOrganization);
assetRouter.get('/', assetCtrl.listAssets);
assetRouter.post('/', authorize('assets.manage'), assetCtrl.createAsset);
assetRouter.post('/:id/assign', authorize('assets.manage'), assetCtrl.assignAsset);
assetRouter.post('/:id/return', authorize('assets.manage'), assetCtrl.returnAsset);
assetRouter.post('/:id/maintenance', authorize('assets.manage'), assetCtrl.addMaintenanceLog);

// Training
export const trainingRouter = express.Router();
trainingRouter.use(authenticate, requireOrganization);
trainingRouter.get('/', trainingCtrl.listTrainings);
trainingRouter.post('/', authorize('training.manage'), trainingCtrl.createTraining);
trainingRouter.post('/:id/enroll', trainingCtrl.enrollInTraining);
trainingRouter.patch('/:id/enrollments/:employeeId', trainingCtrl.updateEnrollment);

// Exit Management
export const exitRouter = express.Router();
exitRouter.use(authenticate, requireOrganization);
exitRouter.get('/', exitCtrl.listExitRequests);
exitRouter.post('/', authorize('exit.self'), exitCtrl.submitExitRequest);
exitRouter.patch('/:id/approve', authorize('exit.manage'), exitCtrl.approveExitRequest);
exitRouter.patch('/:id/clearance', authorize('exit.manage'), exitCtrl.updateClearance);
exitRouter.post('/:id/settle', authorize('exit.manage'), exitCtrl.calculateAndSettleExit);
exitRouter.get('/:id/letters/:type(experience|relieving)', exitCtrl.downloadExitLetter);
