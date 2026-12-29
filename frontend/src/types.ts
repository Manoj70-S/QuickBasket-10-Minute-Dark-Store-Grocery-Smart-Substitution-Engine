export type UserRole = 'SHOPPER' | 'PICKER' | 'ADMIN';

export type OrderStatus =
  | 'PLACED'
  | 'PICKING'
  | 'SUBSTITUTION_PENDING'
  | 'PACKED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface User {
  id: number;
  email: string;
  fullName: string;
  role: UserRole;
}

export interface DarkStoreConfig {
  code: string;
  name: string;
  freeDeliveryThresholdPaise: number;
  deliveryFeePaise: number;
  bagWeightLimitGrams: number;
  maxOrderWeightGrams: number;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  category: string;
  unitLabel: string;
  unitPricePaise: number;
  weightGrams: number;
  stockQty: number;
  maxQtyPerOrder: number;
  inStock: boolean;
  earliestExpiryAt: string | null;
}

export interface CartItem {
  productId: number;
  sku: string;
  name: string;
  category: string;
  unitLabel: string;
  unitPricePaise: number;
  weightGrams: number;
  stockQty: number;
  maxQtyPerOrder: number;
  quantity: number;
  lineTotalPaise: number;
  lineWeightGrams: number;
}

export interface AppliedCoupon {
  code: string;
  description: string;
  eligible: boolean;
  discountPaise: number;
  reason?: string;
}

export interface CartSummary {
  subtotalPaise: number;
  discountPaise: number;
  deliveryFeePaise: number;
  freeDeliveryGapPaise: number;
  freeDeliveryUnlocked: boolean;
  totalWeightGrams: number;
  bagCount: number;
  maxOrderWeightExceeded: boolean;
  totalPaise: number;
}

export interface CartResponse {
  cartId: number;
  thresholds: {
    freeDeliveryThresholdPaise: number;
    deliveryFeePaise: number;
    bagWeightLimitGrams: number;
    maxOrderWeightGrams: number;
  };
  coupon: AppliedCoupon | null;
  items: CartItem[];
  summary: CartSummary;
}

export interface OrderSummary {
  id: number;
  userId: number;
  darkStoreId: number;
  pickerId: number | null;
  status: OrderStatus;
  partiallyRefunded: boolean;
  originalSubtotalPaise: number;
  discountPaise: number;
  deliveryFeePaise: number;
  totalPaidPaise: number;
  refundedPaise: number;
  additionalChargedPaise: number;
  netEffectivePaise: number;
  totalWeightGrams: number;
  bagCount: number;
  couponCode: string | null;
  deliveryFeePreserved: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OrderItem {
  id: number;
  orderId: number;
  productId: number;
  productName: string;
  unitPricePaise: number;
  weightGrams: number;
  orderedQty: number;
  pickedQty: number;
  refundedQty: number;
  allocatedDiscountPaise: number;
  netPaidPaise: number;
  refundedPaise: number;
  lineStatus: string;
}

export interface RefundEntry {
  id: number;
  orderId: number;
  orderItemId: number | null;
  reason: string;
  faultSource: 'STORE' | 'CUSTOMER';
  amountPaise: number;
  deliveryFeeAdjustmentPaise: number;
  note: string;
  createdAt: string;
}

export interface SubstitutionProposal {
  id: number;
  orderId: number;
  orderItemId: number;
  originalProductId: number;
  substituteProductId: number;
  originalProductName: string | null;
  substituteProductName: string | null;
  affectedQty: number;
  originalUnitPaise: number;
  substituteUnitPaise: number;
  priceDeltaPaise: number;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'TIMED_OUT';
  expiresAt: string;
  resolvedAt: string | null;
}

export interface OrderDetailResponse {
  serverNowIso?: string;
  order: OrderSummary;
  items: OrderItem[];
  substitutions: SubstitutionProposal[];
  refunds: RefundEntry[];
}

export interface AdminProduct {
  id: number;
  sku: string;
  name: string;
  category: string;
  unitLabel: string;
  unitPricePaise: number;
  weightGrams: number;
  stockQty: number;
  maxQtyPerOrder: number;
  isActive: boolean;
  inStock: boolean;
  updatedAt: string;
}

export interface AdminCoupon {
  id: number;
  code: string;
  description: string;
  discountType: 'FLAT' | 'PERCENT';
  discountValue: number;
  maxDiscountPaise: number | null;
  minSpendPaise: number;
  perUserLimit: number;
  expiresAt: string;
  isActive: boolean;
  redemptions: number;
}

export interface AdminMetrics {
  generatedAt: string;
  orders: {
    total: number;
    grossPaidPaise: number;
    totalRefundedPaise: number;
    totalAdditionalChargedPaise: number;
    netRevenuePaise: number;
    preservedFreeDeliveryCount: number;
    byStatus: Record<string, number>;
  };
  substitutions: Record<string, number>;
  refundsByReason: Array<{
    reason: string;
    faultSource: 'STORE' | 'CUSTOMER';
    count: number;
    totalPaise: number;
  }>;
  lowStockProducts: Array<{
    id: number;
    sku: string;
    name: string;
    stockQty: number;
    unitPricePaise: number;
  }>;
}

export function formatRupees(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${sign}₹${rupees}.${rem}`;
}

export function formatWeight(grams: number): string {
  if (grams >= 1000) {
    return `${(grams / 1000).toFixed(2)} kg`;
  }
  return `${grams} g`;
}
