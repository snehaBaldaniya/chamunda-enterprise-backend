const prisma = require('./prisma');

/**
 * Resolve unit price for a customer + product based on customer's pricingType.
 * - RETAIL: product.retailPrice if set, else fallback to legacy product.pricePerUnit
 * - WHOLESALE: product.wholesalePrice if set, else fallback to legacy product.pricePerUnit
 * - CUSTOM: CustomerProductPrice.pricePerUnit (required)
 *
 * Throws an Error if required pricing data is missing.
 */
async function resolveUnitPrice({ customerId, productId, tx = null }) {
  const db = tx || prisma;

  const [customer, product] = await Promise.all([
    db.customer.findUnique({
      where: { id: customerId },
      select: { id: true, pricingType: true, isActive: true }
    }),
    db.product.findUnique({
      where: { id: productId },
      select: { id: true, pricePerUnit: true, retailPrice: true, wholesalePrice: true }
    })
  ]);

  if (!customer) {
    throw new Error('Customer not found');
  }
  if (!customer.isActive) {
    throw new Error('Customer is inactive');
  }
  if (!product) {
    throw new Error('Product not found');
  }

  const legacy = product.pricePerUnit != null ? parseFloat(product.pricePerUnit) : null;
  const retail = product.retailPrice != null ? parseFloat(product.retailPrice) : null;
  const wholesale = product.wholesalePrice != null ? parseFloat(product.wholesalePrice) : null;

  if (customer.pricingType === 'CUSTOM') {
    const custom = await db.customerProductPrice.findUnique({
      where: { customerId_productId: { customerId, productId } },
      select: { pricePerUnit: true }
    });
    if (!custom || custom.pricePerUnit == null) {
      throw new Error('Custom price not defined for this customer and product');
    }
    return parseFloat(custom.pricePerUnit);
  }

  if (customer.pricingType === 'WHOLESALE') {
    const unit = wholesale ?? legacy;
    if (unit == null) {
      throw new Error('Wholesale price not set for this product');
    }
    return unit;
  }

  // Default RETAIL
  const unit = retail ?? legacy;
  if (unit == null) {
    throw new Error('Retail price not set for this product');
  }
  return unit;
}

module.exports = { resolveUnitPrice };

