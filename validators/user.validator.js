const { z } = require('zod');

const createUserSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100, 'Name is too long'),
  email: z.string().email('Please provide a valid email').min(1, 'Email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100, 'Password is too long'),
  role: z.enum(['OWNER', 'EMPLOYEE'], {
    errorMap: () => ({ message: 'Role must be OWNER or EMPLOYEE' })
  }).default('EMPLOYEE')
});

const updateUserSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100, 'Name is too long').optional(),
  email: z.string().email('Please provide a valid email').min(1, 'Email is required').optional(),
  role: z.enum(['OWNER', 'EMPLOYEE'], {
    errorMap: () => ({ message: 'Role must be OWNER or EMPLOYEE' })
  }).optional(),
  isActive: z.boolean().optional()
});

const updatePasswordSchema = z.object({
  password: z.string().min(6, 'Password must be at least 6 characters').max(100, 'Password is too long')
});

const validateCreateUser = (req, res, next) => {
  try {
    createUserSchema.parse(req.body);
    next();
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        message: 'Validation error',
        errors: error.errors.map(err => ({
          field: err.path.join('.'),
          message: err.message
        }))
      });
    }
    next(error);
  }
};

const validateUpdateUser = (req, res, next) => {
  try {
    updateUserSchema.parse(req.body);
    next();
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        message: 'Validation error',
        errors: error.errors.map(err => ({
          field: err.path.join('.'),
          message: err.message
        }))
      });
    }
    next(error);
  }
};

const validateUpdatePassword = (req, res, next) => {
  try {
    updatePasswordSchema.parse(req.body);
    next();
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        message: 'Validation error',
        errors: error.errors.map(err => ({
          field: err.path.join('.'),
          message: err.message
        }))
      });
    }
    next(error);
  }
};

module.exports = {
  validateCreateUser,
  validateUpdateUser,
  validateUpdatePassword
};

