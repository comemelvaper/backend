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
> & {
  profile?: { full_name: string | null; email: string };
};
export interface SanitizedProduct extends Omit<DbProduct, 'stock'> {
  inStock: boolean;
}

export function sanitizeOrder(order: DbOrder): SanitizedOrder {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { payment_intent_id: _1, user_id: _2, ...safe } = order;
  return safe;
}

export function sanitizeOrders(orders: DbOrder[]): SanitizedOrder[] {
  return orders.map(sanitizeOrder);
}

export function sanitizeBudget(
  budget: DbDesignProposal & {
    profiles?:
      | { full_name: string | null; email: string }[]
      | { full_name: string | null; email: string };
  },
): SanitizedBudget {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { user_id: _1, design_file_url: _2, profiles, ...safe } = budget;

  const sanitized: SanitizedBudget = { ...safe };

  if (profiles) {
    if (Array.isArray(profiles) && profiles.length > 0) {
      sanitized.profile = profiles[0];
    } else if (!Array.isArray(profiles)) {
      sanitized.profile = profiles as {
        full_name: string | null;
        email: string;
      };
    }
  }

  return sanitized;
}

export function sanitizeBudgets(
  budgets: (DbDesignProposal & {
    profiles?:
      | { full_name: string | null; email: string }[]
      | { full_name: string | null; email: string };
  })[],
): SanitizedBudget[] {
  return budgets.map((b) => sanitizeBudget(b));
}

export function sanitizeProduct(product: DbProduct): SanitizedProduct {
  const { stock, ...safe } = product;
  return {
    ...safe,
    images: Array.isArray(safe.images) ? safe.images : [],
    inStock: typeof stock === 'number' ? stock > 0 : true,
  };
}

export function sanitizeProducts(products: DbProduct[]): SanitizedProduct[] {
  return products.map(sanitizeProduct);
}
