const express = require('express');
const {
  createOrder,
  createSpecialOrder,
  getAllOrders,
  getOrderById,
  updateOrder,
  deleteOrder,
} = require('../controllers/order.controller');
const {
  createOrderSchema,
  createSpecialOrderSchema,
  updateOrderSchema,
  validateOrder
} = require('../validators/order.validator');
const { authenticate } = require('../middleware/auth.middleware');

const router = express.Router();

// Apply authentication to all routes
router.use(authenticate);

// Routes
router.get('/', getAllOrders);
router.get('/:id', getOrderById);
router.post('/', validateOrder(createOrderSchema), createOrder);
router.post('/special', validateOrder(createSpecialOrderSchema), createSpecialOrder);
router.put('/:id', validateOrder(updateOrderSchema), updateOrder);
router.delete('/:id', deleteOrder);

module.exports = router;

