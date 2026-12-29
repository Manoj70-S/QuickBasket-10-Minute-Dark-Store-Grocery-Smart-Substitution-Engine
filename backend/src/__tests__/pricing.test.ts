import { describe, expect, it } from 'vitest';
import {
  allocateCouponDiscount,
  calculateBagMetrics,
  calculateCartTotals,
  calculateCumulativeRefund,
  calculateDeliveryFee,
  evaluateCoupon,
  evaluateSubstitutionOutcome,
  getMaxAllowedSubstituteUnitPaise,
  isSubstitutionExpired,
  recalculateDeliveryFeeAfterRefund,
  type CouponSpec
} from '../domain/pricing.js';
import { formatRupees, multiplyPaiseByQty } from '../domain/money.js';
import { ManualClock } from '../domain/clock.js';

describe('money helpers (integer paise)', () => {
  it('formats paise accurately without float arithmetic', () => {
    expect(formatRupees(0)).toBe('₹0.00');
    expect(formatRupees(19900)).toBe('₹199.00');
    expect(formatRupees(19899)).toBe('₹198.99');
    expect(formatRupees(-2500)).toBe('-₹25.00');
  });

  it('rejects non-integer or negative amounts', () => {
    expect(() => multiplyPaiseByQty(19.99, 2)).toThrow();
    expect(() => multiplyPaiseByQty(100, -1)).toThrow();
  });
});

describe('free delivery threshold BVA (₹199.00 = 19900p)', () => {
  it('applies ₹25 fee at 19899p and unlocks free delivery at 19900p / 19901p', () => {
    expect(calculateDeliveryFee(0)).toEqual({
      deliveryFeePaise: 0,
      freeDeliveryGapPaise: 19900,
      freeDeliveryUnlocked: false
    });
    expect(calculateDeliveryFee(19899)).toEqual({
      deliveryFeePaise: 2500,
      freeDeliveryGapPaise: 1,
      freeDeliveryUnlocked: false
    });
    expect(calculateDeliveryFee(19900)).toEqual({
      deliveryFeePaise: 0,
      freeDeliveryGapPaise: 0,
      freeDeliveryUnlocked: true
    });
    expect(calculateDeliveryFee(19901)).toEqual({
      deliveryFeePaise: 0,
      freeDeliveryGapPaise: 0,
      freeDeliveryUnlocked: true
    });
  });
});

describe('bag split & max order weight BVA (5kg / 20kg)', () => {
  it('splits bags at exact 5000g boundary and flags orders strictly over 20000g', () => {
    expect(calculateBagMetrics(0)).toEqual({ bagCount: 0, maxOrderWeightExceeded: false });
    expect(calculateBagMetrics(4999)).toEqual({ bagCount: 1, maxOrderWeightExceeded: false });
    expect(calculateBagMetrics(5000)).toEqual({ bagCount: 1, maxOrderWeightExceeded: false });
    expect(calculateBagMetrics(5001)).toEqual({ bagCount: 2, maxOrderWeightExceeded: false });
    expect(calculateBagMetrics(20000)).toEqual({ bagCount: 4, maxOrderWeightExceeded: false });
    expect(calculateBagMetrics(20001)).toEqual({ bagCount: 5, maxOrderWeightExceeded: true });
  });

  it('computes cart totals across multiple lines', () => {
    const totals = calculateCartTotals([
      { lineId: '1', unitPricePaise: 6600, weightGrams: 1030, quantity: 2 },
      { lineId: '2', unitPricePaise: 6700, weightGrams: 3000, quantity: 1 }
    ]);
    expect(totals.subtotalPaise).toBe(19900);
    expect(totals.deliveryFeePaise).toBe(0);
    expect(totals.totalWeightGrams).toBe(5060);
    expect(totals.bagCount).toBe(2);
    expect(totals.totalPaise).toBe(19900);
  });
});

describe('coupon rules & zero-drift largest-remainder proration', () => {
  const baseCoupon: CouponSpec = {
    code: 'FRESH10',
    discountType: 'PERCENT',
    discountValue: 1000, // 10%
    maxDiscountPaise: 7500,
    minSpendPaise: 30000,
    perUserLimit: 1,
    expiresAtIso: '2027-01-01T00:00:00.000Z',
    isActive: true
  };

  it('enforces min-spend BVA, expiry, user cap, and no stacking', () => {
    const clock = new ManualClock('2026-12-24T12:00:00.000Z');
    expect(evaluateCoupon(baseCoupon, 29999, 0, clock.nowMs()).reason).toBe('MIN_SPEND_NOT_MET');
    expect(evaluateCoupon(baseCoupon, 30000, 0, clock.nowMs())).toEqual({
      eligible: true,
      discountPaise: 3000
    });
    expect(evaluateCoupon(baseCoupon, 100000, 0, clock.nowMs())).toEqual({
      eligible: true,
      discountPaise: 7500
    });
    expect(evaluateCoupon(baseCoupon, 30000, 1, clock.nowMs()).reason).toBe(
      'COUPON_USER_LIMIT_REACHED'
    );
    expect(evaluateCoupon(baseCoupon, 30000, 0, clock.nowMs(), true).reason).toBe(
      'COUPON_STACKING_NOT_ALLOWED'
    );

    clock.setIso('2027-01-01T00:00:00.000Z');
    expect(evaluateCoupon(baseCoupon, 30000, 0, clock.nowMs()).reason).toBe('COUPON_EXPIRED');
  });

  it('distributes odd paise remainders deterministically so sum equals total discount', () => {
    const allocated = allocateCouponDiscount(
      [
        { lineId: 'a', lineTotalPaise: 10000 },
        { lineId: 'b', lineTotalPaise: 10000 },
        { lineId: 'c', lineTotalPaise: 10000 }
      ],
      100
    );
    const totalAllocated = allocated.reduce((sum, l) => sum + l.allocatedDiscountPaise, 0);
    expect(totalAllocated).toBe(100);
    expect(allocated.map((l) => l.allocatedDiscountPaise)).toEqual([34, 33, 33]);
  });

  it('guarantees cumulative partial refunds sum exactly to net paid', () => {
    const r1 = calculateCumulativeRefund({
      netPaidPaise: 1000,
      orderedQty: 3,
      previouslyRefundedQty: 0,
      previouslyRefundedPaise: 0,
      refundQtyNow: 1
    });
    const r2 = calculateCumulativeRefund({
      netPaidPaise: 1000,
      orderedQty: 3,
      previouslyRefundedQty: r1.newRefundedQty,
      previouslyRefundedPaise: r1.newRefundedPaise,
      refundQtyNow: 1
    });
    const r3 = calculateCumulativeRefund({
      netPaidPaise: 1000,
      orderedQty: 3,
      previouslyRefundedQty: r2.newRefundedQty,
      previouslyRefundedPaise: r2.newRefundedPaise,
      refundQtyNow: 1
    });
    expect(r1.refundPaise + r2.refundPaise + r3.refundPaise).toBe(1000);
  });
});

describe('delivery fee recalculation after refund (store fault vs customer cancel)', () => {
  it('preserves free delivery on store-fault stock-out dropping below ₹199', () => {
    expect(
      recalculateDeliveryFeeAfterRefund({
        originalDeliveryFeePaise: 0,
        remainingActiveGrossSubtotalPaise: 17500,
        faultSource: 'STORE'
      })
    ).toEqual({ newDeliveryFeePaise: 0, deliveryFeeAdjustmentPaise: 0 });
  });

  it('re-applies ₹25 fee on customer partial cancel dropping below ₹199', () => {
    expect(
      recalculateDeliveryFeeAfterRefund({
        originalDeliveryFeePaise: 0,
        remainingActiveGrossSubtotalPaise: 17500,
        faultSource: 'CUSTOMER'
      })
    ).toEqual({ newDeliveryFeePaise: 2500, deliveryFeeAdjustmentPaise: 2500 });
  });

  it('refunds delivery fee when all items are cancelled/refunded', () => {
    expect(
      recalculateDeliveryFeeAfterRefund({
        originalDeliveryFeePaise: 2500,
        remainingActiveGrossSubtotalPaise: 0,
        faultSource: 'CUSTOMER'
      })
    ).toEqual({ newDeliveryFeePaise: 0, deliveryFeeAdjustmentPaise: -2500 });
  });
});

describe('substitution decision table (R1-R5) & 120s timer BVA', () => {
  it('R1: ACCEPT cheaper substitute refunds exact difference', () => {
    expect(
      evaluateSubstitutionOutcome({
        action: 'ACCEPT',
        originalUnitPaise: 6600,
        substituteUnitPaise: 5600,
        affectedQty: 1,
        allocatedDiscountForAffectedPaise: 0
      })
    ).toEqual({
      status: 'ACCEPTED',
      refundPaise: 1000,
      additionalChargePaise: 0,
      replacedWithSubstitute: true,
      deliveryFeePreserved: true
    });
  });

  it('R2: ACCEPT equal substitute has ₹0 adjustment', () => {
    expect(
      evaluateSubstitutionOutcome({
        action: 'ACCEPT',
        originalUnitPaise: 6600,
        substituteUnitPaise: 6600,
        affectedQty: 2,
        allocatedDiscountForAffectedPaise: 500
      })
    ).toEqual({
      status: 'ACCEPTED',
      refundPaise: 0,
      additionalChargePaise: 0,
      replacedWithSubstitute: true,
      deliveryFeePreserved: true
    });
  });

  it('R3: ACCEPT costlier substitute charges delta within +25% cap and rejects cap+1', () => {
    const cap = getMaxAllowedSubstituteUnitPaise(6600);
    expect(cap).toBe(8250);
    expect(
      evaluateSubstitutionOutcome({
        action: 'ACCEPT',
        originalUnitPaise: 6600,
        substituteUnitPaise: 8250,
        affectedQty: 1,
        allocatedDiscountForAffectedPaise: 0
      })
    ).toEqual({
      status: 'ACCEPTED',
      refundPaise: 0,
      additionalChargePaise: 1650,
      replacedWithSubstitute: true,
      deliveryFeePreserved: true
    });

    expect(() =>
      evaluateSubstitutionOutcome({
        action: 'ACCEPT',
        originalUnitPaise: 6600,
        substituteUnitPaise: 8251,
        affectedQty: 1,
        allocatedDiscountForAffectedPaise: 0
      })
    ).toThrow(/SUBSTITUTE_PRICE_CAP_EXCEEDED/);
  });

  it('R4 & R5: REJECT and TIMEOUT refund net paid and never charge extra', () => {
    expect(
      evaluateSubstitutionOutcome({
        action: 'REJECT',
        originalUnitPaise: 6600,
        substituteUnitPaise: 7800,
        affectedQty: 1,
        allocatedDiscountForAffectedPaise: 600
      })
    ).toEqual({
      status: 'REJECTED',
      refundPaise: 6000,
      additionalChargePaise: 0,
      replacedWithSubstitute: false,
      deliveryFeePreserved: true
    });

    expect(
      evaluateSubstitutionOutcome({
        action: 'TIMEOUT',
        originalUnitPaise: 6600,
        substituteUnitPaise: 7800,
        affectedQty: 1,
        allocatedDiscountForAffectedPaise: 600
      })
    ).toEqual({
      status: 'TIMED_OUT',
      refundPaise: 6000,
      additionalChargePaise: 0,
      replacedWithSubstitute: false,
      deliveryFeePreserved: true
    });
  });

  it('evaluates 119s / 120s / 121s timer boundaries deterministically via ManualClock', () => {
    const clock = new ManualClock('2026-12-24T12:00:00.000Z');
    const expiresAt = new Date(clock.nowMs() + 120 * 1000).toISOString();

    clock.advanceSeconds(119);
    expect(isSubstitutionExpired(expiresAt, clock.nowMs())).toBe(false);

    clock.advanceSeconds(1);
    expect(isSubstitutionExpired(expiresAt, clock.nowMs())).toBe(true);

    clock.advanceSeconds(1);
    expect(isSubstitutionExpired(expiresAt, clock.nowMs())).toBe(true);
  });

  it('rejects invalid domain inputs (defensive invariants)', () => {
    expect(() => new ManualClock('not-a-date')).toThrow();
    const clock = new ManualClock('2026-12-24T12:00:00.000Z');
    expect(() => clock.advanceSeconds(-5)).toThrow();
    expect(() => clock.setIso('bad-iso')).toThrow();
    expect(() => calculateBagMetrics(-1)).toThrow();
    expect(() =>
      calculateCartTotals([{ lineId: '1', unitPricePaise: 100, weightGrams: 0, quantity: 1 }])
    ).toThrow();
    expect(() =>
      calculateCartTotals([{ lineId: '1', unitPricePaise: 100, weightGrams: 100, quantity: -1 }])
    ).toThrow();
    expect(() =>
      allocateCouponDiscount([{ lineId: '1', lineTotalPaise: 500 }], 600)
    ).toThrow();
    expect(allocateCouponDiscount([], 0)).toEqual([]);
    expect(() =>
      calculateCumulativeRefund({
        netPaidPaise: 1000,
        orderedQty: 2,
        previouslyRefundedQty: 2,
        previouslyRefundedPaise: 1000,
        refundQtyNow: 1
      })
    ).toThrow();
    expect(() => isSubstitutionExpired('invalid', clock.nowMs())).toThrow();
    expect(() =>
      evaluateSubstitutionOutcome({
        action: 'ACCEPT',
        originalUnitPaise: 1000,
        substituteUnitPaise: 900,
        affectedQty: 1,
        allocatedDiscountForAffectedPaise: 1200
      })
    ).toThrow();
    expect(
      evaluateCoupon(
        {
          code: 'OFF',
          discountType: 'FLAT',
          discountValue: 500,
          maxDiscountPaise: null,
          minSpendPaise: 0,
          perUserLimit: 1,
          expiresAtIso: '2027-01-01T00:00:00.000Z',
          isActive: false
        },
        1000,
        0,
        clock.nowMs()
      ).reason
    ).toBe('COUPON_INACTIVE');
    expect(
      recalculateDeliveryFeeAfterRefund({
        originalDeliveryFeePaise: 2500,
        remainingActiveGrossSubtotalPaise: 10000,
        faultSource: 'CUSTOMER'
      })
    ).toEqual({ newDeliveryFeePaise: 2500, deliveryFeeAdjustmentPaise: 0 });
  });
});
