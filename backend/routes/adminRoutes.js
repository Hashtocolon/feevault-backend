const express = require('express');
const router = express.Router();

const { authenticateAdmin, requireSuperAdmin } = require('../middleware/auth');

const authCtrl = require('../controllers/adminAuthController');
const schoolCtrl = require('../controllers/adminSchoolController');
const parentCtrl = require('../controllers/adminParentController');
const treasuryCtrl = require('../controllers/adminTreasuryController');
const opsCtrl = require('../controllers/adminOpsController');

// 1. ADMIN LOGIN & REGISTRATION (Email + Password, Direct JWT)
router.get('/auth/setup-status', authCtrl.getSetupStatus);
router.post('/auth/setup', authCtrl.registerAdminAccount);
router.post('/auth/register', authCtrl.registerAdminAccount);
router.post('/auth/login', authCtrl.adminLogin);
router.get('/auth/me', authenticateAdmin, authCtrl.getAdminProfile);

// 2. DASHBOARD OVERVIEW
router.get('/dashboard', authenticateAdmin, treasuryCtrl.getDashboardOverview);

// 3. ALL SCHOOLS MANAGEMENT
router.get('/schools', authenticateAdmin, schoolCtrl.listSchools);
router.post('/schools', authenticateAdmin, requireSuperAdmin('SCHOOL_CREATE_ATTEMPT'), schoolCtrl.createSchool);
router.put('/schools/:id', authenticateAdmin, schoolCtrl.updateSchool);
router.patch('/schools/:id/approve', authenticateAdmin, requireSuperAdmin('SCHOOL_APPROVE_ATTEMPT'), schoolCtrl.approveSchool);
router.patch('/schools/:id/toggle-status', authenticateAdmin, requireSuperAdmin('SCHOOL_DEACTIVATE_ATTEMPT'), schoolCtrl.toggleSchoolStatus);
router.post('/schools/:id/call-log', authenticateAdmin, schoolCtrl.addSchoolCallLog);
router.post('/schools/:id/docs', authenticateAdmin, schoolCtrl.addSchoolDocs);

// 4. ALL PARENTS MANAGEMENT
router.get('/parents', authenticateAdmin, parentCtrl.listParents);
router.post('/parents/:id/call-log', authenticateAdmin, parentCtrl.addParentCallLog);
router.patch('/parents/:id/toggle-block', authenticateAdmin, requireSuperAdmin('PARENT_BLOCK_ATTEMPT'), parentCtrl.toggleBlockParent);

// 5. SCHOOL VERIFICATION QUEUE
router.get('/verification-queue', authenticateAdmin, schoolCtrl.listVerificationQueue);
router.patch('/verification-queue/:id', authenticateAdmin, schoolCtrl.updateVerificationItem);
router.post('/verification-queue/:id/enroll', authenticateAdmin, requireSuperAdmin('UNIQUE_CODE_CREATE_ATTEMPT'), schoolCtrl.enrollVerifiedSchool);
router.patch('/verification-queue/:id/auto-fetch', authenticateAdmin, requireSuperAdmin('AUTOFETCH_TOGGLE_ATTEMPT'), schoolCtrl.toggleAutoFetch);

// 6. ESCROW & FEE PAYMENT CONTROL
router.get('/disbursals', authenticateAdmin, treasuryCtrl.listDisbursals);
router.post('/disbursals/:id/send-mail', authenticateAdmin, treasuryCtrl.sendDisbursalMail);
router.post('/disbursals/:id/confirm-school', authenticateAdmin, treasuryCtrl.confirmSchoolDisbursal);
router.post('/disbursals/:id/release', authenticateAdmin, requireSuperAdmin('ESCROW_RELEASE_ATTEMPT'), treasuryCtrl.releaseEscrowBatch);

// 7. WITHDRAWAL & DISCONTINUE CASES (NO WITHDRAWAL — TC ONLY)
router.get('/discontinue', authenticateAdmin, treasuryCtrl.listDiscontinueCases);
router.post('/discontinue/:id/upload-tc', authenticateAdmin, treasuryCtrl.uploadDiscontinueTc);
router.post('/discontinue/:id/verify', authenticateAdmin, treasuryCtrl.verifyDiscontinueTc);
router.post('/discontinue/:id/reject', authenticateAdmin, treasuryCtrl.rejectDiscontinueCase);
router.post('/discontinue/:id/approve', authenticateAdmin, requireSuperAdmin('DISCONTINUE_REFUND_ATTEMPT'), treasuryCtrl.approveDiscontinueRefund);

// 8. SUBSCRIPTION & FINANCE (SUPER ADMIN ONLY)
router.get('/subscriptions', authenticateAdmin, requireSuperAdmin('FINANCE_VIEW_ATTEMPT'), treasuryCtrl.getSubscriptionsOverview);
router.post('/subscriptions/generate-invoices', authenticateAdmin, requireSuperAdmin('INVOICE_GEN_ATTEMPT'), treasuryCtrl.generatePendingInvoices);
router.post('/subscriptions/retry/:id', authenticateAdmin, requireSuperAdmin('SUBSCRIPTION_RETRY_ATTEMPT'), treasuryCtrl.retryFailedSubscription);
router.post('/subscriptions/coins/adjust', authenticateAdmin, requireSuperAdmin('COIN_ADJUST_ATTEMPT'), treasuryCtrl.adjustCoins);

// 9. REPORTS, SUPPORT TICKETS, 7-9 PM NUDGE LOGS, AUDIT, TEAM & SETTINGS
router.get('/tickets', authenticateAdmin, opsCtrl.listSupportTickets);
router.patch('/tickets/:id', authenticateAdmin, opsCtrl.updateSupportTicket);
router.post('/tickets/:id/reply', authenticateAdmin, opsCtrl.replySupportTicket);
router.get('/notifications', authenticateAdmin, opsCtrl.listNotificationLogs);
router.get('/reports/:key', authenticateAdmin, requireSuperAdmin('FINANCIAL_REPORT_EXPORT_ATTEMPT'), opsCtrl.exportReportData);
router.get('/audit-logs', authenticateAdmin, opsCtrl.listAuditLogs);
router.get('/team', authenticateAdmin, opsCtrl.listTeam);
router.post('/team/invite', authenticateAdmin, requireSuperAdmin('STAFF_INVITE_ATTEMPT'), opsCtrl.inviteTeamMember);
router.patch('/team/:id/toggle', authenticateAdmin, requireSuperAdmin('STAFF_TOGGLE_ATTEMPT'), opsCtrl.toggleTeamMember);
router.get('/settings', authenticateAdmin, opsCtrl.getSystemSettings);
router.put('/settings', authenticateAdmin, requireSuperAdmin('SETTINGS_EDIT_ATTEMPT'), opsCtrl.updateSystemSettings);

module.exports = router;
