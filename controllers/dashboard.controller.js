const prisma = require('../utils/prisma');

// Get day name from date
// Note: Prisma DeliveryDay enum doesn't include Sunday, so we map Sunday to Monday
const getDayName = (date) => {
  const dayIndex = date.getDay(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Monday']; // Map Sunday (0) to Monday
  return days[dayIndex];
};

// Get dashboard statistics
const getDashboardStats = async (req, res) => {
  try {
    // Get date range from query params
    let startDate, endDate;
    if (req.query.startDate) {
      startDate = new Date(req.query.startDate);
      if (isNaN(startDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: 'Invalid start date format'
        });
      }
      startDate.setHours(0, 0, 0, 0);
    } else {
      startDate = new Date();
      startDate.setHours(0, 0, 0, 0);
    }

    if (req.query.endDate) {
      endDate = new Date(req.query.endDate);
      if (isNaN(endDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: 'Invalid end date format'
        });
      }
      endDate.setHours(23, 59, 59, 999);
    } else {
      // If only start date provided, use it as single date
      endDate = new Date(startDate);
      endDate.setHours(23, 59, 59, 999);
    }

    const today = startDate;
    const tomorrow = new Date(endDate);
    tomorrow.setDate(tomorrow.getDate() + 1);

    // Calculate date ranges for past days (relative to start date)
    const twoDaysBeforeStart = new Date(startDate);
    twoDaysBeforeStart.setDate(twoDaysBeforeStart.getDate() - 2);
    twoDaysBeforeStart.setHours(0, 0, 0, 0);

    const threeDaysBeforeStart = new Date(startDate);
    threeDaysBeforeStart.setDate(threeDaysBeforeStart.getDate() - 3);
    threeDaysBeforeStart.setHours(0, 0, 0, 0);

    // Get start date's day name
    const startDayName = getDayName(startDate);

    // Get total orders in date range
    const todayTotalOrders = await prisma.order.count({
      where: {
        createdAt: {
          gte: startDate,
          lte: endDate
        }
      }
    });

    // Get completed orders in date range
    const todayCompletedOrders = await prisma.order.count({
      where: {
        createdAt: {
          gte: startDate,
          lte: endDate
        },
        status: 'COMPLETED'
      }
    });

    // Get pending orders in date range
    const todayPendingOrders = await prisma.order.count({
      where: {
        createdAt: {
          gte: startDate,
          lte: endDate
        },
        status: 'PENDING'
      }
    });

    // Get pending orders of past 2 days (before start date)
    const pendingOrdersPast2Days = await prisma.order.count({
      where: {
        createdAt: {
          gte: twoDaysBeforeStart,
          lt: startDate
        },
        status: 'PENDING'
      }
    });

    // Get pending orders of past 3 days (before start date)
    const pendingOrdersPast3Days = await prisma.order.count({
      where: {
        createdAt: {
          gte: threeDaysBeforeStart,
          lt: startDate
        },
        status: 'PENDING'
      }
    });

    // Get customers with start date as delivery day (enum format: Monday, Tuesday, etc.)
    const customersWithTodayDeliveryDay = await prisma.customer.findMany({
      where: {
        deliveryDays: {
          some: {
            deliveryDay: startDayName
          }
        }
      },
      include: {
        deliveryDays: true
      }
    });

    const totalCustomersToday = customersWithTodayDeliveryDay.length;

    // Get customers who have placed orders in date range
    const customersWithOrdersToday = await prisma.order.findMany({
      where: {
        createdAt: {
          gte: startDate,
          lte: endDate
        }
      },
      select: {
        customerId: true
      },
      distinct: ['customerId']
    });

    const customerIdsWithOrdersToday = customersWithOrdersToday.map(o => o.customerId);
    
    // Filter customers with today as delivery day who have placed orders
    const customersWithOrders = customersWithTodayDeliveryDay.filter(c => 
      customerIdsWithOrdersToday.includes(c.id)
    );

    const customersWithOrdersCount = customersWithOrders.length;
    const customersWithoutOrdersCount = totalCustomersToday - customersWithOrdersCount;

    res.json({
      success: true,
      data: {
        todayTotalOrders,
        todayCompletedOrders,
        todayPendingOrders,
        pendingOrdersPast2Days,
        pendingOrdersPast3Days,
        totalCustomersToday,
        customersWithOrdersCount,
        customersWithoutOrdersCount
      }
    });
  } catch (error) {
    console.error('Get dashboard stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch dashboard statistics',
      error: error.message
    });
  }
};

module.exports = {
  getDashboardStats
};
