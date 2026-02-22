const express = require('express');
const { getAllAuditLogs, getAuditLogById, revertChange } = require('../controllers/audit.controller');
const { authenticate, authorize } = require('../middleware/auth.middleware');

const router = express.Router();

// All audit routes require authentication and Owner role
router.use(authenticate);
router.use(authorize('OWNER'));

// Routes
router.get('/', getAllAuditLogs);
router.get('/:id', getAuditLogById);
router.post('/:id/revert', revertChange);

module.exports = router;

