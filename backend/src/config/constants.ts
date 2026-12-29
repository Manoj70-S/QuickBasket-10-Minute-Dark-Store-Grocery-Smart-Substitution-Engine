export const BUSINESS_RULES = {
  DEFAULT_DARK_STORE_CODE: 'DS-01',
  FREE_DELIVERY_THRESHOLD_PAISE: 19900, // ₹199.00
  DELIVERY_FEE_PAISE: 2500, // ₹25.00
  BAG_WEIGHT_LIMIT_GRAMS: 5000, // 5.00 kg per bag
  MAX_ORDER_WEIGHT_GRAMS: 20000, // 20.00 kg hard order limit
  SUBSTITUTION_TIMEOUT_SECONDS: 120, // 2 minutes
  MAX_SUBSTITUTE_PRICE_INCREASE_BPS: 2500, // +25.00%
  SESSION_TTL_SECONDS: 60 * 60 * 24, // 24 hours
  MIN_PASSWORD_LENGTH: 8,
  MAX_PASSWORD_LENGTH: 128
} as const;

export const USER_ROLES = ['SHOPPER', 'PICKER', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ORDER_STATUSES = [
  'CART',
  'PLACED',
  'PICKING',
  'SUBSTITUTION_PENDING',
  'PACKED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED'
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type FaultSource = 'STORE' | 'CUSTOMER';
export type SubstitutionAction = 'ACCEPT' | 'REJECT' | 'TIMEOUT';
export type CouponDiscountType = 'FLAT' | 'PERCENT';
