const express = require('express');
const {
  getTotalExpectedCash,
  getProductWiseSales,
  getCustomerWiseOutstanding,
  getAllEODSummaries
} = require('../controllers/eod.controller');
const {
  getEODSummarySchema,
  validateEOD
} = require('../validators/eod.validator');
const { authenticate } = require('../middleware/auth.middleware');

const router = express.Router();

// Apply authentication to all routes
router.use(authenticate);

// Routes - Changed GET to POST for routes that need request body
router.post('/expected-cash', validateEOD(getEODSummarySchema), getTotalExpectedCash);
router.post('/product-sales', validateEOD(getEODSummarySchema), getProductWiseSales);
router.get('/customer-outstanding', getCustomerWiseOutstanding);
router.post('/all', validateEOD(getEODSummarySchema), getAllEODSummaries);

module.exports = router;

