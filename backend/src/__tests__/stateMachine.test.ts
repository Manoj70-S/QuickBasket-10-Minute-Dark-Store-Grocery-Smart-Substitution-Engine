import { describe, expect, it } from 'vitest';
import {
  assertOrderTransition,
  canTransitionOrder,
  getAllowedNextStates
} from '../domain/stateMachine.js';

describe('order state machine guards', () => {
  it('allows valid fulfillment transitions for authorized actors', () => {
    expect(canTransitionOrder('CART', 'PLACED', 'SHOPPER')).toBe(true);
    expect(canTransitionOrder('PLACED', 'PICKING', 'PICKER')).toBe(true);
    expect(canTransitionOrder('PICKING', 'SUBSTITUTION_PENDING', 'PICKER')).toBe(true);
    expect(canTransitionOrder('SUBSTITUTION_PENDING', 'PACKED', 'SYSTEM')).toBe(true);
    expect(canTransitionOrder('PACKED', 'OUT_FOR_DELIVERY', 'PICKER')).toBe(true);
    expect(canTransitionOrder('OUT_FOR_DELIVERY', 'DELIVERED', 'PICKER')).toBe(true);
    expect(canTransitionOrder('PICKING', 'CANCELLED', 'SHOPPER')).toBe(true);
  });

  it('blocks illegal jumps, post-PACKED cancellations, and unauthorized actors', () => {
    expect(canTransitionOrder('CART', 'PACKED', 'SHOPPER')).toBe(false);
    expect(canTransitionOrder('PLACED', 'DELIVERED', 'PICKER')).toBe(false);
    expect(canTransitionOrder('PACKED', 'CANCELLED', 'SHOPPER')).toBe(false);
    expect(canTransitionOrder('OUT_FOR_DELIVERY', 'CANCELLED', 'ADMIN')).toBe(false);
    expect(canTransitionOrder('DELIVERED', 'CANCELLED', 'ADMIN')).toBe(false);
    expect(canTransitionOrder('PLACED', 'PICKING', 'SHOPPER')).toBe(false);
    expect(() => assertOrderTransition('PACKED', 'CANCELLED', 'SHOPPER')).toThrow(
      /INVALID_STATE_TRANSITION/
    );
  });

  it('returns empty next states for terminal states', () => {
    expect(getAllowedNextStates('DELIVERED')).toEqual([]);
    expect(getAllowedNextStates('CANCELLED')).toEqual([]);
  });
});
