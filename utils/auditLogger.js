const prisma = require('./prisma');

/**
 * Log an audit event
 * @param {Object} options
 * @param {string} options.action - 'CREATE', 'UPDATE', or 'DELETE'
 * @param {string} options.entityType - Entity type (PRODUCT, CUSTOMER, ORDER, etc.)
 * @param {number} options.entityId - ID of the entity
 * @param {Object} options.user - User object with id, name, email
 * @param {Object} options.oldData - Previous data (for UPDATE/DELETE)
 * @param {Object} options.newData - New data (for CREATE/UPDATE)
 * @param {string} options.description - Optional description
 */
const logAudit = async ({
  action,
  entityType,
  entityId,
  user,
  oldData = null,
  newData = null,
  description = null
}) => {
  try {
    await prisma.auditLog.create({
      data: {
        action,
        entityType,
        entityId,
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        oldData: oldData ? JSON.stringify(oldData) : null,
        newData: newData ? JSON.stringify(newData) : null,
        description
      }
    });
  } catch (error) {
    // Don't throw error - audit logging should not break the main operation
    console.error('Failed to log audit:', error);
  }
};

module.exports = { logAudit };

