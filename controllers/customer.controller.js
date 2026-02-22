const prisma = require('../utils/prisma');
const { logAudit } = require('../utils/auditLogger');

// Get all customers with pagination and search
const getAllCustomers = async (req, res) => {
  try {
    // Extract query parameters
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 30;
    const search = req.query.search || '';
    const routeId = req.query.routeId ? parseInt(req.query.routeId) : null;
    const deliveryDay = req.query.deliveryDay || null;
    // isActive: 'true' | 'false' | undefined. undefined = only active (default)
    const isActiveParam = req.query.isActive;
    const isActive = isActiveParam === 'false' ? false : isActiveParam === 'true' ? true : undefined;

    // Calculate skip for pagination
    const skip = (page - 1) * limit;

    // Build where clause for filtering
    const where = {};

    // Filter by active status: default to only active customers for main list
    where.isActive = isActive !== undefined ? isActive : true;

    // Search filter (name, entityName, or phoneNumber)
    // MySQL's default collation is case-insensitive, so contains should work without mode
    if (search && search.trim()) {
      const searchTerm = search.trim();
      where.OR = [
        { name: { contains: searchTerm } },
        { entityName: { contains: searchTerm } },
        { phoneNumber: { contains: searchTerm } }
      ];
    }

    // Route filter
    if (routeId) {
      where.routeId = routeId;
    }

    // Delivery day filter
    if (deliveryDay) {
      where.deliveryDays = {
        some: {
          deliveryDay: deliveryDay
        }
      };
    }

    // Get total count for pagination
    const totalCount = await prisma.customer.count({ where });

    // Get paginated customers
    const customers = await prisma.customer.findMany({
      where,
      include: {
        deliveryDays: true,
        route: {
          select: {
            id: true,
            name: true
          }
        }
      },
      orderBy: [
        { displayPosition: 'asc' },
        { id: 'asc' } // Secondary sort by ID for consistent ordering
      ],
      skip,
      take: limit
    });

    // Ensure route.name is always a string
    const formattedCustomers = customers.map(customer => ({
      ...customer,
      route: customer.route ? {
        id: customer.route.id,
        name: String(customer.route.name || '')
      } : null
    }));

    // Calculate pagination metadata
    const totalPages = Math.ceil(totalCount / limit);
    const hasNextPage = page < totalPages;
    const hasPrevPage = page > 1;

    res.json({
      success: true,
      data: formattedCustomers,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages,
        hasNextPage,
        hasPrevPage
      }
    });
  } catch (error) {
    console.error('Get all customers error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch customers',
      error: error.message
    });
  }
};

// Get customer by ID
const getCustomerById = async (req, res) => {
  try {
    const { id } = req.params;
    const customerId = parseInt(id);

    if (isNaN(customerId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid customer ID'
      });
    }

    const customer = await prisma.customer.findUnique({
      where: { id: customerId },
      include: {
        deliveryDays: true,
        route: {
          select: {
            id: true,
            name: true
          }
        },
        orders: {
          take: 10,
          orderBy: { createdAt: 'desc' }
        }
      }
    });

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found'
      });
    }

    // Ensure route.name is always a string
    const formattedCustomer = {
      ...customer,
      route: customer.route ? {
        id: customer.route.id,
        name: String(customer.route.name || '')
      } : null
    };

    res.json({
      success: true,
      data: formattedCustomer
    });
  } catch (error) {
    console.error('Get customer by ID error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch customer',
      error: error.message
    });
  }
};

// Generate unique customer ID
const generateCustomerUniqueId = async () => {
  const lastCustomer = await prisma.customer.findFirst({
    orderBy: { id: 'desc' }
  });
  
  const nextId = lastCustomer ? lastCustomer.id + 1 : 1;
  return `CUST-${String(nextId).padStart(6, '0')}`;
};

// Helper function to calculate display position
const calculateDisplayPosition = async (insertAfterCustomerId = null) => {
  if (insertAfterCustomerId) {
    // Insert after a specific customer
    const afterCustomer = await prisma.customer.findUnique({
      where: { id: parseInt(insertAfterCustomerId) },
      select: { displayPosition: true }
    });
    
    if (afterCustomer) {
      // Find the next customer's position
      const nextCustomer = await prisma.customer.findFirst({
        where: {
          displayPosition: {
            gt: afterCustomer.displayPosition
          }
        },
        orderBy: {
          displayPosition: 'asc'
        },
        select: { displayPosition: true }
      });
      
      if (nextCustomer) {
        // Insert between two customers - use midpoint
        return Math.floor((afterCustomer.displayPosition + nextCustomer.displayPosition) / 2);
      } else {
        // Insert at the end - add 1000 to the last position
        return afterCustomer.displayPosition + 1000;
      }
    }
  }
  
  // Default: add to the end
  const lastCustomer = await prisma.customer.findFirst({
    orderBy: { displayPosition: 'desc' },
    select: { displayPosition: true }
  });
  
  return lastCustomer ? lastCustomer.displayPosition + 1000 : 1000;
};

// Create customer
const createCustomer = async (req, res) => {
  try {
    const { name, entityName, phoneNumber, address, routeId, area, deliveryDays, outstandingDue, displayPosition, insertAfterCustomerId } = req.body;

    // Check if phone number already exists
    const existingCustomer = await prisma.customer.findUnique({
      where: { phoneNumber }
    });

    if (existingCustomer) {
      return res.status(400).json({
        success: false,
        message: 'Phone number already exists. Each customer must have a unique phone number.'
      });
    }

    // Validate routeId if provided
    if (routeId !== undefined && routeId !== null) {
      const route = await prisma.route.findUnique({
        where: { id: parseInt(routeId) }
      });
      if (!route) {
        return res.status(400).json({
          success: false,
          message: 'Invalid route ID'
        });
      }
    }

    // Generate unique customer ID
    const customerUniqueId = await generateCustomerUniqueId();

    // Calculate display position
    let finalDisplayPosition;
    if (displayPosition !== undefined && displayPosition !== null) {
      finalDisplayPosition = parseInt(displayPosition);
    } else {
      finalDisplayPosition = await calculateDisplayPosition(insertAfterCustomerId);
    }

    const customer = await prisma.customer.create({
      data: {
        customerUniqueId,
        name,
        entityName,
        phoneNumber,
        address: address || null,
        routeId: routeId ? parseInt(routeId) : null,
        area,
        outstandingDue: outstandingDue ?? 0,
        displayPosition: finalDisplayPosition,
        deliveryDays: {
          create: (deliveryDays || []).map(day => ({ deliveryDay: day }))
        }
      },
      include: {
        deliveryDays: true,
        route: {
          select: {
            id: true,
            name: true
          }
        }
      }
    });

    // Ensure route.name is always a string
    const formattedCustomer = {
      ...customer,
      route: customer.route ? {
        id: customer.route.id,
        name: String(customer.route.name || '')
      } : null
    };

    res.status(201).json({
      success: true,
      message: 'Customer created successfully',
      data: formattedCustomer
    });
  } catch (error) {
    console.error('Create customer error:', error);
    
    // Handle unique constraint errors
    if (error.code === 'P2002') {
      const field = error.meta?.target?.[0];
      if (field === 'phoneNumber') {
        return res.status(400).json({
          success: false,
          message: 'Phone number already exists. Each customer must have a unique phone number.'
        });
      }
      if (field === 'customerUniqueId') {
        // Retry with new ID
        return createCustomer(req, res);
      }
    }
    
    res.status(500).json({
      success: false,
      message: 'Failed to create customer',
      error: error.message
    });
  }
};

// Update customer
const updateCustomer = async (req, res) => {
  try {
    const { id } = req.params;
    const customerId = parseInt(id);

    if (isNaN(customerId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid customer ID'
      });
    }

    const { name, entityName, phoneNumber, address, routeId, area, deliveryDays, outstandingDue, isActive } = req.body;

    // Check if customer exists
    const existingCustomer = await prisma.customer.findUnique({
      where: { id: customerId }
    });

    if (!existingCustomer) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found'
      });
    }

    // Check if phone number is being changed and if it already exists
    if (phoneNumber !== undefined && phoneNumber !== existingCustomer.phoneNumber) {
      const phoneExists = await prisma.customer.findUnique({
        where: { phoneNumber }
      });

      if (phoneExists) {
        return res.status(400).json({
          success: false,
          message: 'Phone number already exists. Each customer must have a unique phone number.'
        });
      }
    }

    // Validate routeId if provided
    if (routeId !== undefined && routeId !== null) {
      const route = await prisma.route.findUnique({
        where: { id: parseInt(routeId) }
      });
      if (!route) {
        return res.status(400).json({
          success: false,
          message: 'Invalid route ID'
        });
      }
    }

    // Build update data
    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (entityName !== undefined) updateData.entityName = entityName;
    if (phoneNumber !== undefined) updateData.phoneNumber = phoneNumber;
    if (address !== undefined) updateData.address = address || null;
    if (routeId !== undefined) updateData.routeId = routeId ? parseInt(routeId) : null;
    if (area !== undefined) updateData.area = area;
    if (outstandingDue !== undefined) updateData.outstandingDue = outstandingDue;
    if (isActive !== undefined) updateData.isActive = Boolean(isActive);

    // Update delivery days if provided
    if (deliveryDays !== undefined) {
      // Delete existing delivery days
      await prisma.customerDeliveryDay.deleteMany({
        where: { customerId }
      });
      
      // Create new delivery days
      updateData.deliveryDays = {
        create: deliveryDays.map(day => ({ deliveryDay: day }))
      };
    }

    // Get old data for audit log
    const oldCustomer = await prisma.customer.findUnique({
      where: { id: customerId },
      include: {
        deliveryDays: true,
        route: {
          select: {
            id: true,
            name: true
          }
        }
      }
    });

    const customer = await prisma.customer.update({
      where: { id: customerId },
      data: updateData,
      include: {
        deliveryDays: true,
        route: {
          select: {
            id: true,
            name: true
          }
        }
      }
    });

    // Log audit
    await logAudit({
      action: 'UPDATE',
      entityType: 'CUSTOMER',
      entityId: customerId,
      user: req.user,
      oldData: oldCustomer,
      newData: customer,
      description: `Customer "${oldCustomer.name}" updated`
    });

    res.json({
      success: true,
      message: 'Customer updated successfully',
      data: customer
    });
  } catch (error) {
    console.error('Update customer error:', error);
    
    // Handle unique constraint errors
    if (error.code === 'P2002') {
      const field = error.meta?.target?.[0];
      if (field === 'phoneNumber') {
        return res.status(400).json({
          success: false,
          message: 'Phone number already exists. Each customer must have a unique phone number.'
        });
      }
    }
    
    res.status(500).json({
      success: false,
      message: 'Failed to update customer',
      error: error.message
    });
  }
};

// Delete customer
const deleteCustomer = async (req, res) => {
  try {
    const { id } = req.params;
    const customerId = parseInt(id);

    if (isNaN(customerId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid customer ID'
      });
    }

    // Check if customer exists
    const existingCustomer = await prisma.customer.findUnique({
      where: { id: customerId },
      include: {
        deliveryDays: true,
        route: {
          select: {
            id: true,
            name: true
          }
        }
      }
    });

    if (!existingCustomer) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found'
      });
    }

    await prisma.customer.delete({
      where: { id: customerId }
    });

    // Log audit
    await logAudit({
      action: 'DELETE',
      entityType: 'CUSTOMER',
      entityId: customerId,
      user: req.user,
      oldData: existingCustomer,
      description: `Customer "${existingCustomer.name}" deleted`
    });

    res.json({
      success: true,
      message: 'Customer deleted successfully'
    });
  } catch (error) {
    console.error('Delete customer error:', error);
    
    // Handle foreign key constraint error
    if (error.code === 'P2003') {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete customer. It is associated with existing orders.'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to delete customer',
      error: error.message
    });
  }
};

// Update customer positions (for drag-and-drop)
const updateCustomerPositions = async (req, res) => {
  try {
    const { positions } = req.body; // Array of { customerId, displayPosition }

    if (!Array.isArray(positions) || positions.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Positions array is required'
      });
    }

    // Validate all customer IDs exist
    const customerIds = positions.map(p => parseInt(p.customerId));
    const existingCustomers = await prisma.customer.findMany({
      where: {
        id: { in: customerIds }
      },
      select: { id: true }
    });

    if (existingCustomers.length !== customerIds.length) {
      return res.status(400).json({
        success: false,
        message: 'One or more customer IDs are invalid'
      });
    }

    // Update positions in a transaction
    const updatePromises = positions.map(({ customerId, displayPosition }) =>
      prisma.customer.update({
        where: { id: parseInt(customerId) },
        data: { displayPosition: parseInt(displayPosition) }
      })
    );

    await prisma.$transaction(updatePromises);

    res.json({
      success: true,
      message: `Successfully updated ${positions.length} customer position(s)`
    });
  } catch (error) {
    console.error('Update customer positions error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update customer positions',
      error: error.message
    });
  }
};

// Normalize customer positions (reset to clean integers like 1000, 2000, 3000...)
const normalizeCustomerPositions = async (req, res) => {
  try {
    // Get all customers ordered by current displayPosition
    const customers = await prisma.customer.findMany({
      orderBy: [
        { displayPosition: 'asc' },
        { id: 'asc' }
      ],
      select: { id: true }
    });

    // Update positions to clean integers (1000, 2000, 3000...)
    const updatePromises = customers.map((customer, index) =>
      prisma.customer.update({
        where: { id: customer.id },
        data: { displayPosition: (index + 1) * 1000 }
      })
    );

    await prisma.$transaction(updatePromises);

    res.json({
      success: true,
      message: `Successfully normalized ${customers.length} customer position(s)`,
      data: {
        normalizedCount: customers.length
      }
    });
  } catch (error) {
    console.error('Normalize customer positions error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to normalize customer positions',
      error: error.message
    });
  }
};

// Get custom product prices for a customer (Owner only)
const getCustomerProductPrices = async (req, res) => {
  try {
    const customerId = parseInt(req.params.id);
    if (isNaN(customerId)) {
      return res.status(400).json({ success: false, message: 'Invalid customer ID' });
    }

    const prices = await prisma.customerProductPrice.findMany({
      where: { customerId },
      include: {
        product: {
          select: { id: true, name: true, qtyUnit: true }
        }
      },
      orderBy: { updatedAt: 'desc' }
    });

    res.json({
      success: true,
      data: prices.map(p => ({
        id: p.id,
        customerId: p.customerId,
        productId: p.productId,
        pricePerUnit: parseFloat(p.pricePerUnit),
        product: p.product,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt
      }))
    });
  } catch (error) {
    console.error('Get customer product prices error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch customer product prices',
      error: error.message
    });
  }
};

// Upsert custom price for (customer, product) (Owner only)
const upsertCustomerProductPrice = async (req, res) => {
  try {
    const customerId = parseInt(req.params.id);
    const productId = parseInt(req.body.productId);
    const pricePerUnit = req.body.pricePerUnit;

    if (isNaN(customerId) || isNaN(productId)) {
      return res.status(400).json({ success: false, message: 'Invalid customerId or productId' });
    }
    const parsedPrice = parseFloat(pricePerUnit);
    if (isNaN(parsedPrice) || parsedPrice <= 0) {
      return res.status(400).json({ success: false, message: 'pricePerUnit must be a positive number' });
    }

    // Ensure customer + product exist
    const [customer, product] = await Promise.all([
      prisma.customer.findUnique({ where: { id: customerId }, select: { id: true, name: true, entityName: true } }),
      prisma.product.findUnique({ where: { id: productId }, select: { id: true, name: true } })
    ]);
    if (!customer) return res.status(404).json({ success: false, message: 'Customer not found' });
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    const existing = await prisma.customerProductPrice.findUnique({
      where: { customerId_productId: { customerId, productId } }
    });

    const saved = await prisma.customerProductPrice.upsert({
      where: { customerId_productId: { customerId, productId } },
      create: { customerId, productId, pricePerUnit: parsedPrice },
      update: { pricePerUnit: parsedPrice }
    });

    await logAudit({
      action: existing ? 'UPDATE' : 'CREATE',
      entityType: 'CUSTOMER',
      entityId: customerId,
      user: req.user,
      oldData: existing
        ? { customPrice: { customerId, productId, pricePerUnit: parseFloat(existing.pricePerUnit) } }
        : null,
      newData: { customPrice: { customerId, productId, pricePerUnit: parseFloat(saved.pricePerUnit) } },
      description: `Custom price ${existing ? 'updated' : 'created'} for ${customer.entityName || customer.name} - ${product.name}`
    });

    res.json({
      success: true,
      message: 'Custom price saved',
      data: {
        id: saved.id,
        customerId,
        productId,
        pricePerUnit: parseFloat(saved.pricePerUnit)
      }
    });
  } catch (error) {
    console.error('Upsert customer product price error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to save custom price',
      error: error.message
    });
  }
};

module.exports = {
  getAllCustomers,
  getCustomerById,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  updateCustomerPositions,
  normalizeCustomerPositions,
  getCustomerProductPrices,
  upsertCustomerProductPrice
};

