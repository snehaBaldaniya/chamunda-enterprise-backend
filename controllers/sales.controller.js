const prisma = require('../utils/prisma');

// Helper function to build date range
const getDateRange = (period) => {
  const now = new Date();
  let startDate, endDate;

  if (period === 'week') {
    // Get start of current week (Monday)
    startDate = new Date(now);
    const day = startDate.getDay();
    const diff = startDate.getDate() - day + (day === 0 ? -6 : 1); // Adjust when day is Sunday
    startDate.setDate(diff);
    startDate.setHours(0, 0, 0, 0);

    // Get end of week (Sunday)
    endDate = new Date(startDate);
    endDate.setDate(startDate.getDate() + 6);
    endDate.setHours(23, 59, 59, 999);
  } else if (period === 'month') {
    // Get start of current month
    startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    startDate.setHours(0, 0, 0, 0);

    // Get end of current month
    endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    endDate.setHours(23, 59, 59, 999);
  }

  return { startDate, endDate };
};

// Helper function to build where clause
const buildWhereClause = (filters, startDate, endDate) => {
  const where = {
    createdAt: {
      gte: startDate,
      lte: endDate
    }
  };

  if (filters.productId) {
    where.productId = filters.productId;
  }

  if (filters.customerId) {
    where.customerId = filters.customerId;
  }

  if (filters.vanId) {
    where.challan = {
      vanId: filters.vanId
    };
  }

  if (filters.route) {
    if (where.customerId) {
      // If customerId is already set, we need to combine filters
      // For now, we'll filter by routeId in addition to customerId
      where.customer = {
        ...where.customer,
        routeId: parseInt(filters.route)
      };
    } else {
      where.customer = {
        routeId: parseInt(filters.route)
      };
    }
  }

  if (filters.orderType) {
    where.orderType = filters.orderType;
  }

  return where;
};

// Get weekly sales
const getWeeklySales = async (req, res) => {
  try {
    const { startDate, endDate, productId, customerId, vanId, route, orderType } = req.body;

    // Determine date range
    let dateRange;
    if (startDate && endDate) {
      dateRange = {
        startDate: new Date(startDate),
        endDate: new Date(endDate)
      };
      dateRange.startDate.setHours(0, 0, 0, 0);
      dateRange.endDate.setHours(23, 59, 59, 999);
    } else {
      dateRange = getDateRange('week');
    }

    const filters = { productId, customerId, vanId, route, orderType };
    const where = buildWhereClause(filters, dateRange.startDate, dateRange.endDate);

    // Fetch orders
    const orders = await prisma.order.findMany({
      where,
      include: {
        product: {
          select: {
            id: true,
            name: true,
            pricePerUnit: true
          }
        },
        customer: {
          select: {
            id: true,
            name: true,
            entityName: true,
            route: {
              select: {
                id: true,
                name: true
              }
            },
            area: true,
            outstandingDue: true
          }
        },
        challan: {
          include: {
            van: {
              select: {
                id: true,
                vanNumber: true,
                driverName: true
              }
            }
          }
        },
        payments: {
          select: {
            amountPaid: true
          }
        }
      },
      orderBy: {
        createdAt: 'asc'
      }
    });

    // Group by day for time series chart
    const dailySales = {};
    const productSales = {};
    const customerSales = {};
    const vanSales = {};

    orders.forEach(order => {
      const dateKey = order.createdAt.toISOString().split('T')[0];
      const dayName = new Date(order.createdAt).toLocaleDateString('en-US', { weekday: 'short' });

      // Daily sales
      if (!dailySales[dateKey]) {
        dailySales[dateKey] = {
          date: dateKey,
          dayName: dayName,
          totalAmount: 0,
          totalQuantity: 0,
          orderCount: 0,
          totalPayments: 0
        };
      }
      dailySales[dateKey].totalAmount += parseFloat(order.totalAmount);
      dailySales[dateKey].totalQuantity += order.quantityUnits;
      dailySales[dateKey].orderCount += 1;
      
      const orderPayments = order.payments.reduce((sum, p) => sum + parseFloat(p.amountPaid), 0);
      dailySales[dateKey].totalPayments += orderPayments;

      // Product sales
      const prodId = order.productId;
      if (!productSales[prodId]) {
        productSales[prodId] = {
          productId: prodId,
          productName: order.product.name,
          totalAmount: 0,
          totalQuantity: 0,
          orderCount: 0
        };
      }
      productSales[prodId].totalAmount += parseFloat(order.totalAmount);
      productSales[prodId].totalQuantity += order.quantityUnits;
      productSales[prodId].orderCount += 1;

      // Customer sales
      const custId = order.customerId;
      if (!customerSales[custId]) {
        customerSales[custId] = {
          customerId: custId,
          customerName: order.customer.name,
          entityName: order.customer.entityName,
          totalAmount: 0,
          totalQuantity: 0,
          orderCount: 0
        };
      }
      customerSales[custId].totalAmount += parseFloat(order.totalAmount);
      customerSales[custId].totalQuantity += order.quantityUnits;
      customerSales[custId].orderCount += 1;

      // Van sales (if challan exists)
      if (order.challan) {
        const vanId = order.challan.vanId;
        if (!vanSales[vanId]) {
          vanSales[vanId] = {
            vanId: vanId,
            vanNumber: order.challan.van.vanNumber,
            driverName: order.challan.van.driverName,
            totalAmount: 0,
            totalQuantity: 0,
            orderCount: 0
          };
        }
        vanSales[vanId].totalAmount += parseFloat(order.totalAmount);
        vanSales[vanId].totalQuantity += order.quantityUnits;
        vanSales[vanId].orderCount += 1;
      }
    });

    // Format daily sales for time series chart
    const dailySalesArray = Object.values(dailySales)
      .map(day => ({
        ...day,
        totalAmount: parseFloat(day.totalAmount.toFixed(2)),
        totalPayments: parseFloat(day.totalPayments.toFixed(2)),
        pendingCollection: parseFloat((day.totalAmount - day.totalPayments).toFixed(2))
      }))
      .sort((a, b) => new Date(a.date) - new Date(b.date));

    // Format product sales
    const productSalesArray = Object.values(productSales)
      .map(prod => ({
        ...prod,
        totalAmount: parseFloat(prod.totalAmount.toFixed(2)),
        averagePricePerUnit: parseFloat((prod.totalAmount / prod.totalQuantity).toFixed(2))
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount);

    // Format customer sales
    const customerSalesArray = Object.values(customerSales)
      .map(cust => ({
        ...cust,
        totalAmount: parseFloat(cust.totalAmount.toFixed(2))
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount);

    // Format van sales
    const vanSalesArray = Object.values(vanSales)
      .map(van => ({
        ...van,
        totalAmount: parseFloat(van.totalAmount.toFixed(2))
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount);

    // Calculate totals
    const grandTotal = orders.reduce((sum, order) => sum + parseFloat(order.totalAmount), 0);
    const totalPayments = orders.reduce((sum, order) => {
      return sum + order.payments.reduce((pSum, p) => pSum + parseFloat(p.amountPaid), 0);
    }, 0);
    const totalQuantity = orders.reduce((sum, order) => sum + order.quantityUnits, 0);

    res.json({
      success: true,
      data: {
        period: 'weekly',
        startDate: dateRange.startDate.toISOString().split('T')[0],
        endDate: dateRange.endDate.toISOString().split('T')[0],
        filters: {
          productId: productId || null,
          customerId: customerId || null,
          vanId: vanId || null,
          route: route || null
        },
        summary: {
          totalSales: parseFloat(grandTotal.toFixed(2)),
          totalPayments: parseFloat(totalPayments.toFixed(2)),
          pendingCollection: parseFloat((grandTotal - totalPayments).toFixed(2)),
          totalQuantity: totalQuantity,
          totalOrders: orders.length
        },
        charts: {
          dailySales: {
            type: 'line',
            data: dailySalesArray,
            labels: dailySalesArray.map(d => d.dayName),
            values: dailySalesArray.map(d => d.totalAmount)
          },
          productSales: {
            type: 'bar',
            data: productSalesArray,
            labels: productSalesArray.map(p => p.productName),
            values: productSalesArray.map(p => p.totalAmount)
          },
          customerSales: {
            type: 'bar',
            data: customerSalesArray,
            labels: customerSalesArray.map(c => c.entityName || c.customerName),
            values: customerSalesArray.map(c => c.totalAmount)
          },
          vanSales: {
            type: 'bar',
            data: vanSalesArray,
            labels: vanSalesArray.map(v => v.vanNumber),
            values: vanSalesArray.map(v => v.totalAmount)
          }
        },
        detailed: {
          dailySales: dailySalesArray,
          productSales: productSalesArray,
          customerSales: customerSalesArray,
          vanSales: vanSalesArray
        },
        orders: orders.map(order => ({
          id: order.id,
          customerId: order.customerId,
          productId: order.productId,
          quantityUnits: order.quantityUnits,
          pricePerUnit: parseFloat(order.pricePerUnit),
          totalAmount: parseFloat(order.totalAmount),
          orderType: order.orderType,
          orderGroupId: order.orderGroupId,
          status: order.status,
          challanId: order.challanId,
          createdAt: order.createdAt,
          updatedAt: order.updatedAt,
          product: order.product ? {
            ...order.product,
            pricePerUnit: parseFloat(order.product.pricePerUnit)
          } : null,
          customer: order.customer ? {
            ...order.customer,
            route: order.customer.route?.name || null,
            area: order.customer.area,
            outstandingDue: order.customer.outstandingDue ? parseFloat(order.customer.outstandingDue) : 0
          } : null,
          payments: order.payments ? order.payments.map(payment => ({
            id: payment.id,
            amountPaid: parseFloat(payment.amountPaid),
            datePaid: payment.datePaid,
            createdAt: payment.createdAt
          })) : [],
          challan: order.challan ? {
            id: order.challan.id,
            vanId: order.challan.vanId,
            van: order.challan.van
          } : null
        }))
      }
    });
  } catch (error) {
    console.error('Get weekly sales error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch weekly sales',
      error: error.message
    });
  }
};

// Get monthly sales
const getMonthlySales = async (req, res) => {
  try {
    const { startDate, endDate, productId, customerId, vanId, route, orderType } = req.body;

    // Determine date range
    let dateRange;
    if (startDate && endDate) {
      dateRange = {
        startDate: new Date(startDate),
        endDate: new Date(endDate)
      };
      dateRange.startDate.setHours(0, 0, 0, 0);
      dateRange.endDate.setHours(23, 59, 59, 999);
    } else {
      dateRange = getDateRange('month');
    }

    const filters = { productId, customerId, vanId, route, orderType };
    const where = buildWhereClause(filters, dateRange.startDate, dateRange.endDate);

    // Fetch orders
    const orders = await prisma.order.findMany({
      where,
      include: {
        product: {
          select: {
            id: true,
            name: true,
            pricePerUnit: true
          }
        },
        customer: {
          select: {
            id: true,
            name: true,
            entityName: true,
            route: {
              select: {
                id: true,
                name: true
              }
            },
            area: true,
            outstandingDue: true
          }
        },
        challan: {
          include: {
            van: {
              select: {
                id: true,
                vanNumber: true,
                driverName: true
              }
            }
          }
        },
        payments: {
          select: {
            amountPaid: true
          }
        }
      },
      orderBy: {
        createdAt: 'asc'
      }
    });

    // Group by week for time series chart
    const weeklySales = {};
    const productSales = {};
    const customerSales = {};
    const vanSales = {};

    orders.forEach(order => {
      const orderDate = new Date(order.createdAt);
      const weekStart = new Date(orderDate);
      const dayOfWeek = weekStart.getDay();
      const diff = weekStart.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1);
      weekStart.setDate(diff);
      weekStart.setHours(0, 0, 0, 0);
      const weekKey = weekStart.toISOString().split('T')[0];
      const weekLabel = `Week ${weekStart.getDate()}/${weekStart.getMonth() + 1}`;

      // Weekly sales
      if (!weeklySales[weekKey]) {
        weeklySales[weekKey] = {
          weekStart: weekKey,
          weekLabel: weekLabel,
          totalAmount: 0,
          totalQuantity: 0,
          orderCount: 0,
          totalPayments: 0
        };
      }
      weeklySales[weekKey].totalAmount += parseFloat(order.totalAmount);
      weeklySales[weekKey].totalQuantity += order.quantityUnits;
      weeklySales[weekKey].orderCount += 1;
      
      const orderPayments = order.payments.reduce((sum, p) => sum + parseFloat(p.amountPaid), 0);
      weeklySales[weekKey].totalPayments += orderPayments;

      // Product sales
      const prodId = order.productId;
      if (!productSales[prodId]) {
        productSales[prodId] = {
          productId: prodId,
          productName: order.product.name,
          totalAmount: 0,
          totalQuantity: 0,
          orderCount: 0
        };
      }
      productSales[prodId].totalAmount += parseFloat(order.totalAmount);
      productSales[prodId].totalQuantity += order.quantityUnits;
      productSales[prodId].orderCount += 1;

      // Customer sales
      const custId = order.customerId;
      if (!customerSales[custId]) {
        customerSales[custId] = {
          customerId: custId,
          customerName: order.customer.name,
          entityName: order.customer.entityName,
          totalAmount: 0,
          totalQuantity: 0,
          orderCount: 0
        };
      }
      customerSales[custId].totalAmount += parseFloat(order.totalAmount);
      customerSales[custId].totalQuantity += order.quantityUnits;
      customerSales[custId].orderCount += 1;

      // Van sales (if challan exists)
      if (order.challan) {
        const vanId = order.challan.vanId;
        if (!vanSales[vanId]) {
          vanSales[vanId] = {
            vanId: vanId,
            vanNumber: order.challan.van.vanNumber,
            driverName: order.challan.van.driverName,
            totalAmount: 0,
            totalQuantity: 0,
            orderCount: 0
          };
        }
        vanSales[vanId].totalAmount += parseFloat(order.totalAmount);
        vanSales[vanId].totalQuantity += order.quantityUnits;
        vanSales[vanId].orderCount += 1;
      }
    });

    // Format weekly sales for time series chart
    const weeklySalesArray = Object.values(weeklySales)
      .map(week => ({
        ...week,
        totalAmount: parseFloat(week.totalAmount.toFixed(2)),
        totalPayments: parseFloat(week.totalPayments.toFixed(2)),
        pendingCollection: parseFloat((week.totalAmount - week.totalPayments).toFixed(2))
      }))
      .sort((a, b) => new Date(a.weekStart) - new Date(b.weekStart));

    // Format product sales
    const productSalesArray = Object.values(productSales)
      .map(prod => ({
        ...prod,
        totalAmount: parseFloat(prod.totalAmount.toFixed(2)),
        averagePricePerUnit: parseFloat((prod.totalAmount / prod.totalQuantity).toFixed(2))
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount);

    // Format customer sales
    const customerSalesArray = Object.values(customerSales)
      .map(cust => ({
        ...cust,
        totalAmount: parseFloat(cust.totalAmount.toFixed(2))
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount);

    // Format van sales
    const vanSalesArray = Object.values(vanSales)
      .map(van => ({
        ...van,
        totalAmount: parseFloat(van.totalAmount.toFixed(2))
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount);

    // Calculate totals
    const grandTotal = orders.reduce((sum, order) => sum + parseFloat(order.totalAmount), 0);
    const totalPayments = orders.reduce((sum, order) => {
      return sum + order.payments.reduce((pSum, p) => pSum + parseFloat(p.amountPaid), 0);
    }, 0);
    const totalQuantity = orders.reduce((sum, order) => sum + order.quantityUnits, 0);

    res.json({
      success: true,
      data: {
        period: 'monthly',
        startDate: dateRange.startDate.toISOString().split('T')[0],
        endDate: dateRange.endDate.toISOString().split('T')[0],
        filters: {
          productId: productId || null,
          customerId: customerId || null,
          vanId: vanId || null,
          route: route || null
        },
        summary: {
          totalSales: parseFloat(grandTotal.toFixed(2)),
          totalPayments: parseFloat(totalPayments.toFixed(2)),
          pendingCollection: parseFloat((grandTotal - totalPayments).toFixed(2)),
          totalQuantity: totalQuantity,
          totalOrders: orders.length
        },
        charts: {
          weeklySales: {
            type: 'line',
            data: weeklySalesArray,
            labels: weeklySalesArray.map(w => w.weekLabel),
            values: weeklySalesArray.map(w => w.totalAmount)
          },
          productSales: {
            type: 'bar',
            data: productSalesArray,
            labels: productSalesArray.map(p => p.productName),
            values: productSalesArray.map(p => p.totalAmount)
          },
          customerSales: {
            type: 'bar',
            data: customerSalesArray,
            labels: customerSalesArray.map(c => c.entityName || c.customerName),
            values: customerSalesArray.map(c => c.totalAmount)
          },
          vanSales: {
            type: 'bar',
            data: vanSalesArray,
            labels: vanSalesArray.map(v => v.vanNumber),
            values: vanSalesArray.map(v => v.totalAmount)
          }
        },
        detailed: {
          weeklySales: weeklySalesArray,
          productSales: productSalesArray,
          customerSales: customerSalesArray,
          vanSales: vanSalesArray
        },
        orders: orders.map(order => ({
          id: order.id,
          customerId: order.customerId,
          productId: order.productId,
          quantityUnits: order.quantityUnits,
          pricePerUnit: parseFloat(order.pricePerUnit),
          totalAmount: parseFloat(order.totalAmount),
          orderType: order.orderType,
          orderGroupId: order.orderGroupId,
          status: order.status,
          challanId: order.challanId,
          createdAt: order.createdAt,
          updatedAt: order.updatedAt,
          product: order.product ? {
            ...order.product,
            pricePerUnit: parseFloat(order.product.pricePerUnit)
          } : null,
          customer: order.customer ? {
            ...order.customer,
            route: order.customer.route?.name || null,
            area: order.customer.area,
            outstandingDue: order.customer.outstandingDue ? parseFloat(order.customer.outstandingDue) : 0
          } : null,
          payments: order.payments ? order.payments.map(payment => ({
            id: payment.id,
            amountPaid: parseFloat(payment.amountPaid),
            datePaid: payment.datePaid,
            createdAt: payment.createdAt
          })) : [],
          challan: order.challan ? {
            id: order.challan.id,
            vanId: order.challan.vanId,
            van: order.challan.van
          } : null
        }))
      }
    });
  } catch (error) {
    console.error('Get monthly sales error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch monthly sales',
      error: error.message
    });
  }
};

module.exports = {
  getWeeklySales,
  getMonthlySales
};

