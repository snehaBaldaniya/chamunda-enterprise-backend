const prisma = require('../utils/prisma');
const { logAudit } = require('../utils/auditLogger');

// Get all vans
const getAllVans = async (req, res) => {
  try {
    const vans = await prisma.van.findMany({
      orderBy: {
        createdAt: 'desc'
      },
      include: {
        challans: {
          take: 5,
          orderBy: { createdAt: 'desc' }
        }
      }
    });

    res.json({
      success: true,
      data: vans,
      count: vans.length
    });
  } catch (error) {
    console.error('Get all vans error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch vans',
      error: error.message
    });
  }
};

// Get van by ID
const getVanById = async (req, res) => {
  try {
    const { id } = req.params;
    const vanId = parseInt(id);

    if (isNaN(vanId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid van ID'
      });
    }

    const van = await prisma.van.findUnique({
      where: { id: vanId },
      include: {
        challans: {
          orderBy: { createdAt: 'desc' }
        }
      }
    });

    if (!van) {
      return res.status(404).json({
        success: false,
        message: 'Van not found'
      });
    }

    res.json({
      success: true,
      data: van
    });
  } catch (error) {
    console.error('Get van by ID error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch van',
      error: error.message
    });
  }
};

// Create van
const createVan = async (req, res) => {
  try {
    const { driverName, vanNumber, capacityUnits } = req.body;

    // Check if van number already exists
    const existingVan = await prisma.van.findUnique({
      where: { vanNumber }
    });

    if (existingVan) {
      return res.status(400).json({
        success: false,
        message: 'Van number already exists'
      });
    }

    const van = await prisma.van.create({
      data: {
        driverName,
        vanNumber,
        capacityUnits
      }
    });

    res.status(201).json({
      success: true,
      message: 'Van created successfully',
      data: van
    });
  } catch (error) {
    console.error('Create van error:', error);
    
    // Handle unique constraint error
    if (error.code === 'P2002') {
      return res.status(400).json({
        success: false,
        message: 'Van number already exists'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to create van',
      error: error.message
    });
  }
};

// Update van
const updateVan = async (req, res) => {
  try {
    const { id } = req.params;
    const vanId = parseInt(id);

    if (isNaN(vanId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid van ID'
      });
    }

    const { driverName, vanNumber, capacityUnits } = req.body;

    // Check if van exists
    const existingVan = await prisma.van.findUnique({
      where: { id: vanId }
    });

    if (!existingVan) {
      return res.status(404).json({
        success: false,
        message: 'Van not found'
      });
    }

    // Check if van number is being changed and if it already exists
    if (vanNumber && vanNumber !== existingVan.vanNumber) {
      const vanWithSameNumber = await prisma.van.findUnique({
        where: { vanNumber }
      });

      if (vanWithSameNumber) {
        return res.status(400).json({
          success: false,
          message: 'Van number already exists'
        });
      }
    }

    // Build update data
    const updateData = {};
    if (driverName !== undefined) updateData.driverName = driverName;
    if (vanNumber !== undefined) updateData.vanNumber = vanNumber;
    if (capacityUnits !== undefined) updateData.capacityUnits = capacityUnits;

    const van = await prisma.van.update({
      where: { id: vanId },
      data: updateData
    });

    // Log audit
    await logAudit({
      action: 'UPDATE',
      entityType: 'VAN',
      entityId: vanId,
      user: req.user,
      oldData: existingVan,
      newData: van,
      description: `Van "${existingVan.vanNumber}" updated`
    });

    res.json({
      success: true,
      message: 'Van updated successfully',
      data: van
    });
  } catch (error) {
    console.error('Update van error:', error);
    
    // Handle unique constraint error
    if (error.code === 'P2002') {
      return res.status(400).json({
        success: false,
        message: 'Van number already exists'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to update van',
      error: error.message
    });
  }
};

// Delete van
const deleteVan = async (req, res) => {
  try {
    const { id } = req.params;
    const vanId = parseInt(id);

    if (isNaN(vanId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid van ID'
      });
    }

    // Check if van exists
    const existingVan = await prisma.van.findUnique({
      where: { id: vanId }
    });

    if (!existingVan) {
      return res.status(404).json({
        success: false,
        message: 'Van not found'
      });
    }

    await prisma.van.delete({
      where: { id: vanId }
    });

    // Log audit
    await logAudit({
      action: 'DELETE',
      entityType: 'VAN',
      entityId: vanId,
      user: req.user,
      oldData: existingVan,
      description: `Van "${existingVan.vanNumber}" deleted`
    });

    res.json({
      success: true,
      message: 'Van deleted successfully'
    });
  } catch (error) {
    console.error('Delete van error:', error);
    
    // Handle foreign key constraint error
    if (error.code === 'P2003') {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete van. It is associated with existing challans.'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to delete van',
      error: error.message
    });
  }
};

module.exports = {
  getAllVans,
  getVanById,
  createVan,
  updateVan,
  deleteVan
};

