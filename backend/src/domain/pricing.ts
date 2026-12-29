import {
  BUSINESS_RULES,
  type CouponDiscountType,
  type FaultSource,
  type SubstitutionAction
} from '../config/constants.js';
import {
  assertNonNegativePaise,
  assertPositiveInt,
  multiplyPaiseByQty
} from './money.js';

export interface PricableLine {
  lineId: string;
  unitPricePaise: number;
  weightGrams: number;
  quantity: number;
}

export interface DeliveryConfig {
  freeDeliveryThresholdPaise: number;
  deliveryFeePaise: number;
  bagWeightLimitGrams: number;
  maxOrderWeightGrams: number;
}

export const DEFAULT_DELIVERY_CONFIG: DeliveryConfig = {
  freeDeliveryThresholdPaise: BUSINESS_RULES.FREE_DELIVERY_THRESHOLD_PAISE,
  deliveryFeePaise: BUSINESS_RULES.DELIVERY_FEE_PAISE,
  bagWeightLimitGrams: BUSINESS_RULES.BAG_WEIGHT_LIMIT_GRAMS,
  maxOrderWeightGrams: BUSINESS_RULES.MAX_ORDER_WEIGHT_GRAMS
};

export interface CartTotals {
  subtotalPaise: number;
  deliveryFeePaise: number;
  freeDeliveryGapPaise: number;
  freeDeliveryUnlocked: boolean;
  totalWeightGrams: number;
  bagCount: number;
  maxOrderWeightExceeded: boolean;
  totalPaise: number;
}

export interface CouponSpec {
  code: string;
  discountType: CouponDiscountType;
  discountValue: number; // paise if FLAT, basis points (1000 = 10%) if PERCENT
  maxDiscountPaise: number | null;
  minSpendPaise: number;
  perUserLimit: number;
  expiresAtIso: string;
  isActive: boolean;
}

export interface CouponEvaluation {
  eligible: boolean;
  discountPaise: number;
  reason?: string;
}

export interface AllocatedDiscountLine {
  lineId: string;
  lineTotalPaise: number;
  allocatedDiscountPaise: number;
  netPaidPaise: number;
}

export function calculateDeliveryFee(
  subtotalPaise: number,
  config: DeliveryConfig = DEFAULT_DELIVERY_CONFIG
): { deliveryFeePaise: number; freeDeliveryGapPaise: number; freeDeliveryUnlocked: boolean } {
  assertNonNegativePaise(subtotalPaise, 'subtotalPaise');
  if (subtotalPaise === 0) {
    return {
      deliveryFeePaise: 0,
      freeDeliveryGapPaise: config.freeDeliveryThresholdPaise,
      freeDeliveryUnlocked: false
    };
  }
  if (subtotalPaise >= config.freeDeliveryThresholdPaise) {
    return {
      deliveryFeePaise: 0,
      freeDeliveryGapPaise: 0,
      freeDeliveryUnlocked: true
    };
  }
  return {
    deliveryFeePaise: config.deliveryFeePaise,
    freeDeliveryGapPaise: config.freeDeliveryThresholdPaise - subtotalPaise,
    freeDeliveryUnlocked: false
  };
}

export function calculateBagMetrics(
  totalWeightGrams: number,
  config: DeliveryConfig = DEFAULT_DELIVERY_CONFIG
): { bagCount: number; maxOrderWeightExceeded: boolean } {
  if (!Number.isSafeInteger(totalWeightGrams) || totalWeightGrams < 0) {
    throw new Error(`totalWeightGrams must be a non-negative integer, received ${totalWeightGrams}`);
  }
  if (totalWeightGrams === 0) {
    return { bagCount: 0, maxOrderWeightExceeded: false };
  }
  const bagCount = Math.ceil(totalWeightGrams / config.bagWeightLimitGrams);
  return {
    bagCount,
    maxOrderWeightExceeded: totalWeightGrams > config.maxOrderWeightGrams
  };
}

export function calculateCartTotals(
  lines: PricableLine[],
  config: DeliveryConfig = DEFAULT_DELIVERY_CONFIG
): CartTotals {
  let subtotalPaise = 0;
  let totalWeightGrams = 0;

  for (const line of lines) {
    subtotalPaise += multiplyPaiseByQty(line.unitPricePaise, line.quantity);
    if (!Number.isSafeInteger(line.weightGrams) || line.weightGrams <= 0) {
      throw new Error(`weightGrams must be positive integer, received ${line.weightGrams}`);
    }
    if (!Number.isSafeInteger(line.quantity) || line.quantity < 0) {
      throw new Error(`quantity must be non-negative integer, received ${line.quantity}`);
    }
    totalWeightGrams += line.weightGrams * line.quantity;
  }

  const delivery = calculateDeliveryFee(subtotalPaise, config);
  const bags = calculateBagMetrics(totalWeightGrams, config);

  return {
    subtotalPaise,
    deliveryFeePaise: delivery.deliveryFeePaise,
    freeDeliveryGapPaise: delivery.freeDeliveryGapPaise,
    freeDeliveryUnlocked: delivery.freeDeliveryUnlocked,
    totalWeightGrams,
    bagCount: bags.bagCount,
    maxOrderWeightExceeded: bags.maxOrderWeightExceeded,
    totalPaise: subtotalPaise + delivery.deliveryFeePaise
  };
}

export function evaluateCoupon(
  coupon: CouponSpec,
  subtotalPaise: number,
  userRedemptionCount: number,
  nowMs: number,
  alreadyHasCouponApplied = false
): CouponEvaluation {
  assertNonNegativePaise(subtotalPaise, 'subtotalPaise');

  if (alreadyHasCouponApplied) {
    return { eligible: false, discountPaise: 0, reason: 'COUPON_STACKING_NOT_ALLOWED' };
  }
  if (!coupon.isActive) {
    return { eligible: false, discountPaise: 0, reason: 'COUPON_INACTIVE' };
  }
  const expiresMs = Date.parse(coupon.expiresAtIso);
  if (!Number.isFinite(expiresMs) || nowMs >= expiresMs) {
    return { eligible: false, discountPaise: 0, reason: 'COUPON_EXPIRED' };
  }
  if (userRedemptionCount >= coupon.perUserLimit) {
    return { eligible: false, discountPaise: 0, reason: 'COUPON_USER_LIMIT_REACHED' };
  }
  if (subtotalPaise < coupon.minSpendPaise) {
    return { eligible: false, discountPaise: 0, reason: 'MIN_SPEND_NOT_MET' };
  }

  let rawDiscount = 0;
  if (coupon.discountType === 'FLAT') {
    rawDiscount = coupon.discountValue;
  } else {
    rawDiscount = Math.floor((subtotalPaise * coupon.discountValue) / 10000);
  }
  if (coupon.maxDiscountPaise !== null) {
    rawDiscount = Math.min(rawDiscount, coupon.maxDiscountPaise);
  }
  const discountPaise = Math.min(rawDiscount, subtotalPaise);

  return { eligible: true, discountPaise };
}

/**
 * Largest-remainder proportional coupon allocation in integer paise.
 * Guarantees sum(allocatedDiscountPaise) === totalDiscountPaise with zero drift.
 */
export function allocateCouponDiscount(
  lines: Array<{ lineId: string; lineTotalPaise: number }>,
  totalDiscountPaise: number
): AllocatedDiscountLine[] {
  assertNonNegativePaise(totalDiscountPaise, 'totalDiscountPaise');

  const subtotalPaise = lines.reduce((sum, line) => {
    return sum + assertNonNegativePaise(line.lineTotalPaise, 'lineTotalPaise');
  }, 0);

  if (totalDiscountPaise > subtotalPaise) {
    throw new Error(`Discount (${totalDiscountPaise}) cannot exceed subtotal (${subtotalPaise})`);
  }

  if (lines.length === 0 || subtotalPaise === 0 || totalDiscountPaise === 0) {
    return lines.map((line) => ({
      lineId: line.lineId,
      lineTotalPaise: line.lineTotalPaise,
      allocatedDiscountPaise: 0,
      netPaidPaise: line.lineTotalPaise
    }));
  }

  const working = lines.map((line) => {
    const numerator = BigInt(totalDiscountPaise) * BigInt(line.lineTotalPaise);
    const denom = BigInt(subtotalPaise);
    const floorVal = Number(numerator / denom);
    const remainder = Number(numerator % denom);
    return {
      lineId: line.lineId,
      lineTotalPaise: line.lineTotalPaise,
      floorVal,
      remainder,
      extra: 0
    };
  });

  const flooredSum = working.reduce((sum, item) => sum + item.floorVal, 0);
  const leftover = totalDiscountPaise - flooredSum;

  const sortedIndices = working
    .map((_, idx) => idx)
    .sort((a, b) => {
      const itemA = working[a]!;
      const itemB = working[b]!;
      if (itemB.remainder !== itemA.remainder) {
        return itemB.remainder - itemA.remainder;
      }
      return itemA.lineId.localeCompare(itemB.lineId);
    });

  for (let i = 0; i < leftover; i++) {
    const targetIdx = sortedIndices[i];
    if (targetIdx !== undefined) {
      working[targetIdx]!.extra = 1;
    }
  }

  return working.map((item) => {
    const allocatedDiscountPaise = item.floorVal + item.extra;
    return {
      lineId: item.lineId,
      lineTotalPaise: item.lineTotalPaise,
      allocatedDiscountPaise,
      netPaidPaise: item.lineTotalPaise - allocatedDiscountPaise
    };
  });
}

/**
 * Cumulative integer-paise partial refund guaranteeing exact net-paid sum across partial calls.
 */
export function calculateCumulativeRefund(input: {
  netPaidPaise: number;
  orderedQty: number;
  previouslyRefundedQty: number;
  previouslyRefundedPaise: number;
  refundQtyNow: number;
}): { refundPaise: number; newRefundedQty: number; newRefundedPaise: number } {
  assertNonNegativePaise(input.netPaidPaise, 'netPaidPaise');
  assertPositiveInt(input.orderedQty, 'orderedQty');
  assertPositiveInt(input.refundQtyNow, 'refundQtyNow');
  assertNonNegativePaise(input.previouslyRefundedPaise, 'previouslyRefundedPaise');

  const newRefundedQty = input.previouslyRefundedQty + input.refundQtyNow;
  if (newRefundedQty > input.orderedQty) {
    throw new Error(`Cannot refund ${newRefundedQty} units of line with orderedQty=${input.orderedQty}`);
  }

  const cumulativeTarget =
    newRefundedQty === input.orderedQty
      ? input.netPaidPaise
      : Math.floor((input.netPaidPaise * newRefundedQty) / input.orderedQty);

  const refundPaise = cumulativeTarget - input.previouslyRefundedPaise;
  if (refundPaise < 0) {
    throw new Error('Computed negative refund delta');
  }

  return {
    refundPaise,
    newRefundedQty,
    newRefundedPaise: cumulativeTarget
  };
}

/**
 * Delivery fee recalculation after partial/full refund based on fault source.
 */
export function recalculateDeliveryFeeAfterRefund(input: {
  originalDeliveryFeePaise: number;
  remainingActiveGrossSubtotalPaise: number;
  faultSource: FaultSource;
  config?: DeliveryConfig;
}): { newDeliveryFeePaise: number; deliveryFeeAdjustmentPaise: number } {
  const config = input.config ?? DEFAULT_DELIVERY_CONFIG;
  assertNonNegativePaise(input.originalDeliveryFeePaise, 'originalDeliveryFeePaise');
  assertNonNegativePaise(input.remainingActiveGrossSubtotalPaise, 'remainingActiveGrossSubtotalPaise');

  // If no active items remain, any charged delivery fee is refunded in full.
  if (input.remainingActiveGrossSubtotalPaise === 0) {
    return {
      newDeliveryFeePaise: 0,
      deliveryFeeAdjustmentPaise: -input.originalDeliveryFeePaise
    };
  }

  // Store-fault stock-out/reject/timeout preserves originally unlocked free delivery.
  if (input.faultSource === 'STORE') {
    return {
      newDeliveryFeePaise: input.originalDeliveryFeePaise,
      deliveryFeeAdjustmentPaise: 0
    };
  }

  // Customer-initiated partial cancel re-applies delivery fee if subtotal drops below threshold.
  if (
    input.originalDeliveryFeePaise === 0 &&
    input.remainingActiveGrossSubtotalPaise < config.freeDeliveryThresholdPaise
  ) {
    return {
      newDeliveryFeePaise: config.deliveryFeePaise,
      deliveryFeeAdjustmentPaise: config.deliveryFeePaise
    };
  }

  return {
    newDeliveryFeePaise: input.originalDeliveryFeePaise,
    deliveryFeeAdjustmentPaise: 0
  };
}

export function getMaxAllowedSubstituteUnitPaise(
  originalUnitPaise: number,
  maxIncreaseBps: number = BUSINESS_RULES.MAX_SUBSTITUTE_PRICE_INCREASE_BPS
): number {
  assertPositiveInt(originalUnitPaise, 'originalUnitPaise');
  return Math.floor((originalUnitPaise * (10000 + maxIncreaseBps)) / 10000);
}

export interface SubstitutionOutcome {
  status: 'ACCEPTED' | 'REJECTED' | 'TIMED_OUT';
  refundPaise: number;
  additionalChargePaise: number;
  replacedWithSubstitute: boolean;
  deliveryFeePreserved: boolean;
}

export function isSubstitutionExpired(expiresAtIso: string, nowMs: number): boolean {
  const expiresMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expiresMs)) {
    throw new Error(`Invalid expiresAtIso: ${expiresAtIso}`);
  }
  return nowMs >= expiresMs;
}

export function evaluateSubstitutionOutcome(input: {
  action: SubstitutionAction;
  originalUnitPaise: number;
  substituteUnitPaise: number;
  affectedQty: number;
  allocatedDiscountForAffectedPaise: number;
  maxIncreaseBps?: number;
}): SubstitutionOutcome {
  assertPositiveInt(input.originalUnitPaise, 'originalUnitPaise');
  assertPositiveInt(input.substituteUnitPaise, 'substituteUnitPaise');
  assertPositiveInt(input.affectedQty, 'affectedQty');
  assertNonNegativePaise(input.allocatedDiscountForAffectedPaise, 'allocatedDiscountForAffectedPaise');

  const origGross = multiplyPaiseByQty(input.originalUnitPaise, input.affectedQty);
  const subGross = multiplyPaiseByQty(input.substituteUnitPaise, input.affectedQty);
  if (input.allocatedDiscountForAffectedPaise > origGross) {
    throw new Error('Allocated discount exceeds original affected gross total');
  }
  const origNetPaid = origGross - input.allocatedDiscountForAffectedPaise;

  // Reject or timeout always refunds net paid and never charges extra (store fault).
  if (input.action === 'REJECT' || input.action === 'TIMEOUT') {
    return {
      status: input.action === 'REJECT' ? 'REJECTED' : 'TIMED_OUT',
      refundPaise: origNetPaid,
      additionalChargePaise: 0,
      replacedWithSubstitute: false,
      deliveryFeePreserved: true
    };
  }

  // ACCEPT cheaper substitute -> refund exact net difference (never more than paid).
  if (subGross < origGross) {
    const newNet = Math.max(0, subGross - input.allocatedDiscountForAffectedPaise);
    return {
      status: 'ACCEPTED',
      refundPaise: Math.max(0, origNetPaid - newNet),
      additionalChargePaise: 0,
      replacedWithSubstitute: true,
      deliveryFeePreserved: true
    };
  }

  // ACCEPT equal-priced substitute -> ₹0 adjustment.
  if (subGross === origGross) {
    return {
      status: 'ACCEPTED',
      refundPaise: 0,
      additionalChargePaise: 0,
      replacedWithSubstitute: true,
      deliveryFeePreserved: true
    };
  }

  // ACCEPT costlier substitute -> enforce +25% cap.
  const maxUnitPaise = getMaxAllowedSubstituteUnitPaise(
    input.originalUnitPaise,
    input.maxIncreaseBps ?? BUSINESS_RULES.MAX_SUBSTITUTE_PRICE_INCREASE_BPS
  );
  if (input.substituteUnitPaise > maxUnitPaise) {
    throw new Error(
      `SUBSTITUTE_PRICE_CAP_EXCEEDED: ${input.substituteUnitPaise} > ${maxUnitPaise}`
    );
  }

  return {
    status: 'ACCEPTED',
    refundPaise: 0,
    additionalChargePaise: subGross - origGross,
    replacedWithSubstitute: true,
    deliveryFeePreserved: true
  };
}
