const express = require('express');
const {
  getPendingOrders,
  generateChallan,
  getAllChallans,
  getChallanById
} = require('../controllers/challan.controller');
const {
  createChallanSchema,
  validateChallan
} = require('../validators/challan.validator');
const { authenticate } = require('../middleware/auth.middleware');

const router = express.Router();

// Apply authentication to all routes
router.use(authenticate);

// Routes
router.get('/pending-orders', getPendingOrders);
router.get('/', getAllChallans);
router.get('/:id', getChallanById);
router.post('/generate', validateChallan(createChallanSchema), generateChallan);

module.exports = router;

