const express = require('express');
const {
  getWeeklySales,
  getMonthlySales
} = require('../controllers/sales.controller');
const {
  getSalesSchema,
  validateSales
} = require('../validators/sales.validator');
const { authenticate } = require('../middleware/auth.middleware');

const router = express.Router();

// Apply authentication to all routes
router.use(authenticate);

// Routes
router.post('/weekly', validateSales(getSalesSchema), getWeeklySales);
router.post('/monthly', validateSales(getSalesSchema), getMonthlySales);

module.exports = router;

