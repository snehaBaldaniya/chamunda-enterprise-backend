const prisma = require('../utils/prisma');

// Get pending orders for a date
const getPendingOrders = async (req, res) => {
  try {
    const { date } = req.query;

    if (!date) {
      return res.status(400).json({
        success: false,
        message: 'Date is required'
      });
    }

    const selectedDate = new Date(date);
    const startOfDay = new Date(selectedDate);
    startOfDay.setUTCHours(0, 0, 0, 0);
    
    const endOfDay = new Date(selectedDate);
    endOfDay.setUTCHours(23, 59, 59, 999);

    const pendingOrders = await prisma.order.findMany({
      where: {
        status: 'PENDING',
        challanId: null,
        createdAt: {
          gte: startOfDay,
          lte: endOfDay
        }
      },
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            entityName: true,
            phoneNumber: true,
            area: true,
            route: {
              select: {
                id: true,
                name: true
              }
            }
          }
        },
        product: {
          select: {
            id: true,
            name: true,
            qtyUnit: true,
            pricePerUnit: true
          }
        }
      },
      orderBy: {
        createdAt: 'asc'
      }
    });

    const formattedOrders = pendingOrders.map(order => ({
      id: order.id,
      customerId: order.customerId,
      customerName: order.customer.name,
      customerEntityName: order.customer.entityName,
      customerPhoneNumber: order.customer.phoneNumber,
      customerArea: order.customer.area,
      // Ensure route name is always a string if present
      customerRoute: order.customer.route ? String(order.customer.route.name || '') : null,
      productId: order.productId,
      productName: order.product.name,
      quantityUnits: order.quantityUnits,
      pricePerUnit: parseFloat(order.pricePerUnit),
      totalAmount: parseFloat(order.totalAmount),
      orderType: order.orderType,
      createdAt: order.createdAt
    }));

    res.json({
      success: true,
      data: formattedOrders,
      count: formattedOrders.length
    });
  } catch (error) {
    console.error('Get pending orders error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch pending orders',
      error: error.message
    });
  }
};

// Generate challan(s) for a given date and van with selected orders
const generateChallan = async (req, res) => {
  try {
    const { date, vanId, orderIds } = req.body;

    // Fetch van details
    const van = await prisma.van.findUnique({
      where: { id: vanId }
    });

    if (!van) {
      return res.status(404).json({
        success: false,
        message: 'Van not found'
      });
    }

    // Parse date to start and end of day (handle timezone issues)
    const selectedDate = new Date(date);
    const startOfDay = new Date(selectedDate);
    startOfDay.setUTCHours(0, 0, 0, 0);
    
    const endOfDay = new Date(selectedDate);
    endOfDay.setUTCHours(23, 59, 59, 999);

    // First, check all unassigned orders (daily and special) for debugging
    const allUnassignedOrders = await prisma.order.findMany({
      where: {
        orderType: {
          in: ['daily', 'special']
        },
        challanId: null
      },
      include: {
        customer: {
          select: {
            id: true,
            name: true
          }
        }
      }
    });

    // If orderIds provided, use selected orders; otherwise fetch all pending orders for date
    let unassignedOrders;
    if (orderIds && Array.isArray(orderIds) && orderIds.length > 0) {
      // Fetch selected orders
      unassignedOrders = await prisma.order.findMany({
        where: {
          id: {
            in: orderIds.map(id => parseInt(id))
          },
          status: 'PENDING',
          challanId: null
        },
        include: {
          customer: {
            select: {
              id: true,
              name: true,
              entityName: true,
              phoneNumber: true
            }
          },
          product: {
            select: {
              id: true,
              name: true,
              qtyUnit: true,
              pricePerUnit: true
            }
          }
        },
        orderBy: {
          createdAt: 'asc'
        }
      });
    } else {
      // Fetch all pending orders for the given date
      unassignedOrders = await prisma.order.findMany({
        where: {
          status: 'PENDING',
          challanId: null,
          createdAt: {
            gte: startOfDay,
            lte: endOfDay
          }
        },
        include: {
          customer: {
            select: {
              id: true,
              name: true,
              entityName: true,
              phoneNumber: true
            }
          },
          product: {
            select: {
              id: true,
              name: true,
              qtyUnit: true,
              pricePerUnit: true
            }
          }
        },
        orderBy: {
          createdAt: 'asc'
        }
      });
    }

    if (unassignedOrders.length === 0) {
      // Provide helpful error message
      const totalUnassigned = allUnassignedOrders.length;
      let errorMessage = `No unassigned orders (daily or special) found for ${date}.`;
      
      if (totalUnassigned > 0) {
        const orderDates = allUnassignedOrders.map(o => {
          const orderDate = new Date(o.createdAt);
          return orderDate.toISOString().split('T')[0];
        });
        const uniqueDates = [...new Set(orderDates)];
        errorMessage += ` Found ${totalUnassigned} unassigned order(s) created on: ${uniqueDates.join(', ')}. Please select one of these dates or create orders for ${date}.`;
      } else {
        errorMessage += ' No unassigned orders found in the system.';
      }

      return res.status(404).json({
        success: false,
        message: errorMessage,
        availableDates: totalUnassigned > 0 ? [...new Set(allUnassignedOrders.map(o => {
          const d = new Date(o.createdAt);
          return d.toISOString().split('T')[0];
        }))] : []
      });
    }

    // Calculate total capacity needed
    const totalCapacityNeeded = unassignedOrders.reduce((sum, order) => sum + order.quantityUnits, 0);
    
    // Check if total capacity exceeds van capacity
    if (totalCapacityNeeded > van.capacityUnits) {
      return res.status(400).json({
        success: false,
        message: `Total capacity needed (${totalCapacityNeeded} units) exceeds van capacity (${van.capacityUnits} units). Please select fewer orders or use a van with higher capacity.`,
        totalCapacityNeeded,
        vanCapacity: van.capacityUnits
      });
    }

    // Split orders based on van capacity
    const capacityUnits = van.capacityUnits;
    const challans = [];
    let currentChallanOrders = [];
    let currentChallanCapacity = 0;

    for (const order of unassignedOrders) {
      const orderQuantity = order.quantityUnits;

      // Check if adding this order would exceed capacity
      if (currentChallanCapacity + orderQuantity > capacityUnits && currentChallanOrders.length > 0) {
        // Create challan with current orders
        const totalCollection = currentChallanOrders.reduce((sum, o) => {
          return sum + parseFloat(o.totalAmount);
        }, 0);

        // Create challan
        const challan = await prisma.challan.create({
          data: {
            vanId: van.id,
            date: date,
            driverName: van.driverName,
            totalCollection: totalCollection
          }
        });

        // Update orders to link them to the challan and mark as completed
        await prisma.order.updateMany({
          where: {
            id: {
              in: currentChallanOrders.map(o => o.id)
            }
          },
          data: {
            challanId: challan.id,
            status: 'COMPLETED'
          }
        });

        // Fetch challan with orders for response
        const challanWithOrders = await prisma.challan.findUnique({
          where: { id: challan.id },
          include: {
            orders: {
              include: {
                customer: {
                  select: {
                    id: true,
                    name: true,
                    entityName: true,
                    phoneNumber: true,
                    area: true,
                    route: {
                      select: {
                        id: true,
                        name: true
                      }
                    }
                  }
                },
                product: {
                  select: {
                    id: true,
                    name: true,
                    qtyUnit: true,
                    pricePerUnit: true
                  }
                }
              }
            }
          }
        });

        challans.push(challanWithOrders);

        // Start new challan
        currentChallanOrders = [order];
        currentChallanCapacity = orderQuantity;
      } else {
        // Add order to current challan
        currentChallanOrders.push(order);
        currentChallanCapacity += orderQuantity;
      }
    }

    // Create final challan if there are remaining orders
    if (currentChallanOrders.length > 0) {
      const totalCollection = currentChallanOrders.reduce((sum, o) => {
        return sum + parseFloat(o.totalAmount);
      }, 0);

      // Create challan
      const challan = await prisma.challan.create({
        data: {
          vanId: van.id,
          date: date,
          driverName: van.driverName,
          totalCollection: totalCollection
        }
      });

      // Update orders to link them to the challan and mark as completed
      await prisma.order.updateMany({
        where: {
          id: {
            in: currentChallanOrders.map(o => o.id)
          }
        },
        data: {
          challanId: challan.id,
          status: 'COMPLETED'
        }
      });

      // Fetch challan with orders for response
      const challanWithOrders = await prisma.challan.findUnique({
        where: { id: challan.id },
        include: {
          orders: {
            include: {
              customer: {
                select: {
                  id: true,
                  name: true,
                  entityName: true,
                  phoneNumber: true,
                  area: true,
                  route: {
                    select: {
                      id: true,
                      name: true
                    }
                  }
                }
              },
              product: {
                select: {
                  id: true,
                  name: true,
                  qtyUnit: true,
                  pricePerUnit: true
                }
              }
            }
          }
        }
      });

      challans.push(challanWithOrders);
    }

    // Format challans for printing
    const formattedChallans = challans.map(challan => {
      const orderList = challan.orders.map(order => ({
        orderId: order.id,
        customerName: order.customer.name,
        customerEntityName: order.customer.entityName,
        customerPhoneNumber: order.customer.phoneNumber,
        customerArea: order.customer.area,
        // Ensure route name is always a string if present
        customerRoute: order.customer.route ? String(order.customer.route.name || '') : null,
        productName: order.product.name,
        quantity: order.quantityUnits,
        pricePerUnit: parseFloat(order.pricePerUnit),
        amountToBeCollected: parseFloat(order.totalAmount),
        orderType: order.orderType // Include order type
      }));

      return {
        challanId: challan.id,
        date: challan.date,
        vanId: challan.vanId,
        vanNumber: van.vanNumber,
        driverName: challan.driverName,
        totalCollection: parseFloat(challan.totalCollection),
        orderCount: challan.orders.length,
        orders: orderList
      };
    });

    res.status(201).json({
      success: true,
      message: `Successfully generated ${challans.length} challan(s)`,
      data: {
        challans: formattedChallans,
        totalChallans: challans.length,
        totalOrders: unassignedOrders.length,
        van: {
          id: van.id,
          vanNumber: van.vanNumber,
          driverName: van.driverName,
          capacityUnits: van.capacityUnits
        }
      }
    });
  } catch (error) {
    console.error('Generate challan error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to generate challan',
      error: error.message
    });
  }
};

// Get all challans
const getAllChallans = async (req, res) => {
  try {
    const challans = await prisma.challan.findMany({
      include: {
        van: {
          select: {
            id: true,
            vanNumber: true,
            driverName: true,
            capacityUnits: true
          }
        },
        orders: {
          include: {
            customer: {
              select: {
                id: true,
                name: true,
                entityName: true,
                phoneNumber: true,
                area: true,
                route: {
                  select: {
                    id: true,
                    name: true
                  }
                }
              }
            },
            product: {
              select: {
                id: true,
                name: true,
                qtyUnit: true,
                pricePerUnit: true
              }
            }
          }
        }
      },
      orderBy: {
        date: 'desc'
      }
    });

    const formattedChallans = challans.map(challan => {
      const orderList = challan.orders.map(order => ({
        orderId: order.id,
        customerName: order.customer.name,
        customerEntityName: order.customer.entityName,
        customerPhoneNumber: order.customer.phoneNumber,
        customerArea: order.customer.area,
        // Ensure route name is always a string if present
        customerRoute: order.customer.route ? String(order.customer.route.name || '') : null,
        productName: order.product.name,
        quantity: order.quantityUnits,
        pricePerUnit: parseFloat(order.pricePerUnit),
        amountToBeCollected: parseFloat(order.totalAmount),
        orderType: order.orderType // Include order type
      }));

      return {
        challanId: challan.id,
        date: challan.date,
        vanId: challan.vanId,
        vanNumber: challan.van.vanNumber,
        driverName: challan.driverName,
        totalCollection: parseFloat(challan.totalCollection),
        orderCount: challan.orders.length,
        orders: orderList,
        createdAt: challan.createdAt,
        updatedAt: challan.updatedAt
      };
    });

    res.json({
      success: true,
      data: formattedChallans,
      count: formattedChallans.length
    });
  } catch (error) {
    console.error('Get all challans error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch challans',
      error: error.message
    });
  }
};

// Get challan by ID
const getChallanById = async (req, res) => {
  try {
    const { id } = req.params;
    const challanId = parseInt(id);

    if (isNaN(challanId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid challan ID'
      });
    }

    const challan = await prisma.challan.findUnique({
      where: { id: challanId },
      include: {
        van: {
          select: {
            id: true,
            vanNumber: true,
            driverName: true,
            capacityUnits: true
          }
        },
        orders: {
          include: {
            customer: {
              select: {
                id: true,
                name: true,
                entityName: true,
                phoneNumber: true,
                address: true,
                area: true,
                route: {
                  select: {
                    id: true,
                    name: true
                  }
                }
              }
            },
            product: {
              select: {
                id: true,
                name: true,
                qtyUnit: true,
                pricePerUnit: true
              }
            }
          },
          orderBy: {
            createdAt: 'asc'
          }
        }
      }
    });

    if (!challan) {
      return res.status(404).json({
        success: false,
        message: 'Challan not found'
      });
    }

    const orderList = challan.orders.map(order => ({
      orderId: order.id,
      customerName: order.customer.name,
      customerEntityName: order.customer.entityName,
      customerPhoneNumber: order.customer.phoneNumber,
      customerAddress: order.customer.address,
      customerArea: order.customer.area,
      // Ensure route name is always a string if present
      customerRoute: order.customer.route ? String(order.customer.route.name || '') : null,
      productName: order.product.name,
      quantity: order.quantityUnits,
      pricePerUnit: parseFloat(order.pricePerUnit),
      amountToBeCollected: parseFloat(order.totalAmount),
      orderType: order.orderType // Add this line
    }));

    res.json({
      success: true,
      data: {
        challanId: challan.id,
        date: challan.date,
        vanId: challan.vanId,
        vanNumber: challan.van.vanNumber,
        driverName: challan.driverName,
        totalCollection: parseFloat(challan.totalCollection),
        orderCount: challan.orders.length,
        orders: orderList,
        createdAt: challan.createdAt,
        updatedAt: challan.updatedAt
      }
    });
  } catch (error) {
    console.error('Get challan by ID error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch challan',
      error: error.message
    });
  }
};

module.exports = {
  getPendingOrders,
  generateChallan,
  getAllChallans,
  getChallanById
};

