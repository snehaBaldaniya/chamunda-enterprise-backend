const prisma = require('../utils/prisma');
const { logAudit } = require('../utils/auditLogger');

// Create payment entry
const createPayment = async (req, res) => {
  try {
    const { orderId, cashAmount, upiAmount, datePaid } = req.body;
    
    // Default to 0 if not provided
    const cash = parseFloat(cashAmount || 0);
    const upi = parseFloat(upiAmount || 0);
    const paymentAmount = cash + upi;

    // Fetch order with customer details
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            entityName: true,
            outstandingDue: true
          }
        },
        product: {
          select: {
            id: true,
            name: true
          }
        },
        payments: {
          select: {
            id: true,
            amountPaid: true,
            datePaid: true
          }
        }
      }
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    const orderTotalAmount = parseFloat(order.totalAmount);
    const currentOutstandingDue = parseFloat(order.customer.outstandingDue);

    // Calculate total payments already made for this order
    const totalPaymentsMade = order.payments.reduce((sum, payment) => {
      return sum + parseFloat(payment.amountPaid);
    }, 0);

    const remainingOrderAmount = orderTotalAmount - totalPaymentsMade;

    // Validate payment amount (allow small floating point differences)
    const tolerance = 0.01; // Allow 1 paisa difference for floating point precision
    if (paymentAmount > remainingOrderAmount + tolerance) {
      return res.status(400).json({
        success: false,
        message: `Total payment amount (${paymentAmount.toFixed(2)}) cannot exceed remaining order amount (${remainingOrderAmount.toFixed(2)})`
      });
    }

    if (paymentAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Payment amount must be greater than 0. Please enter cash or UPI amount.'
      });
    }

    if (cash < 0 || upi < 0) {
      return res.status(400).json({
        success: false,
        message: 'Cash and UPI amounts cannot be negative'
      });
    }

    // Calculate remaining due for the order
    const remainingDue = orderTotalAmount - (totalPaymentsMade + paymentAmount);

    // Update customer's outstandingDue
    // Reduce outstandingDue by the amount paid
    const newOutstandingDue = Math.max(0, currentOutstandingDue - paymentAmount);

    // Determine payment method (if only one method used)
    let paymentMethod = null;
    if (cash > 0 && upi === 0) {
      paymentMethod = 'CASH';
    } else if (upi > 0 && cash === 0) {
      paymentMethod = 'UPI';
    }
    // If both methods used, paymentMethod remains null

    // Use transaction to ensure data consistency
    const result = await prisma.$transaction(async (tx) => {
      // Create payment entry
      const payment = await tx.payment.create({
        data: {
          orderId: orderId,
          amountPaid: paymentAmount,
          cashAmount: cash,
          upiAmount: upi,
          paymentMethod: paymentMethod,
          datePaid: datePaid || new Date()
        }
      });

      // Update customer's outstandingDue
      const updatedCustomer = await tx.customer.update({
        where: { id: order.customer.id },
        data: {
          outstandingDue: newOutstandingDue
        },
        select: {
          id: true,
          name: true,
          entityName: true,
          phoneNumber: true,
          outstandingDue: true
        }
      });

      // Fetch updated order with all payments
      const updatedOrder = await tx.order.findUnique({
        where: { id: orderId },
        include: {
          customer: {
            select: {
              id: true,
              name: true,
              entityName: true,
              phoneNumber: true,
              outstandingDue: true
            }
          },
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
              id: true,
              amountPaid: true,
              cashAmount: true,
              upiAmount: true,
              paymentMethod: true,
              datePaid: true,
              createdAt: true
            },
            orderBy: {
              datePaid: 'desc'
            }
          }
        }
      });

      return { payment, updatedCustomer, updatedOrder };
    });

    res.status(201).json({
      success: true,
      message: 'Payment recorded successfully',
      data: {
        payment: {
          id: result.payment.id,
          orderId: result.payment.orderId,
          amountPaid: parseFloat(result.payment.amountPaid),
          cashAmount: parseFloat(result.payment.cashAmount || 0),
          upiAmount: parseFloat(result.payment.upiAmount || 0),
          paymentMethod: result.payment.paymentMethod,
          datePaid: result.payment.datePaid,
          createdAt: result.payment.createdAt
        },
        order: {
          id: result.updatedOrder.id,
          totalAmount: parseFloat(result.updatedOrder.totalAmount),
          totalPayments: result.updatedOrder.payments.reduce((sum, p) => sum + parseFloat(p.amountPaid), 0),
          remainingDue: remainingDue,
          payments: result.updatedOrder.payments.map(p => ({
            id: p.id,
            amountPaid: parseFloat(p.amountPaid),
            cashAmount: parseFloat(p.cashAmount || 0),
            upiAmount: parseFloat(p.upiAmount || 0),
            paymentMethod: p.paymentMethod,
            datePaid: p.datePaid,
            createdAt: p.createdAt
          }))
        },
        customer: {
          id: result.updatedCustomer.id,
          name: result.updatedCustomer.name,
          entityName: result.updatedCustomer.entityName,
          phoneNumber: result.updatedCustomer.phoneNumber,
          previousOutstandingDue: currentOutstandingDue,
          newOutstandingDue: parseFloat(result.updatedCustomer.outstandingDue),
          outstandingDueChange: -paymentAmount
        }
      }
    });
  } catch (error) {
    console.error('Create payment error:', error);
    
    // Handle foreign key constraint errors
    if (error.code === 'P2003') {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to create payment',
      error: error.message
    });
  }
};

// Get all payments
const getAllPayments = async (req, res) => {
  try {
    const payments = await prisma.payment.findMany({
      include: {
        order: {
          include: {
            customer: {
              select: {
                id: true,
                name: true,
                entityName: true
              }
            },
            product: {
              select: {
                id: true,
                name: true
              }
            }
          }
        }
      },
      orderBy: {
        datePaid: 'desc'
      }
    });

    const formattedPayments = payments.map(payment => ({
      id: payment.id,
      orderId: payment.orderId,
      amountPaid: parseFloat(payment.amountPaid),
      cashAmount: parseFloat(payment.cashAmount || 0),
      upiAmount: parseFloat(payment.upiAmount || 0),
      paymentMethod: payment.paymentMethod,
      datePaid: payment.datePaid,
      createdAt: payment.createdAt,
      order: {
        id: payment.order.id,
        totalAmount: parseFloat(payment.order.totalAmount),
        customer: payment.order.customer,
        product: payment.order.product
      }
    }));

    res.json({
      success: true,
      data: formattedPayments,
      count: formattedPayments.length
    });
  } catch (error) {
    console.error('Get all payments error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch payments',
      error: error.message
    });
  }
};

// Get payment by ID
const getPaymentById = async (req, res) => {
  try {
    const { id } = req.params;
    const paymentId = parseInt(id);

    if (isNaN(paymentId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment ID'
      });
    }

    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        order: {
          include: {
            customer: {
              select: {
                id: true,
                name: true,
                entityName: true,
                phoneNumber: true,
                outstandingDue: true
              }
            },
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
                id: true,
                amountPaid: true,
                cashAmount: true,
                upiAmount: true,
                paymentMethod: true,
                datePaid: true,
                createdAt: true
              },
              orderBy: {
                datePaid: 'desc'
              }
            }
          }
        }
      }
    });

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Payment not found'
      });
    }

    const totalPayments = payment.order.payments.reduce((sum, p) => sum + parseFloat(p.amountPaid), 0);
    const remainingDue = parseFloat(payment.order.totalAmount) - totalPayments;

    res.json({
      success: true,
      data: {
        payment: {
          id: payment.id,
          orderId: payment.orderId,
          amountPaid: parseFloat(payment.amountPaid),
          cashAmount: parseFloat(payment.cashAmount || 0),
          upiAmount: parseFloat(payment.upiAmount || 0),
          paymentMethod: payment.paymentMethod,
          datePaid: payment.datePaid,
          createdAt: payment.createdAt,
          updatedAt: payment.updatedAt
        },
        order: {
          id: payment.order.id,
          totalAmount: parseFloat(payment.order.totalAmount),
          totalPayments: totalPayments,
          remainingDue: remainingDue,
          customer: payment.order.customer,
          product: payment.order.product,
          payments: payment.order.payments.map(p => ({
            id: p.id,
            amountPaid: parseFloat(p.amountPaid),
            cashAmount: parseFloat(p.cashAmount || 0),
            upiAmount: parseFloat(p.upiAmount || 0),
            paymentMethod: p.paymentMethod,
            datePaid: p.datePaid,
            createdAt: p.createdAt
          }))
        }
      }
    });
  } catch (error) {
    console.error('Get payment by ID error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch payment',
      error: error.message
    });
  }
};

// Update payment entry
const updatePayment = async (req, res) => {
  try {
    const { id } = req.params;
    const paymentId = parseInt(id);
    const { cashAmount, upiAmount, datePaid } = req.body;

    if (isNaN(paymentId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment ID'
      });
    }

    // Fetch existing payment with order details
    const existingPayment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        order: {
          include: {
            customer: {
              select: {
                id: true,
                name: true,
                entityName: true,
                outstandingDue: true
              }
            },
            payments: {
              where: {
                id: { not: paymentId }
              },
              select: {
                amountPaid: true
              }
            }
          }
        }
      }
    });

    if (!existingPayment) {
      return res.status(404).json({
        success: false,
        message: 'Payment not found'
      });
    }

    const cash = parseFloat(cashAmount || 0);
    const upi = parseFloat(upiAmount || 0);
    const newPaymentAmount = cash + upi;

    if (newPaymentAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Payment amount must be greater than 0'
      });
    }

    if (cash < 0 || upi < 0) {
      return res.status(400).json({
        success: false,
        message: 'Cash and UPI amounts cannot be negative'
      });
    }

    const order = existingPayment.order;
    const orderTotalAmount = parseFloat(order.totalAmount);
    const otherPaymentsTotal = order.payments.reduce((sum, p) => sum + parseFloat(p.amountPaid), 0);
    const remainingOrderAmount = orderTotalAmount - otherPaymentsTotal;

    if (newPaymentAmount > remainingOrderAmount) {
      return res.status(400).json({
        success: false,
        message: `Total payment amount (${newPaymentAmount}) cannot exceed remaining order amount (${remainingOrderAmount})`
      });
    }

    // Calculate difference in payment amount
    const oldPaymentAmount = parseFloat(existingPayment.amountPaid);
    const paymentDifference = newPaymentAmount - oldPaymentAmount;

    // Determine payment method
    let paymentMethod = null;
    if (cash > 0 && upi === 0) {
      paymentMethod = 'CASH';
    } else if (upi > 0 && cash === 0) {
      paymentMethod = 'UPI';
    }

    const currentOutstandingDue = parseFloat(order.customer.outstandingDue);
    const newOutstandingDue = Math.max(0, currentOutstandingDue - paymentDifference);

    // Use transaction to ensure data consistency
    const result = await prisma.$transaction(async (tx) => {
      // Update payment entry
      const payment = await tx.payment.update({
        where: { id: paymentId },
        data: {
          amountPaid: newPaymentAmount,
          cashAmount: cash,
          upiAmount: upi,
          paymentMethod: paymentMethod,
          datePaid: datePaid ? new Date(datePaid) : existingPayment.datePaid
        }
      });

      // Update customer's outstandingDue
      const updatedCustomer = await tx.customer.update({
        where: { id: order.customer.id },
        data: {
          outstandingDue: newOutstandingDue
        },
        select: {
          id: true,
          name: true,
          entityName: true,
          phoneNumber: true,
          outstandingDue: true
        }
      });

      // Fetch updated order
      const updatedOrder = await tx.order.findUnique({
        where: { id: order.id },
        include: {
          customer: {
            select: {
              id: true,
              name: true,
              entityName: true,
              phoneNumber: true,
              outstandingDue: true
            }
          },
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
              id: true,
              amountPaid: true,
              cashAmount: true,
              upiAmount: true,
              paymentMethod: true,
              datePaid: true,
              createdAt: true
            },
            orderBy: {
              datePaid: 'desc'
            }
          }
        }
      });

      return { payment, updatedCustomer, updatedOrder };
    });

    // Log audit
    await logAudit({
      action: 'UPDATE',
      entityType: 'PAYMENT',
      entityId: paymentId,
      user: req.user,
      oldData: existingPayment,
      newData: result.payment,
      description: `Payment #${paymentId} updated`
    });

    const totalPayments = result.updatedOrder.payments.reduce((sum, p) => sum + parseFloat(p.amountPaid), 0);
    const remainingDue = orderTotalAmount - totalPayments;

    res.json({
      success: true,
      message: 'Payment updated successfully',
      data: {
        payment: {
          id: result.payment.id,
          orderId: result.payment.orderId,
          amountPaid: parseFloat(result.payment.amountPaid),
          cashAmount: parseFloat(result.payment.cashAmount || 0),
          upiAmount: parseFloat(result.payment.upiAmount || 0),
          paymentMethod: result.payment.paymentMethod,
          datePaid: result.payment.datePaid,
          createdAt: result.payment.createdAt,
          updatedAt: result.payment.updatedAt
        },
        order: {
          id: result.updatedOrder.id,
          totalAmount: parseFloat(result.updatedOrder.totalAmount),
          totalPayments: totalPayments,
          remainingDue: remainingDue,
          payments: result.updatedOrder.payments.map(p => ({
            id: p.id,
            amountPaid: parseFloat(p.amountPaid),
            cashAmount: parseFloat(p.cashAmount || 0),
            upiAmount: parseFloat(p.upiAmount || 0),
            paymentMethod: p.paymentMethod,
            datePaid: p.datePaid,
            createdAt: p.createdAt
          }))
        },
        customer: {
          id: result.updatedCustomer.id,
          name: result.updatedCustomer.name,
          entityName: result.updatedCustomer.entityName,
          phoneNumber: result.updatedCustomer.phoneNumber,
          previousOutstandingDue: currentOutstandingDue,
          newOutstandingDue: parseFloat(result.updatedCustomer.outstandingDue),
          outstandingDueChange: -paymentDifference
        }
      }
    });
  } catch (error) {
    console.error('Update payment error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update payment',
      error: error.message
    });
  }
};

module.exports = {
  createPayment,
  getAllPayments,
  getPaymentById,
  updatePayment
};

