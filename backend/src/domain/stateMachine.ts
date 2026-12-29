import type { OrderStatus, UserRole } from '../config/constants.js';

interface TransitionRule {
  to: OrderStatus;
  allowedActors: Array<UserRole | 'SYSTEM'>;
}

const TRANSITION_MAP: Record<OrderStatus, TransitionRule[]> = {
  CART: [{ to: 'PLACED', allowedActors: ['SHOPPER'] }],
  PLACED: [
    { to: 'PICKING', allowedActors: ['PICKER', 'ADMIN'] },
    { to: 'CANCELLED', allowedActors: ['SHOPPER', 'ADMIN'] }
  ],
  PICKING: [
    { to: 'SUBSTITUTION_PENDING', allowedActors: ['PICKER'] },
    { to: 'PACKED', allowedActors: ['PICKER'] },
    { to: 'CANCELLED', allowedActors: ['SHOPPER', 'ADMIN'] }
  ],
  SUBSTITUTION_PENDING: [
    { to: 'PICKING', allowedActors: ['SHOPPER', 'SYSTEM', 'PICKER'] },
    { to: 'PACKED', allowedActors: ['SHOPPER', 'SYSTEM', 'PICKER'] },
    { to: 'CANCELLED', allowedActors: ['SHOPPER', 'ADMIN'] }
  ],
  PACKED: [{ to: 'OUT_FOR_DELIVERY', allowedActors: ['PICKER', 'ADMIN'] }],
  OUT_FOR_DELIVERY: [{ to: 'DELIVERED', allowedActors: ['PICKER', 'ADMIN'] }],
  DELIVERED: [],
  CANCELLED: []
};

export function canTransitionOrder(
  from: OrderStatus,
  to: OrderStatus,
  actor: UserRole | 'SYSTEM'
): boolean {
  const rules = TRANSITION_MAP[from];
  return rules.some((rule) => rule.to === to && rule.allowedActors.includes(actor));
}

export function assertOrderTransition(
  from: OrderStatus,
  to: OrderStatus,
  actor: UserRole | 'SYSTEM'
): void {
  if (!canTransitionOrder(from, to, actor)) {
    throw new Error(`INVALID_STATE_TRANSITION: ${actor} cannot move order from ${from} to ${to}`);
  }
}

export function getAllowedNextStates(
  from: OrderStatus,
  actor?: UserRole | 'SYSTEM'
): OrderStatus[] {
  const rules = TRANSITION_MAP[from];
  if (!actor) {
    return rules.map((r) => r.to);
  }
  return rules.filter((r) => r.allowedActors.includes(actor)).map((r) => r.to);
}
