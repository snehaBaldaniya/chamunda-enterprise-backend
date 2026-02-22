const express = require('express');
const {
  getAllVans,
  getVanById,
  createVan,
  updateVan,
  deleteVan
} = require('../controllers/van.controller');
const {
  createVanSchema,
  updateVanSchema,
  validateVan
} = require('../validators/van.validator');
const { authenticate } = require('../middleware/auth.middleware');

const router = express.Router();

// Apply authentication to all routes
router.use(authenticate);

// Routes
router.get('/', getAllVans);
router.get('/:id', getVanById);
router.post('/', validateVan(createVanSchema), createVan);
router.put('/:id', validateVan(updateVanSchema), updateVan);
router.delete('/:id', deleteVan);

module.exports = router;

