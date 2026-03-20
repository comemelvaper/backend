/**
 * Strips sensitive internal fields from API responses before sending to clients.
 */

export function sanitizeOrder(order: any): Record<string, unknown> {
  const { payment_intent_id, user_id, ...safe } = order;
  return safe as Record<string, unknown>;
}

export function sanitizeOrders(
  orders: any[],
): Record<string, unknown>[] {
  return orders.map(sanitizeOrder);
}

export function sanitizeBudget(
  budget: any,
): Record<string, unknown> {
  const { user_id, design_file_url, ...safe } = budget;
  return safe as Record<string, unknown>;
}

export function sanitizeBudgets(
  budgets: any[],
): Record<string, unknown>[] {
  return budgets.map(sanitizeBudget);
}

export function sanitizeProduct(
  product: any,
): Record<string, unknown> {
  const { stock, ...safe } = product;
  return { ...safe, inStock: typeof stock === 'number' ? stock > 0 : true } as Record<string, unknown>;
}

export function sanitizeProducts(
  products: any[],
): Record<string, unknown>[] {
  return products.map(sanitizeProduct);
}
