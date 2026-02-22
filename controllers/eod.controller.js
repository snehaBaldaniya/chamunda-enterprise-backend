const prisma = require('../utils/prisma');

// Get total expected cash to be collected from cashier
const getTotalExpectedCash = async (req, res) => {
  try {
    const date = req.body.date || new Date();
    
    // Set to start and end of day
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    // Get all orders for the day
    const orders = await prisma.order.findMany({
      where: {
        createdAt: {
          gte: startOfDay,
          lte: endOfDay
        }
      },
      include: {
        payments: {
          select: {
            amountPaid: true
          }
        }
      }
    });

    // Calculate total expected cash (totalAmount of all orders)
    const totalExpectedCash = orders.reduce((sum, order) => {
      return sum + parseFloat(order.totalAmount);
    }, 0);

    // Calculate total payments received
    const totalPaymentsReceived = orders.reduce((sum, order) => {
      const orderPayments = order.payments.reduce((paymentSum, payment) => {
        return paymentSum + parseFloat(payment.amountPaid);
      }, 0);
      return sum + orderPayments;
    }, 0);

    // Calculate pending collection
    const pendingCollection = totalExpectedCash - totalPaymentsReceived;

    res.json({
      success: true,
      data: {
        date: date.toISOString().split('T')[0],
        totalExpectedCash: parseFloat(totalExpectedCash.toFixed(2)),
        totalPaymentsReceived: parseFloat(totalPaymentsReceived.toFixed(2)),
        pendingCollection: parseFloat(pendingCollection.toFixed(2)),
        totalOrders: orders.length
      }
    });
  } catch (error) {
    console.error('Get total expected cash error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch total expected cash',
      error: error.message
    });
  }
};

// Get product-wise daily sales
const getProductWiseSales = async (req, res) => {
  try {
    const date = req.body.date || new Date();
    
    // Set to start and end of day
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    // Get all orders for the day with product details
    const orders = await prisma.order.findMany({
      where: {
        createdAt: {
          gte: startOfDay,
          lte: endOfDay
        }
      },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            qtyUnit: true,
            pricePerUnit: true
          }
        }
      }
    });

    // Group orders by product
    const productSales = {};
    
    orders.forEach(order => {
      const productId = order.productId;
      const productName = order.product.name;
      
      if (!productSales[productId]) {
        productSales[productId] = {
          productId: productId,
          productName: productName,
          totalQuantity: 0,
          totalAmount: 0,
          orderCount: 0,
          averagePricePerUnit: 0
        };
      }
      
      productSales[productId].totalQuantity += order.quantityUnits;
      productSales[productId].totalAmount += parseFloat(order.totalAmount);
      productSales[productId].orderCount += 1;
    });

    // Calculate average price per unit for each product
    const productWiseData = Object.values(productSales).map(product => ({
      productId: product.productId,
      productName: product.productName,
      totalQuantity: product.totalQuantity,
      totalAmount: parseFloat(product.totalAmount.toFixed(2)),
      orderCount: product.orderCount,
      averagePricePerUnit: parseFloat((product.totalAmount / product.totalQuantity).toFixed(2))
    }));

    // Sort by total amount descending
    productWiseData.sort((a, b) => b.totalAmount - a.totalAmount);

    res.json({
      success: true,
      data: {
        date: date.toISOString().split('T')[0],
        productWiseSales: productWiseData,
        totalProducts: productWiseData.length,
        grandTotalAmount: parseFloat(productWiseData.reduce((sum, p) => sum + p.totalAmount, 0).toFixed(2)),
        grandTotalQuantity: productWiseData.reduce((sum, p) => sum + p.totalQuantity, 0)
      }
    });
  } catch (error) {
    console.error('Get product-wise sales error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch product-wise sales',
      error: error.message
    });
  }
};

// Get customer-wise outstanding dues
const getCustomerWiseOutstanding = async (req, res) => {
  try {
    // Get all customers with their outstanding dues
    const customers = await prisma.customer.findMany({
      select: {
        id: true,
        name: true,
        entityName: true,
        phoneNumber: true,
        address: true,
        outstandingDue: true,
        createdAt: true,
        deliveryDays: {
          select: {
            deliveryDay: true
          }
        }
      },
      orderBy: {
        outstandingDue: 'desc'
      }
    });

    // Get order details for customers with outstanding dues
    const customersWithOrders = await Promise.all(
      customers.map(async (customer) => {
        // Get unpaid orders (orders with remaining due)
        const orders = await prisma.order.findMany({
          where: {
            customerId: customer.id
          },
          include: {
            product: {
              select: {
                id: true,
                name: true
              }
            },
            payments: {
              select: {
                amountPaid: true
              }
            }
          }
        });

        // Calculate order-wise outstanding
        const orderOutstanding = orders.map(order => {
          const totalPayments = order.payments.reduce((sum, payment) => {
            return sum + parseFloat(payment.amountPaid);
          }, 0);
          const remainingDue = parseFloat(order.totalAmount) - totalPayments;
          
          return {
            orderId: order.id,
            productName: order.product.name,
            orderDate: order.createdAt,
            totalAmount: parseFloat(order.totalAmount),
            totalPayments: parseFloat(totalPayments.toFixed(2)),
            remainingDue: parseFloat(remainingDue.toFixed(2))
          };
        }).filter(order => order.remainingDue > 0);

        return {
          customerId: customer.id,
          customerName: customer.name,
          entityName: customer.entityName,
          phoneNumber: customer.phoneNumber,
          address: customer.address,
          deliveryDays: customer.deliveryDays.map(dd => dd.deliveryDay),
          outstandingDue: parseFloat(customer.outstandingDue),
          totalUnpaidOrders: orderOutstanding.length,
          orders: orderOutstanding,
          createdAt: customer.createdAt
        };
      })
    );

    // Filter customers with outstanding dues > 0
    const customersWithDues = customersWithOrders.filter(customer => customer.outstandingDue > 0);

    // Calculate totals
    const totalOutstandingDues = customersWithDues.reduce((sum, customer) => {
      return sum + customer.outstandingDue;
    }, 0);

    res.json({
      success: true,
      data: {
        totalCustomersWithDues: customersWithDues.length,
        totalOutstandingDues: parseFloat(totalOutstandingDues.toFixed(2)),
        customers: customersWithDues.map(customer => ({
          customerId: customer.customerId,
          customerName: customer.customerName,
          entityName: customer.entityName,
          phoneNumber: customer.phoneNumber,
          address: customer.address,
          deliveryDays: customer.deliveryDays,
          outstandingDue: customer.outstandingDue,
          totalUnpaidOrders: customer.totalUnpaidOrders,
          orders: customer.orders
        }))
      }
    });
  } catch (error) {
    console.error('Get customer-wise outstanding error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch customer-wise outstanding',
      error: error.message
    });
  }
};

// Get all EOD summaries in one call
const getAllEODSummaries = async (req, res) => {
  try {
    const date = req.body.date || new Date();
    
    // Set to start and end of day
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    // Get all data in parallel
    const [orders, allCustomers] = await Promise.all([
      prisma.order.findMany({
        where: {
          createdAt: {
            gte: startOfDay,
            lte: endOfDay
          }
        },
        include: {
          product: {
            select: {
              id: true,
              name: true,
              qtyUnit: true,
              pricePerUnit: true
            }
          },
          payments: {
            select: {
              amountPaid: true
            }
          }
        }
      }),
      prisma.customer.findMany({
        select: {
          id: true,
          name: true,
          entityName: true,
          phoneNumber: true,
          address: true,
          outstandingDue: true,
          deliveryDays: {
            select: {
              deliveryDay: true
            }
          }
        }
      })
    ]);

    // Calculate total expected cash
    const totalExpectedCash = orders.reduce((sum, order) => {
      return sum + parseFloat(order.totalAmount);
    }, 0);

    const totalPaymentsReceived = orders.reduce((sum, order) => {
      const orderPayments = order.payments.reduce((paymentSum, payment) => {
        return paymentSum + parseFloat(payment.amountPaid);
      }, 0);
      return sum + orderPayments;
    }, 0);

    const pendingCollection = totalExpectedCash - totalPaymentsReceived;

    // Calculate product-wise sales
    const productSales = {};
    orders.forEach(order => {
      const productId = order.productId;
      const productName = order.product.name;
      
      if (!productSales[productId]) {
        productSales[productId] = {
          productId: productId,
          productName: productName,
          totalQuantity: 0,
          totalAmount: 0,
          orderCount: 0
        };
      }
      
      productSales[productId].totalQuantity += order.quantityUnits;
      productSales[productId].totalAmount += parseFloat(order.totalAmount);
      productSales[productId].orderCount += 1;
    });

    const productWiseData = Object.values(productSales).map(product => ({
      productId: product.productId,
      productName: product.productName,
      totalQuantity: product.totalQuantity,
      totalAmount: parseFloat(product.totalAmount.toFixed(2)),
      orderCount: product.orderCount,
      averagePricePerUnit: parseFloat((product.totalAmount / product.totalQuantity).toFixed(2))
    })).sort((a, b) => b.totalAmount - a.totalAmount);

    // Calculate customer-wise outstanding
    const customersWithDues = allCustomers
      .filter(customer => parseFloat(customer.outstandingDue) > 0)
      .map(customer => ({
        customerId: customer.id,
        customerName: customer.name,
        entityName: customer.entityName,
        phoneNumber: customer.phoneNumber,
        address: customer.address,
        deliveryDays: customer.deliveryDays.map(dd => dd.deliveryDay),
        outstandingDue: parseFloat(customer.outstandingDue)
      }))
      .sort((a, b) => b.outstandingDue - a.outstandingDue);

    const totalOutstandingDues = customersWithDues.reduce((sum, customer) => {
      return sum + customer.outstandingDue;
    }, 0);

    res.json({
      success: true,
      data: {
        date: date.toISOString().split('T')[0],
        totalExpectedCash: {
          totalExpectedCash: parseFloat(totalExpectedCash.toFixed(2)),
          totalPaymentsReceived: parseFloat(totalPaymentsReceived.toFixed(2)),
          pendingCollection: parseFloat(pendingCollection.toFixed(2)),
          totalOrders: orders.length
        },
        productWiseSales: {
          products: productWiseData,
          totalProducts: productWiseData.length,
          grandTotalAmount: parseFloat(productWiseData.reduce((sum, p) => sum + p.totalAmount, 0).toFixed(2)),
          grandTotalQuantity: productWiseData.reduce((sum, p) => sum + p.totalQuantity, 0)
        },
        customerWiseOutstanding: {
          totalCustomersWithDues: customersWithDues.length,
          totalOutstandingDues: parseFloat(totalOutstandingDues.toFixed(2)),
          customers: customersWithDues
        }
      }
    });
  } catch (error) {
    console.error('Get all EOD summaries error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch EOD summaries',
      error: error.message
    });
  }
};

module.exports = {
  getTotalExpectedCash,
  getProductWiseSales,
  getCustomerWiseOutstanding,
  getAllEODSummaries
};

