const { z } = require('zod');

const getSalesSchema = z.object({
  startDate: z.union([
    z.date(),
    z.string().datetime(),
    z.string().refine((val) => !isNaN(Date.parse(val)), {
      message: 'Start date must be a valid date string'
    })
  ]).transform((val) => {
    if (typeof val === 'string') {
      return new Date(val);
    }
    return val;
  }).optional(),
  endDate: z.union([
    z.date(),
    z.string().datetime(),
    z.string().refine((val) => !isNaN(Date.parse(val)), {
      message: 'End date must be a valid date string'
    })
  ]).transform((val) => {
    if (typeof val === 'string') {
      return new Date(val);
    }
    return val;
  }).optional(),
  productId: z.union([
    z.number().int().positive('Product ID must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Product ID must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val).optional(),
  customerId: z.union([
    z.number().int().positive('Customer ID must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Customer ID must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val).optional(),
  vanId: z.union([
    z.number().int().positive('Van ID must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Van ID must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val).optional()
});

const validateSales = (schema) => {
  return (req, res, next) => {
    try {
      // Merge query params and body
      const dataToValidate = { ...req.query, ...req.body };
      
      // Convert string numbers to proper types
      if (dataToValidate.productId) {
        dataToValidate.productId = parseInt(dataToValidate.productId);
      }
      if (dataToValidate.customerId) {
        dataToValidate.customerId = parseInt(dataToValidate.customerId);
      }
      if (dataToValidate.vanId) {
        dataToValidate.vanId = parseInt(dataToValidate.vanId);
      }
      
      const validated = schema.parse(dataToValidate);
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
  getSalesSchema,
  validateSales
};

