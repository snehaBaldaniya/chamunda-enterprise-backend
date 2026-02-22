// const { z } = require('zod');

// const deliveryDayEnum = z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);

// const createCustomerSchema = z.object({
//   name: z.string().min(1, 'Customer name is required').max(255, 'Customer name is too long'),
//   entityName: z.string().min(1, 'Entity name is required').max(255, 'Entity name is too long'),
//   phoneNumber: z.string().min(1, 'Phone number is required').max(20, 'Phone number is too long'),
//   address: z.string().max(500, 'Address is too long').optional().nullable(),
//   route: z.union([
//     z.number().int('Route must be an integer').positive('Route must be a positive integer'),
//     z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
//       message: 'Route must be a positive integer'
//     })
//   ]).transform((val) => typeof val === 'string' ? parseInt(val) : val),
//   area: z.string().min(1, 'Area is required').max(255, 'Area is too long'),
//   deliveryDays: z.array(deliveryDayEnum).min(1, 'At least one delivery day is required'),
//   outstandingDue: z.union([
//     z.number().nonnegative('Outstanding due must be a non-negative number'),
//     z.string().refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) >= 0, {
//       message: 'Outstanding due must be a non-negative number'
//     })
//   ]).transform((val) => typeof val === 'string' ? parseFloat(val) : val).default(0).optional()
// });

// const updateCustomerSchema = z.object({
//   name: z.string().min(1, 'Customer name is required').max(255, 'Customer name is too long').optional(),
//   entityName: z.string().min(1, 'Entity name is required').max(255, 'Entity name is too long').optional(),
//   phoneNumber: z.string().min(1, 'Phone number is required').max(20, 'Phone number is too long').optional(),
//   address: z.string().max(500, 'Address is too long').optional().nullable(),
//   route: z.union([
//     z.number().int('Route must be an integer').positive('Route must be a positive integer'),
//     z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
//       message: 'Route must be a positive integer'
//     })
//   ]).transform((val) => typeof val === 'string' ? parseInt(val) : val).optional(),
//   area: z.string().min(1, 'Area is required').max(255, 'Area is too long').optional(),
//   deliveryDays: z.array(deliveryDayEnum).min(1, 'At least one delivery day is required').optional(),
//   outstandingDue: z.union([
//     z.number().nonnegative('Outstanding due must be a non-negative number'),
//     z.string().refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) >= 0, {
//       message: 'Outstanding due must be a non-negative number'
//     })
//   ]).transform((val) => typeof val === 'string' ? parseFloat(val) : val).optional()
// });

// const validateCustomer = (schema) => {
//   return (req, res, next) => {
//     try {
//       const validated = schema.parse(req.body);
//       req.body = validated;
//       next();
//     } catch (error) {
//       if (error instanceof z.ZodError) {
//         return res.status(400).json({
//           message: 'Validation error',
//           errors: error.errors.map(err => ({
//             field: err.path.join('.'),
//             message: err.message
//           }))
//         });
//       }
//       next(error);
//     }
//   };
// };

// module.exports = {
//   createCustomerSchema,
//   updateCustomerSchema,
//   validateCustomer
// };

const { z } = require('zod');

const deliveryDayEnum = z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);

const createCustomerSchema = z.object({
  name: z.string().min(1, 'Customer name is required').max(255, 'Customer name is too long'),
  entityName: z.string().min(1, 'Entity name is required').max(255, 'Entity name is too long'),
  // Phone number: must be exactly 10 digits (no spaces, no +, no dashes)
  phoneNumber: z
    .string()
    .min(1, 'Phone number is required')
    .regex(/^[0-9]{10}$/, 'Phone number must be exactly 10 digits'),
  address: z.string().max(500, 'Address is too long').optional().nullable(),
  routeId: z.union([
    z.number().int('Route must be an integer').positive('Route must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Route must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val),
  area: z.string().min(1, 'Area is required').max(255, 'Area is too long'),
  // FIXED: Handle case where deliveryDays might be undefined or null
  deliveryDays: z
    .array(deliveryDayEnum)
    .min(1, 'At least one delivery day is required')
    .optional()
    .default([])
    .refine((days) => Array.isArray(days) && days.length > 0, {
      message: 'At least one delivery day is required',
    }),
  outstandingDue: z.union([
    z.number().nonnegative('Outstanding due must be a non-negative number'),
    z.string().refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) >= 0, {
      message: 'Outstanding due must be a non-negative number'
    })
  ]).transform((val) => typeof val === 'string' ? parseFloat(val) : val).default(0).optional()
});

const updateCustomerSchema = z.object({
  name: z.string().min(1, 'Customer name is required').max(255, 'Customer name is too long').optional(),
  entityName: z.string().min(1, 'Entity name is required').max(255, 'Entity name is too long').optional(),
  phoneNumber: z
    .string()
    .min(1, 'Phone number is required')
    .regex(/^[0-9]{10}$/, 'Phone number must be exactly 10 digits')
    .optional(),
  address: z.string().max(500, 'Address is too long').optional().nullable(),
  routeId: z.union([
    z.number().int('Route must be an integer').positive('Route must be a positive integer'),
    z.string().refine((val) => !isNaN(parseInt(val)) && parseInt(val) > 0, {
      message: 'Route must be a positive integer'
    })
  ]).transform((val) => typeof val === 'string' ? parseInt(val) : val).optional(),
  area: z.string().min(1, 'Area is required').max(255, 'Area is too long').optional(),
  // FIXED: Handle case where deliveryDays might be undefined or null
  deliveryDays: z
    .array(deliveryDayEnum)
    .min(1, 'At least one delivery day is required')
    .optional()
    .refine((days) => !days || (Array.isArray(days) && days.length > 0), {
      message: 'At least one delivery day is required',
    }),
  outstandingDue: z.union([
    z.number().nonnegative('Outstanding due must be a non-negative number'),
    z.string().refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) >= 0, {
      message: 'Outstanding due must be a non-negative number'
    })
  ]).transform((val) => typeof val === 'string' ? parseFloat(val) : val).optional(),
  pricingType: z.enum(['RETAIL', 'WHOLESALE', 'CUSTOM']).optional(),
  isActive: z.boolean().optional()
});

const validateCustomer = (schema) => {
  return (req, res, next) => {
    try {
      console.log('Validating customer data:', req.body);
      
      const validated = schema.parse(req.body);
      
      console.log('Validation passed. Validated data:', validated);
      
      req.body = validated;
      next();
    } catch (error) {
      console.error('Validation error:', error);
      
      if (error instanceof z.ZodError) {
        console.error('Zod validation errors:', error.errors);
        return res.status(400).json({
          message: 'Validation error',
          errors: error.errors.map(err => ({
            field: err.path.join('.'),
            message: err.message
          }))
        });
      }
      
      console.error('Unexpected validation error:', error);
      next(error);
    }
  };
};

module.exports = {
  createCustomerSchema,
  updateCustomerSchema,
  validateCustomer
};