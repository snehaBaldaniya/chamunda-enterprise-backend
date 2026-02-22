const prisma = require('../utils/prisma');
const { logAudit } = require('../utils/auditLogger');

// Get all products
const getAllProducts = async (req, res) => {
  try {
    const products = await prisma.product.findMany({
      orderBy: {
        createdAt: 'desc'
      }
    });

    res.json({
      success: true,
      data: products,
      count: products.length
    });
  } catch (error) {
    console.error('Get all products error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch products',
      error: error.message
    });
  }
};

// Get product by ID
const getProductById = async (req, res) => {
  try {
    const { id } = req.params;
    const productId = parseInt(id);

    if (isNaN(productId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID'
      });
    }

    const product = await prisma.product.findUnique({
      where: { id: productId }
    });

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    res.json({
      success: true,
      data: product
    });
  } catch (error) {
    console.error('Get product by ID error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch product',
      error: error.message
    });
  }
};

// Create product
const createProduct = async (req, res) => {
  try {
    const { name, qtyUnit, pricePerUnit, retailPrice, wholesalePrice } = req.body;

    const product = await prisma.product.create({
      data: {
        name,
        qtyUnit,
        pricePerUnit,
        retailPrice: retailPrice !== undefined ? retailPrice : null,
        wholesalePrice: wholesalePrice !== undefined ? wholesalePrice : null
      }
    });

    res.status(201).json({
      success: true,
      message: 'Product created successfully',
      data: product
    });
  } catch (error) {
    console.error('Create product error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create product',
      error: error.message
    });
  }
};

// Update product
const updateProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const productId = parseInt(id);

    if (isNaN(productId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID'
      });
    }

    const { name, qtyUnit, pricePerUnit, retailPrice, wholesalePrice } = req.body;

    // Check if product exists
    const existingProduct = await prisma.product.findUnique({
      where: { id: productId }
    });

    if (!existingProduct) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Build update data
    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (qtyUnit !== undefined) updateData.qtyUnit = qtyUnit;
    if (pricePerUnit !== undefined) updateData.pricePerUnit = pricePerUnit;
    if (retailPrice !== undefined) updateData.retailPrice = retailPrice;
    if (wholesalePrice !== undefined) updateData.wholesalePrice = wholesalePrice;

    const product = await prisma.product.update({
      where: { id: productId },
      data: updateData
    });

    // Log audit
    await logAudit({
      action: 'UPDATE',
      entityType: 'PRODUCT',
      entityId: productId,
      user: req.user,
      oldData: existingProduct,
      newData: product,
      description: `Product "${existingProduct.name}" updated`
    });

    res.json({
      success: true,
      message: 'Product updated successfully',
      data: product
    });
  } catch (error) {
    console.error('Update product error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update product',
      error: error.message
    });
  }
};

// Delete product
const deleteProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const productId = parseInt(id);

    if (isNaN(productId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID'
      });
    }

    // Check if product exists
    const existingProduct = await prisma.product.findUnique({
      where: { id: productId }
    });

    if (!existingProduct) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    await prisma.product.delete({
      where: { id: productId }
    });

    // Log audit
    await logAudit({
      action: 'DELETE',
      entityType: 'PRODUCT',
      entityId: productId,
      user: req.user,
      oldData: existingProduct,
      description: `Product "${existingProduct.name}" deleted`
    });

    res.json({
      success: true,
      message: 'Product deleted successfully'
    });
  } catch (error) {
    console.error('Delete product error:', error);
    
    // Handle foreign key constraint error
    if (error.code === 'P2003') {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete product. It is associated with existing orders.'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to delete product',
      error: error.message
    });
  }
};

module.exports = {
  getAllProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct
};

