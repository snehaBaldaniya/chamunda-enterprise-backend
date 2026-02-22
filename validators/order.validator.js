const { z } = require('zod');

const createOrderSchema = z.object({
  customerId: z.union([
    z.number().int().positive('Customer ID must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Customer ID must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val),
  productId: z.union([
    z.number().int().positive('Product ID must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Product ID must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val),
  quantityUnits: z.union([
    z.number().int().positive('Quantity units must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Quantity units must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val),
  orderType: z.enum(['daily', 'special']).default('daily').optional(),
  challanId: z.union([
    z.number().int().positive('Challan ID must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Challan ID must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val).optional().nullable()
});

const createSpecialOrderSchema = z.object({
  customerId: z.union([
    z.number().int().positive('Customer ID must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Customer ID must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val),
  productId: z.union([
    z.number().int().positive('Product ID must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Product ID must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val),
  quantityUnits: z.union([
    z.number().int().positive('Quantity units must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Quantity units must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val),
  challanId: z.union([
    z.number().int().positive('Challan ID must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Challan ID must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val).optional().nullable()
});

const updateOrderSchema = z.object({
  productId: z.union([
    z.number().int().positive('Product ID must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Product ID must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val).optional(),
  quantityUnits: z.union([
    z.number().int().positive('Quantity units must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Quantity units must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val).optional(),
  orderType: z.enum(['daily', 'special']).optional()
});

const validateOrder = (schema) => {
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
  createOrderSchema,
  createSpecialOrderSchema,
  updateOrderSchema,
  validateOrder
};

