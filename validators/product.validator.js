const { z } = require('zod');

const priceField = z.union([
  z.number().positive('Price must be a positive number'),
  z.string().refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) > 0, {
    message: 'Price must be a positive number'
  })
]).transform((val) => typeof val === 'string' ? parseFloat(val) : val);

const createProductSchema = z.object({
  name: z.string().min(1, 'Product name is required').max(255, 'Product name is too long'),
  qtyUnit: z.union([
    z.number().int().positive('Quantity unit must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Quantity unit must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val),
  // legacy field still required for backward compatibility
  pricePerUnit: priceField,
  retailPrice: priceField.optional(),
  wholesalePrice: priceField.optional()

});

const updateProductSchema = z.object({
  name: z.string().min(1, 'Product name is required').max(255, 'Product name is too long').optional(),
  qtyUnit: z.union([
    z.number().int().positive('Quantity unit must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Quantity unit must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val).optional(),
  pricePerUnit: priceField.optional(),
  retailPrice: priceField.optional(),
  wholesalePrice: priceField.optional()
});

const validateProduct = (schema) => {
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
  createProductSchema,
  updateProductSchema,
  validateProduct
};

