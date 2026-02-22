const express = require('express');
const {
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  updateUserPassword,
  toggleUserStatus,
  deleteUser
} = require('../controllers/user.controller');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const {
  validateCreateUser,
  validateUpdateUser,
  validateUpdatePassword
} = require('../validators/user.validator');

const router = express.Router();

// All user routes require authentication
router.use(authenticate);

// All user management routes require Owner role
router.get('/', authorize('OWNER'), getAllUsers);
router.get('/:id', authorize('OWNER'), getUserById);
router.post('/', authorize('OWNER'), validateCreateUser, createUser);
router.put('/:id', authorize('OWNER'), validateUpdateUser, updateUser);
router.put('/:id/password', authorize('OWNER'), validateUpdatePassword, updateUserPassword);
router.patch('/:id/toggle-status', authorize('OWNER'), toggleUserStatus);
router.delete('/:id', authorize('OWNER'), deleteUser);

module.exports = router;

