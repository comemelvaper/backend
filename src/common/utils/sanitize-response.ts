import {
  DbOrder,
  DbDesignProposal,
  DbProduct,
} from '../interfaces/database.interfaces';

/**
 * Strips sensitive internal fields from API responses before sending to clients.
 */

export type SanitizedOrder = Omit<DbOrder, 'payment_intent_id' | 'user_id'>;
export type SanitizedBudget = Omit<
  DbDesignProposal,
  'user_id' | 'design_file_url'
>;
export interface SanitizedProduct extends Omit<DbProduct, 'stock'> {
  inStock: boolean;
}

export function sanitizeOrder(order: DbOrder): SanitizedOrder {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { payment_intent_id: _, user_id: __, ...safe } = order;
  return safe;
}

export function sanitizeOrders(orders: DbOrder[]): SanitizedOrder[] {
  return orders.map(sanitizeOrder);
}

export function sanitizeBudget(budget: DbDesignProposal): SanitizedBudget {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { user_id: _, design_file_url: __, ...safe } = budget;
  return safe;
}

export function sanitizeBudgets(
  budgets: DbDesignProposal[],
): SanitizedBudget[] {
  return budgets.map(sanitizeBudget);
}

export function sanitizeProduct(product: DbProduct): SanitizedProduct {
  const { stock, ...safe } = product;
  return {
    ...safe,
    inStock: typeof stock === 'number' ? stock > 0 : true,
  };
}

export function sanitizeProducts(products: DbProduct[]): SanitizedProduct[] {
  return products.map(sanitizeProduct);
}
