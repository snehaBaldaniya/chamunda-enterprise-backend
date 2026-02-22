const express = require('express');
const { getCompanyProfile, upsertCompanyProfile } = require('../controllers/companyProfile.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { requireOwner } = require('../middleware/auth.middleware');

const router = express.Router();

router.use(authenticate);

router.get('/', getCompanyProfile);
router.put('/', requireOwner, upsertCompanyProfile);

module.exports = router;
