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
  full_name: string | null;
  email: string;
  phone: string;
  address: string | null;
  avatar_url: string | null;
  role: 'user' | 'admin';
  two_factor_enabled: boolean;
  totp_secret: string | null;
  backup_codes: string[] | null;
  design_preferences: DbDesignPreferences | null;
  is_disabled?: boolean;
  created_at: string;
  updated_at: string;
}

export interface CustomerWithStatus extends Omit<
  DbProfile,
  'totp_secret' | 'backup_codes'
> {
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
  user_id: string;
  full_name: string;
  email: string;
  phone: string;
  address: string;
  total_amount: number;
  discount_amount: number;
  coupon_code?: string;
  billing_address?: DbOrderAddress;
  shipping_address?: DbOrderAddress;
  status:
    | 'pending'
    | 'paid'
    | 'processing'
    | 'shipped'
    | 'delivered'
    | 'cancelled';
  customer_notes?: string;
  gift_message: string | null;
  payment_intent_id?: string;
  tracking_number?: string;
  invoice_pdf_url?: string;
  updated_at?: string;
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
  response_deadline: string | null;
  accepted_at: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
  product_id: string | null;
  payment_intent_id?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface DbProduct {
  id: string;
  name: string;
  slug: string;
  description: string;
  price: number;
  category: string;
  images: string[];
  stock: number;
  featured: boolean;
  is_bestseller: boolean;
  tags: string[];
  created_at: string;
  updated_at?: string;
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
  description: string | null;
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
  title: string;
  client_name: string;
  total_amount: number;
  status: string;
  created_at: string;
  updated_at: string;
  user_id: string;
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
  id: string;
  user_id: string | null;
  created_at: string;
  updated_at: string;
  metadata: Record<string, unknown> | null;
}

export interface DbAuditLog {
  id: string;
  user_id: string;
  action: string;
  table_name: string;
  record_id: string;
  old_data: unknown | null;
  new_data: unknown | null;
  created_at: string;
}

export interface DbEmailQueue {
  id: string;
  to_email: string;
  subject: string;
  body: string;
  status: 'pending' | 'sent' | 'failed';
  attempts: number;
  created_at: string;
  sent_at: string | null;
}

export interface DbCompanyConfig {
  id: string;
  key: string;
  value: string;
  created_at: string;
  updated_at: string;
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
