const { z } = require('zod');

const createVanSchema = z.object({
  driverName: z.string().min(1, 'Driver name is required').max(255, 'Driver name is too long'),
  vanNumber: z.string().min(1, 'Van number is required').max(50, 'Van number is too long'),
  capacityUnits: z.union([
    z.number().int().positive('Capacity units must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Capacity units must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val)
});

const updateVanSchema = z.object({
  driverName: z.string().min(1, 'Driver name is required').max(255, 'Driver name is too long').optional(),
  vanNumber: z.string().min(1, 'Van number is required').max(50, 'Van number is too long').optional(),
  capacityUnits: z.union([
    z.number().int().positive('Capacity units must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Capacity units must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val).optional()
});

const validateVan = (schema) => {
  return (req, res, next) => {
    try {
      const validated = schema.parse(req.body);
      req.body = validated;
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
};

module.exports = {
  createVanSchema,
  updateVanSchema,
  validateVan
};

