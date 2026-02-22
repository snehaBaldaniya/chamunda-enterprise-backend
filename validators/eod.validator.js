const { z } = require('zod');

const getEODSummarySchema = z.object({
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
  }).optional()
});

const validateEOD = (schema) => {
  return (req, res, next) => {
    try {
      // For GET requests, use query params; for POST, use body
      const dataToValidate = req.method === 'GET' ? req.query : req.body;
      
      // If date is provided in query params, add it to body for validation
      if (req.query.date && !req.body.date) {
        req.body.date = req.query.date;
      }
      
      const validated = schema.parse(req.body.date ? req.body : {});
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
  getEODSummarySchema,
  validateEOD
};

