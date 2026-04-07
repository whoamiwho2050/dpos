// ---------------------------------------------------------------------------
// Marketplace Models
// Source: schema.js — marketplace_vendors, vendor_listings, vendor_offers,
//         offer_redemptions, consumer_users, consumer_wallet_txns,
//         referral_codes, referral_uses, wallet_accounts,
//         marketplace_sync_log
// ---------------------------------------------------------------------------

export interface MarketplaceVendor {
  id: number;
  /** 'standalone' or 'pos_linked' */
  vendor_type: string;
  tenant_id: number | null;
  business_name: string;
  slug: string;
  description: string | null;
  logo_url: string | null;
  cover_image_url: string | null;
  /** JSON-encoded array of cuisine tags */
  cuisine_tags: string | null;
  address: string | null;
  suburb: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  website: string | null;
  email: string;
  password_hash: string | null;
  status: string;
  approval_notes: string | null;
  approved_by: number | null;
  approved_at: string | null;
  stripe_account_id: string | null;
  commission_rate: number;
  plan: string;
  created_at: string;
  updated_at: string;
}

export interface VendorListing {
  id: number;
  vendor_id: number;
  tenant_id: number | null;
  title: string;
  description: string | null;
  /** Price in cents */
  price_cents: number;
  /** Original price in cents (for showing discount) */
  original_price_cents: number | null;
  image_url: string | null;
  category: string | null;
  /** JSON-encoded dietary tag array */
  dietary_tags: string | null;
  is_available: boolean;
  sort_order: number;
  /** 'manual' or 'pos_sync' */
  source: string;
  pos_menu_item_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface VendorOffer {
  id: number;
  vendor_id: number;
  title: string;
  description: string | null;
  /** e.g. 'percentage', 'fixed', 'bogo' */
  offer_type: string;
  value: number;
  min_spend_cents: number;
  max_uses_total: number | null;
  max_uses_per_consumer: number;
  valid_from: string | null;
  valid_until: string | null;
  /** JSON-encoded array of day numbers */
  days_of_week: string | null;
  time_from: string | null;
  time_until: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface OfferRedemption {
  id: number;
  offer_id: number;
  consumer_id: number;
  vendor_id: number;
  redemption_code: string;
  discount_cents: number;
  status: string;
  used_at: string | null;
  pos_order_id: string | null;
  created_at: string;
}

export interface ConsumerUser {
  id: number;
  email: string;
  password_hash: string;
  phone: string | null;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  wallet_balance_cents: number;
  total_points: number;
  preferred_suburb: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ConsumerWalletTxn {
  id: number;
  consumer_id: number;
  vendor_id: number | null;
  /** e.g. 'topup', 'payment', 'refund', 'reward' */
  type: string;
  amount_cents: number;
  balance_after_cents: number;
  reference_id: string | null;
  notes: string | null;
  created_at: string;
}

export interface WalletAccount {
  id: number;
  consumer_id: number;
  currency: string;
  balance_cents: number;
  created_at: string;
}

export interface ReferralCode {
  id: number;
  consumer_id: number;
  code: string;
  created_at: string;
}

export interface ReferralUse {
  id: number;
  referral_code_id: number;
  referred_consumer_id: number;
  created_at: string;
}

export interface MarketplaceSyncLog {
  id: number;
  vendor_id: number;
  tenant_id: number;
  sync_type: string;
  records_synced: number;
  errors: string | null;
  synced_at: string;
}
