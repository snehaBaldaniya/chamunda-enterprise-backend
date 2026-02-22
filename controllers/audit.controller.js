const prisma = require('../utils/prisma');
const { logAudit } = require('../utils/auditLogger');

// Get all audit logs
const getAllAuditLogs = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const skip = (page - 1) * limit;
    const action = req.query.action; // CREATE, UPDATE, DELETE
    const entityType = req.query.entityType; // PRODUCT, CUSTOMER, etc.
    const reverted = req.query.reverted === 'true' ? true : req.query.reverted === 'false' ? false : undefined;
    const startDate = req.query.startDate; // YYYY-MM-DD
    const endDate = req.query.endDate;     // YYYY-MM-DD

    const where = {};
    if (action) where.action = action;
    if (entityType) where.entityType = entityType;
    if (reverted !== undefined) where.reverted = reverted;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) {
        const start = new Date(startDate);
        start.setHours(0, 0, 0, 0);
        where.createdAt.gte = start;
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    const [auditLogs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: {
          createdAt: 'desc'
        },
        skip,
        take: limit
      }),
      prisma.auditLog.count({ where })
    ]);

    res.json({
      success: true,
      data: auditLogs,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get audit logs error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch audit logs',
      error: error.message
    });
  }
};

// Get audit log by ID
const getAuditLogById = async (req, res) => {
  try {
    const { id } = req.params;
    const auditLog = await prisma.auditLog.findUnique({
      where: { id: parseInt(id) }
    });

    if (!auditLog) {
      return res.status(404).json({
        success: false,
        message: 'Audit log not found'
      });
    }

    res.json({
      success: true,
      data: auditLog
    });
  } catch (error) {
    console.error('Get audit log by id error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch audit log',
      error: error.message
    });
  }
};

// Revert a change
const revertChange = async (req, res) => {
  try {
    const { id } = req.params;
    const auditLogId = parseInt(id);

    const auditLog = await prisma.auditLog.findUnique({
      where: { id: auditLogId }
    });

    if (!auditLog) {
      return res.status(404).json({
        success: false,
        message: 'Audit log not found'
      });
    }

    if (auditLog.reverted) {
      return res.status(400).json({
        success: false,
        message: 'This change has already been reverted'
      });
    }

    // Parse old and new data
    const oldData = auditLog.oldData ? JSON.parse(auditLog.oldData) : null;
    const newData = auditLog.newData ? JSON.parse(auditLog.newData) : null;

    let revertedEntity = null;

    // Revert based on action type
    if (auditLog.action === 'DELETE') {
      // Restore deleted entity
      if (oldData) {
        switch (auditLog.entityType) {
          case 'PRODUCT':
            revertedEntity = await prisma.product.create({
              data: {
                name: oldData.name,
                qtyUnit: oldData.qtyUnit,
                pricePerUnit: oldData.pricePerUnit
              }
            });
            break;
          case 'CUSTOMER':
            // Handle customer restoration (more complex due to relations)
            const customerData = {
              customerUniqueId: oldData.customerUniqueId,
              name: oldData.name,
              entityName: oldData.entityName,
              phoneNumber: oldData.phoneNumber,
              address: oldData.address,
              routeId: oldData.routeId,
              area: oldData.area,
              outstandingDue: oldData.outstandingDue,
              displayPosition: oldData.displayPosition || 0
            };
            revertedEntity = await prisma.customer.create({
              data: customerData,
              include: {
                deliveryDays: true,
                route: true
              }
            });
            // Restore delivery days if they existed
            if (oldData.deliveryDays && Array.isArray(oldData.deliveryDays)) {
              await prisma.customerDeliveryDay.createMany({
                data: oldData.deliveryDays.map(dd => ({
                  customerId: revertedEntity.id,
                  deliveryDay: dd.deliveryDay || dd
                }))
              });
            }
            break;
          case 'ORDER':
            // Restore deleted order with payments and customer outstanding due adjustment
            if (oldData) {
              // Use transaction to ensure data consistency
              revertedEntity = await prisma.$transaction(async (tx) => {
                // Check if customer still exists
                const customer = await tx.customer.findUnique({
                  where: { id: oldData.customerId },
                  select: { id: true, outstandingDue: true }
                });

                if (!customer) {
                  throw new Error('Customer no longer exists. Cannot restore order.');
                }

                // Check if product still exists
                const product = await tx.product.findUnique({
                  where: { id: oldData.productId }
                });

                if (!product) {
                  throw new Error('Product no longer exists. Cannot restore order.');
                }

                // Restore the order
                const restoredOrder = await tx.order.create({
                  data: {
                    customerId: oldData.customerId,
                    productId: oldData.productId,
                    quantityUnits: oldData.quantityUnits,
                    pricePerUnit: oldData.pricePerUnit,
                    totalAmount: oldData.totalAmount,
                    orderType: oldData.orderType,
                    orderGroupId: oldData.orderGroupId,
                    status: oldData.status || 'PENDING',
                    challanId: oldData.challanId || null
                  },
                  include: {
                    product: true,
                    customer: {
                      select: {
                        id: true,
                        name: true,
                        entityName: true
                      }
                    }
                  }
                });

                // Calculate total payments that were made (from oldData.payments)
                const totalPayments = oldData.payments && Array.isArray(oldData.payments)
                  ? oldData.payments.reduce((sum, p) => sum + parseFloat(p.amountPaid || 0), 0)
                  : 0;

                // Restore payments if they existed
                if (oldData.payments && Array.isArray(oldData.payments) && oldData.payments.length > 0) {
                  await tx.payment.createMany({
                    data: oldData.payments.map(payment => ({
                      orderId: restoredOrder.id,
                      amountPaid: parseFloat(payment.amountPaid || 0),
                      cashAmount: payment.cashAmount ? parseFloat(payment.cashAmount) : null,
                      upiAmount: payment.upiAmount ? parseFloat(payment.upiAmount) : null,
                      paymentMethod: payment.paymentMethod || null,
                      datePaid: new Date(payment.datePaid || payment.createdAt || new Date())
                    }))
                  });
                }

                // Adjust customer's outstanding due
                // When order was deleted: outstandingDue was reduced by (orderAmount - totalPayments)
                // To restore: add back (orderAmount - totalPayments)
                const orderAmount = parseFloat(oldData.totalAmount || 0);
                const currentOutstandingDue = parseFloat(customer.outstandingDue || 0);
                const newOutstandingDue = Math.max(0, currentOutstandingDue + orderAmount - totalPayments);

                await tx.customer.update({
                  where: { id: oldData.customerId },
                  data: {
                    outstandingDue: newOutstandingDue
                  }
                });

                return restoredOrder;
              });
            }
            break;
          case 'VAN':
            revertedEntity = await prisma.van.create({
              data: {
                driverName: oldData.driverName,
                vanNumber: oldData.vanNumber,
                capacityUnits: oldData.capacityUnits
              }
            });
            break;
          default:
            return res.status(400).json({
              success: false,
              message: `Revert not supported for entity type: ${auditLog.entityType}`
            });
        }
      }
    } else if (auditLog.action === 'UPDATE') {
      // Revert update by restoring old data
      if (oldData) {
        switch (auditLog.entityType) {
          case 'PRODUCT':
            revertedEntity = await prisma.product.update({
              where: { id: auditLog.entityId },
              data: {
                name: oldData.name,
                qtyUnit: oldData.qtyUnit,
                pricePerUnit: oldData.pricePerUnit
              }
            });
            break;
          case 'CUSTOMER':
            const customerUpdateData = {
              name: oldData.name,
              entityName: oldData.entityName,
              phoneNumber: oldData.phoneNumber,
              address: oldData.address,
              routeId: oldData.routeId,
              area: oldData.area,
              outstandingDue: oldData.outstandingDue
            };
            revertedEntity = await prisma.customer.update({
              where: { id: auditLog.entityId },
              data: customerUpdateData,
              include: {
                deliveryDays: true,
                route: true
              }
            });
            // Restore delivery days
            if (oldData.deliveryDays && Array.isArray(oldData.deliveryDays)) {
              await prisma.customerDeliveryDay.deleteMany({
                where: { customerId: auditLog.entityId }
              });
              await prisma.customerDeliveryDay.createMany({
                data: oldData.deliveryDays.map(dd => ({
                  customerId: auditLog.entityId,
                  deliveryDay: dd.deliveryDay || dd
                }))
              });
            }
            break;
          case 'ORDER':
            // Revert order update - restore old order data and adjust customer outstanding due
            if (oldData) {
              // Get current order to calculate difference
              const currentOrder = await prisma.order.findUnique({
                where: { id: auditLog.entityId },
                include: {
                  customer: {
                    select: {
                      id: true,
                      outstandingDue: true
                    }
                  }
                }
              });

              if (!currentOrder) {
                return res.status(404).json({
                  success: false,
                  message: 'Order not found. It may have been deleted.'
                });
              }

              // Use transaction to ensure data consistency
              revertedEntity = await prisma.$transaction(async (tx) => {
                // Calculate amount differences
                const oldAmount = parseFloat(oldData.totalAmount || 0);
                const currentAmount = parseFloat(currentOrder.totalAmount || 0);
                const amountDifference = oldAmount - currentAmount;

                // Update order to old values
                const restoredOrder = await tx.order.update({
                  where: { id: auditLog.entityId },
                  data: {
                    productId: oldData.productId,
                    quantityUnits: oldData.quantityUnits,
                    pricePerUnit: oldData.pricePerUnit,
                    totalAmount: oldData.totalAmount,
                    orderType: oldData.orderType
                  },
                  include: {
                    product: true,
                    customer: {
                      select: {
                        id: true,
                        name: true,
                        entityName: true
                      }
                    }
                  }
                });

                // Adjust customer's outstanding due
                const currentOutstandingDue = parseFloat(currentOrder.customer.outstandingDue || 0);
                const newOutstandingDue = Math.max(0, currentOutstandingDue + amountDifference);

                await tx.customer.update({
                  where: { id: oldData.customerId },
                  data: {
                    outstandingDue: newOutstandingDue
                  }
                });

                return restoredOrder;
              });
            }
            break;
          case 'VAN':
            revertedEntity = await prisma.van.update({
              where: { id: auditLog.entityId },
              data: {
                driverName: oldData.driverName,
                vanNumber: oldData.vanNumber,
                capacityUnits: oldData.capacityUnits
              }
            });
            break;
          default:
            return res.status(400).json({
              success: false,
              message: `Revert not supported for entity type: ${auditLog.entityType}`
            });
        }
      }
    } else {
      return res.status(400).json({
        success: false,
        message: 'Cannot revert CREATE actions'
      });
    }

    // Mark audit log as reverted
    await prisma.auditLog.update({
      where: { id: auditLogId },
      data: {
        reverted: true,
        revertedAt: new Date(),
        revertedBy: req.user.id,
        revertedByName: req.user.name
      }
    });

    // Log the revert action
    await logAudit({
      action: 'UPDATE',
      entityType: auditLog.entityType,
      entityId: revertedEntity?.id || auditLog.entityId,
      user: req.user,
      description: `Reverted ${auditLog.action} action on ${auditLog.entityType} #${auditLog.entityId}`
    });

    res.json({
      success: true,
      message: 'Change reverted successfully',
      data: revertedEntity
    });
  } catch (error) {
    console.error('Revert change error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to revert change',
      error: error.message
    });
  }
};

module.exports = {
  getAllAuditLogs,
  getAuditLogById,
  revertChange
};

