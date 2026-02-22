const { z } = require('zod');

const createChallanSchema = z.object({
  date: z.union([
    z.date(),
    z.string().datetime(),
    z.string().refine((val) => !isNaN(Date.parse(val)), {
      message: 'Date must be a valid date string'
    })
  ]).transform((val) => {
    if (typeof val === 'string') {
      return new Date(val);
    }
    return val;
  }),
  vanId: z.union([
    z.number().int().positive('Van ID must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Van ID must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val),
  orderIds: z.array(z.union([
    z.number().int().positive(),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0)
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val)).optional()
});

const validateChallan = (schema) => {
  return (req, res, next) => {
    try {
      const validated = schema.parse(req.body);
      req.body = validated;
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          success: false,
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
  createChallanSchema,
  validateChallan
};

