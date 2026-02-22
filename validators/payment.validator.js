const { z } = require('zod');

const createPaymentSchema = z.object({
  orderId: z.union([
    z.number().int().positive('Order ID must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Order ID must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val),
  cashAmount: z.union([
    z.number().nonnegative('Cash amount must be a non-negative number'),
    z.string().refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) >= 0, {
      message: 'Cash amount must be a non-negative number'
    })
  ]).transform((val) => typeof val === 'string' ? parseFloat(val) : val).default(0),
  upiAmount: z.union([
    z.number().nonnegative('UPI amount must be a non-negative number'),
    z.string().refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) >= 0, {
      message: 'UPI amount must be a non-negative number'
    })
  ]).transform((val) => typeof val === 'string' ? parseFloat(val) : val).default(0),
  datePaid: z.union([
    z.date(),
    z.string().datetime(),
    z.string().refine((val) => !isNaN(Date.parse(val)), {
      message: 'Date paid must be a valid date string'
    })
  ]).transform((val) => {
    if (typeof val === 'string') {
      return new Date(val);
    }
    return val;
  }).optional().default(new Date())
});

const updatePaymentSchema = z.object({
  cashAmount: z.union([
    z.number().nonnegative('Cash amount must be a non-negative number'),
    z.string().refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) >= 0, {
      message: 'Cash amount must be a non-negative number'
    })
  ]).transform((val) => typeof val === 'string' ? parseFloat(val) : val).optional(),
  upiAmount: z.union([
    z.number().nonnegative('UPI amount must be a non-negative number'),
    z.string().refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) >= 0, {
      message: 'UPI amount must be a non-negative number'
    })
  ]).transform((val) => typeof val === 'string' ? parseFloat(val) : val).optional(),
  datePaid: z.union([
    z.date(),
    z.string().datetime(),
    z.string().refine((val) => !isNaN(Date.parse(val)), {
      message: 'Date paid must be a valid date string'
    })
  ]).transform((val) => {
    if (typeof val === 'string') {
      return new Date(val);
    }
    return val;
  }).optional()
});

const validatePayment = (schema) => {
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
  createPaymentSchema,
  updatePaymentSchema,
  validatePayment
};

