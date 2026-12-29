import type { CouponDiscountType, OrderStatus } from '../config/constants.js';
import type { CouponSpec } from '../domain/pricing.js';

export interface StoreRow {
  id: number;
  code: string;
  name: string;
  free_delivery_threshold_paise: number;
  delivery_fee_paise: number;
  bag_weight_limit_grams: number;
  max_order_weight_grams: number;
}

export interface CouponRow {
  id: number;
  code: string;
  description: string;
  discount_type: CouponDiscountType;
  discount_value: number;
  max_discount_paise: number | null;
  min_spend_paise: number;
  per_user_limit: number;
  expires_at: string;
  is_active: number;
}

export interface OrderRow {
  id: number;
  user_id: number;
  dark_store_id: number;
  picker_id: number | null;
  status: OrderStatus;
  original_subtotal_paise: number;
  discount_paise: number;
  delivery_fee_paise: number;
  total_paid_paise: number;
  refunded_paise: number;
  additional_charged_paise: number;
  total_weight_grams: number;
  bag_count: number;
  coupon_code: string | null;
  delivery_fee_preserved: number;
  created_at: string;
  updated_at: string;
}

export interface OrderItemRow {
  id: number;
  order_id: number;
  product_id: number;
  product_name_snapshot: string;
  unit_price_paise: number;
  weight_grams: number;
  ordered_qty: number;
  picked_qty: number;
  refunded_qty: number;
  allocated_discount_paise: number;
  refunded_paise: number;
  line_status: string;
}

export interface RefundLedgerRow {
  id: number;
  order_id: number;
  order_item_id: number | null;
  reason: string;
  fault_source: 'STORE' | 'CUSTOMER';
  amount_paise: number;
  delivery_fee_adjustment_paise: number;
  note: string;
  created_at: string;
}

export interface SubstitutionRow {
  id: number;
  order_id: number;
  order_item_id: number;
  original_product_id: number;
  substitute_product_id: number;
  affected_qty: number;
  original_unit_paise: number;
  substitute_unit_paise: number;
  price_delta_paise: number;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'TIMED_OUT';
  expires_at: string;
  resolved_at: string | null;
}

export function mapSubstitution(
  row: SubstitutionRow & { original_name?: string; substitute_name?: string }
) {
  return {
    id: row.id,
    orderId: row.order_id,
    orderItemId: row.order_item_id,
    originalProductId: row.original_product_id,
    substituteProductId: row.substitute_product_id,
    originalProductName: row.original_name ?? null,
    substituteProductName: row.substitute_name ?? null,
    affectedQty: row.affected_qty,
    originalUnitPaise: row.original_unit_paise,
    substituteUnitPaise: row.substitute_unit_paise,
    priceDeltaPaise: row.price_delta_paise,
    status: row.status,
    expiresAt: row.expires_at,
    resolvedAt: row.resolved_at
  };
}

export function mapCouponToSpec(row: CouponRow): CouponSpec {
  return {
    code: row.code,
    discountType: row.discount_type,
    discountValue: row.discount_value,
    maxDiscountPaise: row.max_discount_paise,
    minSpendPaise: row.min_spend_paise,
    perUserLimit: row.per_user_limit,
    expiresAtIso: row.expires_at,
    isActive: row.is_active === 1
  };
}

export function mapOrderItem(row: OrderItemRow) {
  return {
    id: row.id,
    orderId: row.order_id,
    productId: row.product_id,
    productName: row.product_name_snapshot,
    unitPricePaise: row.unit_price_paise,
    weightGrams: row.weight_grams,
    orderedQty: row.ordered_qty,
    pickedQty: row.picked_qty,
    refundedQty: row.refunded_qty,
    allocatedDiscountPaise: row.allocated_discount_paise,
    netPaidPaise: row.unit_price_paise * row.ordered_qty - row.allocated_discount_paise,
    refundedPaise: row.refunded_paise,
    lineStatus: row.line_status
  };
}

export function mapRefundEntry(row: RefundLedgerRow) {
  return {
    id: row.id,
    orderId: row.order_id,
    orderItemId: row.order_item_id,
    reason: row.reason,
    faultSource: row.fault_source,
    amountPaise: row.amount_paise,
    deliveryFeeAdjustmentPaise: row.delivery_fee_adjustment_paise,
    note: row.note,
    createdAt: row.created_at
  };
}

export function mapOrderSummary(row: OrderRow) {
  return {
    id: row.id,
    userId: row.user_id,
    darkStoreId: row.dark_store_id,
    pickerId: row.picker_id,
    status: row.status,
    partiallyRefunded: row.refunded_paise > 0 && row.status !== 'CANCELLED',
    originalSubtotalPaise: row.original_subtotal_paise,
    discountPaise: row.discount_paise,
    deliveryFeePaise: row.delivery_fee_paise,
    totalPaidPaise: row.total_paid_paise,
    refundedPaise: row.refunded_paise,
    additionalChargedPaise: row.additional_charged_paise,
    netEffectivePaise: row.total_paid_paise - row.refunded_paise + row.additional_charged_paise,
    totalWeightGrams: row.total_weight_grams,
    bagCount: row.bag_count,
    couponCode: row.coupon_code,
    deliveryFeePreserved: row.delivery_fee_preserved === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
