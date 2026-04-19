/**
 * @interface DatabaseSchema
 * @description Representación fiel de las tablas en Supabase (snake_case).
 * Basado en las migraciones hasta marzo de 2026.
 */

export interface DbDesignPreferences {
  style?: string;
  colors?: string[];
  referenceImages?: string[];
  comments?: string;
}

export interface DbProfile {
  id: string;
  full_name: string; // NOT NULL DEFAULT '' (20260330000000)
  email: string;
  phone: string;
  address: string | null;
  avatar_url: string | null;
  role: 'user' | 'admin';
  two_factor_enabled: boolean;
  totp_secret: string | null;
  backup_codes: string[] | null;
  design_preferences: DbDesignPreferences | null;
  is_disabled: boolean; // NOT NULL DEFAULT false (20260403100000)
  created_at: string;
  updated_at: string;
}

export interface CustomerWithStatus extends Omit<DbProfile, 'totp_secret' | 'backup_codes'> {
  email_confirmed: boolean;
}

export interface DbOrderAddress {
  street: string;
  city: string;
  postalCode: string;
  country: string;
}

export interface DbOrder {
  id: string;
  user_id: string | null; // nullable: guest checkout (user_id IS NULL)
  full_name: string;
  email: string;
  phone: string;
  address: string;
  total_amount: number;
  discount_amount: number; // NOT NULL DEFAULT 0 (20260402800000)
  coupon_code?: string;
  billing_address?: DbOrderAddress;
  shipping_address?: DbOrderAddress;
  status: 'pending' | 'paid' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
  customer_notes?: string;
  gift_message: string | null;
  payment_intent_id?: string;
  tracking_number?: string;
  invoice_pdf_url?: string;
  updated_at: string; // NOT NULL DEFAULT now() (20260330000000)
  created_at: string;
}

export interface DbDesignProposal {
  id: string;
  user_id: string | null;
  title: string;
  description: string;
  status:
    | 'requested'
    | 'reviewing'
    | 'prepared'
    | 'accepted'
    | 'rejected'
    | 'in_progress'
    | 'completed';
  design_file_url: string | null;
  budget_url: string | null;
  admin_pdf_url: string | null;
  client_pdf_url: string | null;
  final_price: number | null;
  admin_notes: string | null;
  proposed_details: Record<string, unknown> | null;
  phone: string | null;
  guest_email: string | null;
  guest_name: string | null;
  images_urls: string[] | null;
  response_deadline?: string | null;
  accepted_at?: string | null;
  rejected_at?: string | null;
  rejection_reason?: string | null;
  product_id?: string | null;
  payment_intent_id?: string | null;
  accept_token?: string | null;
  accept_token_expires_at?: string | null;
  // Added 20260419070000 — atomic consumption marker + legacy flag.
  accept_token_used_at?: string | null;
  legacy_admin_override?: boolean;
  type: 'guest' | 'register';
  created_at: string;
  updated_at?: string;
}

export interface DbProduct {
  id: string;
  name: string;
  slug: string;
  description: string; // NOT NULL DEFAULT '' (20260330000000)
  price: number;
  category: string;
  images: string[]; // NOT NULL DEFAULT '{}' (20260330000000)
  stock: number; // NOT NULL DEFAULT 0 (20260404050000)
  featured: boolean;
  is_bestseller: boolean;
  tags: string[]; // NOT NULL DEFAULT '{}' (20260404020000)
  created_at: string;
  updated_at: string; // NOT NULL DEFAULT now() (20260403000000)
  avg_rating?: number;
  review_count?: number;
}

export interface DbOrderItem {
  id: string;
  order_id: string;
  product_id: string;
  quantity: number;
  unit_price: number;
  created_at: string;
}

export interface DbCategory {
  id: string;
  name: string;
  slug: string;
  description: string; // NOT NULL DEFAULT '' (20260403000000)
  image_url: string | null;
  background_image_url: string | null;
  created_at: string;
}

export interface DbCoupon {
  id: string;
  code: string;
  discount_type: 'percentage' | 'fixed';
  discount_value: number;
  type: 'global' | 'category';
  category_id: string | null;
  min_quantity: number;
  min_order_amount: number | null;
  expiry_date: string | null;
  max_uses: number | null;
  current_uses: number;
  active: boolean;
  created_at: string;
}

export interface DbSiteConfig {
  key: string;
  value: string;
  updated_at: string;
}

export interface DbPromo {
  id: string;
  coupon_code: string | null;
  text_es: string;
  text_en: string;
  active: boolean;
  created_at: string;
}

export interface DbSpecialEvent {
  id: string;
  event_type: 'boda' | 'bautizo' | 'comunion';
  title: string;
  description: string | null;
  min_quantity: number;
  discount_percentage: number;
  photo_urls: string[];
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbNewsletterSubscriber {
  id: string;
  email: string;
  full_name: string | null;
  user_id: string | null;
  subscribed_at: string;
  unsubscribed_at: string | null;
  active: boolean;
  source: string;
}

export interface DbNewsletterCampaign {
  id: string;
  subject: string;
  html_content: string;
  signature: string | null;
  plain_text: string | null;
  status: 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed';
  scheduled_at: string | null;
  sent_at: string | null;
  total_recipients: number;
  total_sent: number;
  total_failed: number;
  created_at: string;
  updated_at: string;
}

export interface DbNewsletterSendLog {
  id: string;
  campaign_id: string;
  subscriber_id: string;
  status: 'sent' | 'failed' | 'pending' | 'bounced';
  sent_at: string | null;
  error_message: string | null;
  created_at: string;
}

export interface DbBlogPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  content: string;
  cover_image_url: string | null;
  author_id: string;
  published: boolean;
  published_at: string | null;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface DbPortfolioItem {
  id: string;
  title: string;
  description: string | null;
  image_url: string;
  category: string | null;
  source: 'instagram' | 'tiktok' | null;
  media_type: 'photo' | 'video';
  display_order: number;
  published: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbConversation {
  id: string;
  user_id: string;
  subject: string;
  status: 'open' | 'closed' | 'archived';
  created_at: string;
  updated_at: string;
}

export interface DbConversationMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_role: 'user' | 'admin';
  content: string;
  read: boolean;
  created_at: string;
}

export interface DbCustomRequest {
  id: string;
  user_id: string | null;
  guest_email: string | null;
  guest_name: string | null;
  guest_phone: string | null;
  description: string;
  images_urls: string[] | null;
  status: 'pending' | 'responded' | 'accepted' | 'rejected';
  admin_response: string | null;
  proposed_price: number | null;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbLoginAttempt {
  id: string;
  email: string;
  success: boolean;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface DbWorkEntry {
  id: string;
  client_name: string; // NOT NULL
  client_email: string | null;
  client_phone: string | null;
  is_registered: boolean;
  registered_user_id: string | null;
  title: string | null;
  description: string | null;
  materials_needed: string | null;
  materials_arrived: boolean; // NOT NULL DEFAULT false (20260402950000)
  materials_cost: number; // NOT NULL DEFAULT 0 (20260402950000)
  total_price: number; // NOT NULL DEFAULT 0 (20260402950000)
  is_paid: boolean; // NOT NULL DEFAULT false (20260402950000)
  payment_method: string | null;
  payment_date: string | null;
  delivery_method: string | null;
  delivery_date: string | null;
  tracking_number: string | null;
  is_delivered: boolean; // NOT NULL DEFAULT false (20260402950000)
  priority: 'low' | 'normal' | 'high' | 'urgent'; // NOT NULL (20260402950000)
  status:
    | 'pending'
    | 'in_progress'
    | 'waiting_materials'
    | 'production'
    | 'ready'
    | 'delivered'
    | 'cancelled'; // NOT NULL (20260402950000)
  is_completed: boolean; // NOT NULL DEFAULT false (20260402950000)
  completed_at: string | null;
  notes: string | null;
  created_at: string; // NOT NULL DEFAULT now() (20260402950000)
  updated_at: string; // NOT NULL DEFAULT now() (20260402950000)
}

export interface DbWorkEntryItem {
  id: string;
  work_entry_id: string;
  description: string;
  quantity: number;
  unit_price: number;
  total: number;
}

export interface DbChatSession {
  id: string; // text PK — session key from frontend
  user_id: string | null; // nullable UUID FK to auth.users (added 20260404060000)
  messages: unknown[]; // NOT NULL DEFAULT '[]' jsonb array (20260402950000)
  client_name: string | null;
  client_email: string | null;
  notified_admin: boolean; // NOT NULL DEFAULT false (20260402950000)
  created_at: string; // NOT NULL DEFAULT now() (20260402950000)
  last_activity: string; // NOT NULL DEFAULT now() (20260402950000)
}

export interface DbAuditLog {
  id: string;
  user_id: string | null; // nullable FK (20260319000001)
  action: string;
  entity_type: string; // was table_name — renamed in 20260319000001
  entity_id: string | null; // was record_id — nullable UUID
  old_data: unknown | null;
  new_data: unknown | null;
  created_at: string; // NOT NULL DEFAULT now() (20260403000000)
}

export interface DbEmailQueue {
  id: string;
  to_email: string;
  subject: string;
  html: string; // was `body` — actual DB column is `html` (20260319000002)
  status: 'pending' | 'sent' | 'failed' | 'cancelled';
  retry_count: number; // was `attempts` — actual DB column is `retry_count`; NOT NULL DEFAULT 0 (20260403000000)
  max_retries: number; // NOT NULL DEFAULT 3 (20260403000000)
  error: string | null; // DB column `error` for last error message
  next_retry_at: string | null;
  updated_at: string; // NOT NULL DEFAULT now() (20260403000000)
  created_at: string; // NOT NULL DEFAULT now() (20260403000000)
  sent_at: string | null;
}

// Singleton table (id=1 enforced by CHECK constraint). NOT a key-value store.
export interface DbCompanyConfig {
  id: number; // always 1 (singleton pattern)
  name: string; // NOT NULL DEFAULT 'Marta Subliarte' (20260403000000)
  address: string | null;
  cif: string | null;
  email: string | null;
  logo_url: string | null;
  updated_at: string; // NOT NULL DEFAULT now() (20260403000000)
}

export interface DbOutreachCompany {
  id: string;
  name: string;
  website: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  sector: string | null;
  notes: string | null;
  status: 'pending' | 'contacted' | 'replied' | 'rejected';
  created_at: string;
  updated_at: string;
}

export interface DbOutreachCampaign {
  id: string;
  name: string;
  subject: string;
  html_content: string;
  status: 'draft' | 'active' | 'paused' | 'completed';
  created_at: string;
  updated_at: string;
}

export interface DbOutreachCampaignLog {
  id: string;
  campaign_id: string;
  company_id: string;
  status: 'pending' | 'sent' | 'failed';
  sent_at: string | null;
  error_message: string | null;
  created_at: string;
}
