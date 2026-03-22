export class Coupon {
  id: string;
  code: string;
  discount_type: 'percentage' | 'fixed';
  discount_value: number;
  active: boolean;
  type: 'global' | 'category';
  category_id?: string;
  min_quantity?: number;
  expiry_date?: string;
  max_uses?: number;
  current_uses?: number;
  min_order_amount?: number;
  created_at?: string;
}
