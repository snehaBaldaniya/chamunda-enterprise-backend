const prisma = require('../utils/prisma');
const { logAudit } = require('../utils/auditLogger');

// Get all routes
const getAllRoutes = async (req, res) => {
  try {
    console.log('GET /api/routes - Request received');
    
    const routes = await prisma.route.findMany({
      orderBy: {
        name: 'asc'
      },
      include: {
        _count: {
          select: {
            customers: true
          }
        }
      }
    });

    console.log(`GET /api/routes - Found ${routes.length} routes`);

    // Ensure route names are always strings and format response
    const formattedRoutes = (routes || []).map(route => {
      // Ensure route has all required properties
      if (!route || !route.id) {
        console.warn('Invalid route object found:', route);
        return null;
      }
      return {
        id: route.id,
        name: (route.name && route.name.trim()) ? String(route.name.trim()) : `Rute ${route.id}`,
        createdAt: route.createdAt || new Date(),
        updatedAt: route.updatedAt || new Date(),
        _count: route._count || { customers: 0 }
      };
    }).filter(route => route !== null); // Remove any null entries

    // Ensure we always return a valid response with valid routes only
    const validRoutes = formattedRoutes.filter(route => route && route.id && route.name);
    
    res.json({
      success: true,
      data: validRoutes,
      count: validRoutes.length
    });
  } catch (error) {
    console.error('Get all routes error:', error);
    console.error('Error details:', {
      message: error.message,
      code: error.code,
      meta: error.meta,
      stack: error.stack
    });
    
    res.status(500).json({
      success: false,
      message: 'Failed to fetch routes',
      error: error.message
    });
  }
};

// Get route by ID
const getRouteById = async (req, res) => {
  try {
    const { id } = req.params;
    const routeId = parseInt(id);

    if (isNaN(routeId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid route ID'
      });
    }

    const route = await prisma.route.findUnique({
      where: { id: routeId },
      include: {
        customers: {
          select: {
            id: true,
            name: true,
            entityName: true
          }
        }
      }
    });

    if (!route) {
      return res.status(404).json({
        success: false,
        message: 'Route not found'
      });
    }

    res.json({
      success: true,
      data: route
    });
  } catch (error) {
    console.error('Get route by ID error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch route',
      error: error.message
    });
  }
};

// Create route
const createRoute = async (req, res) => {
  try {
    const { name } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Route name is required'
      });
    }

    // Check if route name already exists
    const existingRoute = await prisma.route.findUnique({
      where: { name: name.trim() }
    });

    if (existingRoute) {
      return res.status(400).json({
        success: false,
        message: 'Route name already exists'
      });
    }

    const route = await prisma.route.create({
      data: {
        name: name.trim()
      }
    });

    res.status(201).json({
      success: true,
      message: 'Route created successfully',
      data: route
    });
  } catch (error) {
    console.error('Create route error:', error);
    
    // Handle unique constraint error
    if (error.code === 'P2002') {
      return res.status(400).json({
        success: false,
        message: 'Route name already exists'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to create route',
      error: error.message
    });
  }
};

// Update route
const updateRoute = async (req, res) => {
  try {
    const { id } = req.params;
    const routeId = parseInt(id);

    if (isNaN(routeId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid route ID'
      });
    }

    const { name } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Route name is required'
      });
    }

    // Check if route exists
    const existingRoute = await prisma.route.findUnique({
      where: { id: routeId }
    });

    if (!existingRoute) {
      return res.status(404).json({
        success: false,
        message: 'Route not found'
      });
    }

    // Check if route name is being changed and if it already exists
    if (name.trim() !== existingRoute.name) {
      const routeWithSameName = await prisma.route.findUnique({
        where: { name: name.trim() }
      });

      if (routeWithSameName) {
        return res.status(400).json({
          success: false,
          message: 'Route name already exists'
        });
      }
    }

    const route = await prisma.route.update({
      where: { id: routeId },
      data: {
        name: name.trim()
      }
    });

    // Log audit
    await logAudit({
      action: 'UPDATE',
      entityType: 'ROUTE',
      entityId: routeId,
      user: req.user,
      oldData: existingRoute,
      newData: route,
      description: `Route "${existingRoute.name}" updated to "${route.name}"`
    });

    res.json({
      success: true,
      message: 'Route updated successfully',
      data: route
    });
  } catch (error) {
    console.error('Update route error:', error);
    
    // Handle unique constraint error
    if (error.code === 'P2002') {
      return res.status(400).json({
        success: false,
        message: 'Route name already exists'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to update route',
      error: error.message
    });
  }
};

// Delete route
const deleteRoute = async (req, res) => {
  try {
    const { id } = req.params;
    const routeId = parseInt(id);

    if (isNaN(routeId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid route ID'
      });
    }

    // Check if route exists
    const existingRoute = await prisma.route.findUnique({
      where: { id: routeId },
      include: {
        _count: {
          select: {
            customers: true
          }
        }
      }
    });

    if (!existingRoute) {
      return res.status(404).json({
        success: false,
        message: 'Route not found'
      });
    }

    // Check if route has customers
    if (existingRoute._count.customers > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete route. It is associated with ${existingRoute._count.customers} customer(s).`
      });
    }

    await prisma.route.delete({
      where: { id: routeId }
    });

    // Log audit
    await logAudit({
      action: 'DELETE',
      entityType: 'ROUTE',
      entityId: routeId,
      user: req.user,
      oldData: existingRoute,
      description: `Route "${existingRoute.name}" deleted`
    });

    res.json({
      success: true,
      message: 'Route deleted successfully'
    });
  } catch (error) {
    console.error('Delete route error:', error);
    
    // Handle foreign key constraint error
    if (error.code === 'P2003') {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete route. It is associated with existing customers.'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to delete route',
      error: error.message
    });
  }
};

module.exports = {
  getAllRoutes,
  getRouteById,
  createRoute,
  updateRoute,
  deleteRoute
};

