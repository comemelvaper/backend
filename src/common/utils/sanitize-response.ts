/**
 * Strips sensitive internal fields from API responses before sending to clients.
 */

// Fields that should NEVER be sent to the frontend
const INTERNAL_ORDER_FIELDS = ['payment_intent_id', 'user_id'] as const;
const INTERNAL_BUDGET_FIELDS = ['user_id', 'design_file_url'] as const;

export function sanitizeOrder(order: Record<string, any>): Record<string, any> {
  const { payment_intent_id, user_id, ...safe } = order;
  return safe;
}

export function sanitizeOrders(
  orders: Record<string, any>[],
): Record<string, any>[] {
  return orders.map(sanitizeOrder);
}

export function sanitizeBudget(
  budget: Record<string, any>,
): Record<string, any> {
  const { user_id, design_file_url, ...safe } = budget;
  return safe;
}

export function sanitizeBudgets(
  budgets: Record<string, any>[],
): Record<string, any>[] {
  return budgets.map(sanitizeBudget);
}

export function sanitizeProduct(
  product: Record<string, any>,
): Record<string, any> {
  const { stock, ...safe } = product;
  return { ...safe, inStock: typeof stock === 'number' ? stock > 0 : true };
}

export function sanitizeProducts(
  products: Record<string, any>[],
): Record<string, any>[] {
  return products.map(sanitizeProduct);
}
