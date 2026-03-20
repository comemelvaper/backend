/**
 * @interface DatabaseSchema
 * @description Representación fiel de las tablas en Supabase (snake_case).
 */

export interface DbProfile {
  id: string;
  full_name: string | null;
  phone: string | null;
  address: string | null;
  role: 'user' | 'admin';
  two_factor_enabled: boolean;
  totp_secret: string | null;
  backup_codes: string[] | null;
  created_at: string;
  updated_at: string;
}

export interface DbOrder {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  phone: string;
  address: string;
  total_amount: number;
  discount_amount: number;
  status:
    | 'pending'
    | 'paid'
    | 'processing'
    | 'shipped'
    | 'delivered'
    | 'cancelled';
  payment_intent_id?: string;
  tracking_number?: string;
  updated_at?: string;
  created_at: string;
}

export interface DbDesignProposal {
  id: string;
  user_id: string;
  title: string;
  description: string;
  status:
    | 'requested'
    | 'prepared'
    | 'accepted'
    | 'rejected'
    | 'in_progress'
    | 'completed';
  design_file_url: string | null;
  budget_url: string | null;
  created_at: string;
}

export interface DbProduct {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  images: string[];
  stock: number;
  created_at: string;
}

export interface DbOrderItem {
  id: string;
  order_id: string;
  product_id: string;
  quantity: number;
  unit_price: number;
  created_at: string;
}
