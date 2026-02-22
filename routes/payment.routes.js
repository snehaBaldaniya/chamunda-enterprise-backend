const express = require('express');
const {
  createPayment,
  getAllPayments,
  getPaymentById,
  updatePayment
} = require('../controllers/payment.controller');
const {
  createPaymentSchema,
  updatePaymentSchema,
  validatePayment
} = require('../validators/payment.validator');
const { authenticate } = require('../middleware/auth.middleware');

const router = express.Router();

// Apply authentication to all routes
router.use(authenticate);

// Routes
router.get('/', getAllPayments);
router.get('/:id', getPaymentById);
router.post('/', validatePayment(createPaymentSchema), createPayment);
router.put('/:id', validatePayment(updatePaymentSchema), updatePayment);

module.exports = router;

