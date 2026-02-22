const express = require('express');
const {
  getAllCustomers,
  getCustomerById,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  updateCustomerPositions,
  normalizeCustomerPositions,
  getCustomerProductPrices,
  upsertCustomerProductPrice
} = require('../controllers/customer.controller');
const {
  createCustomerSchema,
  updateCustomerSchema,
  validateCustomer
} = require('../validators/customer.validator');
const { authenticate, authorize } = require('../middleware/auth.middleware');

const router = express.Router();

// Apply authentication to all routes
router.use(authenticate);

// Routes
router.get('/', getAllCustomers);
// Custom pricing (Owner only)
router.get('/:id/product-prices', authorize('OWNER'), getCustomerProductPrices);
router.post('/:id/product-prices', authorize('OWNER'), upsertCustomerProductPrice);
router.get('/:id', getCustomerById);
router.post('/', authorize('OWNER'), validateCustomer(createCustomerSchema), createCustomer);
router.put('/:id', authorize('OWNER'), validateCustomer(updateCustomerSchema), updateCustomer);
router.delete('/:id', authorize('OWNER'), deleteCustomer);
router.post('/positions/update', authorize('OWNER'), updateCustomerPositions);
router.post('/positions/normalize', authorize('OWNER'), normalizeCustomerPositions);

module.exports = router;
