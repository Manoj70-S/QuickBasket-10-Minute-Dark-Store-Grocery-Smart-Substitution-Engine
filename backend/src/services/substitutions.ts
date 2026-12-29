import type { AppDatabase } from '../db/database.js';
import type { ClockProvider } from '../domain/clock.js';
import type { OrderItemRow, OrderRow, SubstitutionRow } from '../db/mappers.js';
import { BUSINESS_RULES, type UserRole } from '../config/constants.js';
import {
  calculateCumulativeRefund,
  evaluateSubstitutionOutcome,
  isSubstitutionExpired
} from '../domain/pricing.js';
import { HttpError } from '../middleware/auth.js';
import type { EventHub } from '../realtime/eventHub.js';
import { getStoreConfig } from '../routes/cart.js';

function decrementBatchesFefo(db: AppDatabase, productId: number, qtyToDeduct: number): void {
  const batches = db.raw
    .prepare(
      `SELECT id, qty_available FROM inventory_batches
       WHERE product_id = ? AND qty_available > 0
       ORDER BY expires_at ASC, id ASC`
    )
    .all(productId) as unknown as Array<{ id: number; qty_available: number }>;

  let remaining = qtyToDeduct;
  for (const batch of batches) {
    if (remaining <= 0) break;
    const take = Math.min(batch.qty_available, remaining);
    db.raw
      .prepare('UPDATE inventory_batches SET qty_available = qty_available - ? WHERE id = ?')
      .run(take, batch.id);
    remaining -= take;
  }
}

export interface PendingEventToEmit {
  type: 'order.updated' | 'substitution.resolved';
  orderId: number;
  ownerUserId: number;
  data: Record<string, unknown>;
}

function finalizeSubstitutionRefundOrReplace(
  db: AppDatabase,
  clock: ClockProvider,
  sub: SubstitutionRow,
  order: OrderRow,
  item: OrderItemRow,
  action: 'ACCEPT' | 'REJECT' | 'TIMEOUT',
  nowIso: string
): {
  status: 'ACCEPTED' | 'REJECTED' | 'TIMED_OUT';
  refundPaise: number;
  additionalChargePaise: number;
  deliveryFeePreserved: boolean;
  events: PendingEventToEmit[];
} {
  const store = getStoreConfig(db);
  const activeQty = item.ordered_qty - item.refunded_qty;
  const affectedQty = Math.min(sub.affected_qty, activeQty);
  if (affectedQty <= 0) {
    throw new HttpError(409, 'ITEM_ALREADY_REFUNDED', 'Order item has no remaining active quantity');
  }

  const netPaidLine = item.unit_price_paise * item.ordered_qty - item.allocated_discount_paise;
  const refundShare = calculateCumulativeRefund({
    netPaidPaise: netPaidLine,
    orderedQty: item.ordered_qty,
    previouslyRefundedQty: item.refunded_qty,
    previouslyRefundedPaise: item.refunded_paise,
    refundQtyNow: affectedQty
  });
  const allocatedDiscountForAffected =
    sub.original_unit_paise * affectedQty - refundShare.refundPaise;

  const outcome = evaluateSubstitutionOutcome({
    action,
    originalUnitPaise: sub.original_unit_paise,
    substituteUnitPaise: sub.substitute_unit_paise,
    affectedQty,
    allocatedDiscountForAffectedPaise: Math.max(0, allocatedDiscountForAffected),
    maxIncreaseBps: BUSINESS_RULES.MAX_SUBSTITUTE_PRICE_INCREASE_BPS
  });

  if (outcome.replacedWithSubstitute) {
    const subProd = db.raw
      .prepare('SELECT id, name, weight_grams FROM products WHERE id = ? AND is_active = 1')
      .get(sub.substitute_product_id) as
      | { id: number; name: string; weight_grams: number }
      | undefined;

    if (!subProd) {
      throw new HttpError(409, 'SUBSTITUTE_UNAVAILABLE', 'Substitute product is no longer active');
    }

    const dec = db.raw
      .prepare(
        `UPDATE products
         SET stock_qty = stock_qty - ?, updated_at = ?
         WHERE id = ? AND is_active = 1 AND stock_qty >= ?`
      )
      .run(affectedQty, nowIso, subProd.id, affectedQty);

    if (dec.changes !== 1) {
      throw new HttpError(
        409,
        'SUBSTITUTE_OUT_OF_STOCK',
        `Substitute ${subProd.name} is now out of stock`
      );
    }
    decrementBatchesFefo(db, subProd.id, affectedQty);

    db.raw
      .prepare(
        `UPDATE order_items
         SET product_id = ?,
             product_name_snapshot = ?,
             unit_price_paise = ?,
             weight_grams = ?,
             picked_qty = ?,
             refunded_paise = refunded_paise + ?,
             line_status = 'SUBSTITUTED'
         WHERE id = ?`
      )
      .run(
        subProd.id,
        subProd.name,
        sub.substitute_unit_paise,
        subProd.weight_grams,
        affectedQty,
        outcome.refundPaise,
        item.id
      );

    if (outcome.refundPaise > 0) {
      db.raw
        .prepare(
          `INSERT INTO refund_ledger (
            order_id, order_item_id, reason, fault_source,
            amount_paise, delivery_fee_adjustment_paise, note, created_at
          ) VALUES (?, ?, 'SUB_CHEAPER_DELTA', 'STORE', ?, 0, ?, ?)`
        )
        .run(
          order.id,
          item.id,
          outcome.refundPaise,
          `Cheaper substitute accepted (${subProd.name}); exact difference refunded`,
          nowIso
        );
    }
  } else {
    const newLineStatus =
      refundShare.newRefundedQty === item.ordered_qty ? 'REFUNDED' : item.line_status;
    db.raw
      .prepare(
        `UPDATE order_items
         SET refunded_qty = ?, refunded_paise = ?, line_status = ?
         WHERE id = ?`
      )
      .run(refundShare.newRefundedQty, refundShare.newRefundedPaise, newLineStatus, item.id);

    const reason = outcome.status === 'TIMED_OUT' ? 'SUB_TIMED_OUT' : 'SUB_REJECTED';
    const note =
      outcome.status === 'TIMED_OUT'
        ? '2-minute substitution timer expired; item auto-refunded (no extra charge)'
        : 'Shopper rejected proposed substitute; item refunded';

    db.raw
      .prepare(
        `INSERT INTO refund_ledger (
          order_id, order_item_id, reason, fault_source,
          amount_paise, delivery_fee_adjustment_paise, note, created_at
        ) VALUES (?, ?, ?, 'STORE', ?, 0, ?, ?)`
      )
      .run(order.id, item.id, reason, outcome.refundPaise, note, nowIso);
  }

  db.raw
    .prepare(
      `UPDATE substitutions
       SET status = ?, resolved_at = ?
       WHERE id = ?`
    )
    .run(outcome.status, nowIso, sub.id);

  // Check remaining active gross subtotal to record preserved free delivery flag.
  const remainingGrossRow = db.raw
    .prepare(
      `SELECT COALESCE(SUM(unit_price_paise * (ordered_qty - refunded_qty)), 0) AS gross
       FROM order_items
       WHERE order_id = ?`
    )
    .get(order.id) as { gross: number };

  const shouldPreserveFee =
    order.delivery_fee_preserved === 1 ||
    (order.delivery_fee_paise === 0 &&
      remainingGrossRow.gross > 0 &&
      remainingGrossRow.gross < store.free_delivery_threshold_paise);

  const pendingRow = db.raw
    .prepare(
      `SELECT COUNT(*) AS cnt FROM substitutions
       WHERE order_id = ? AND status = 'PENDING'`
    )
    .get(order.id) as { cnt: number };

  const nextOrderStatus =
    pendingRow.cnt === 0 && order.status === 'SUBSTITUTION_PENDING' ? 'PICKING' : order.status;

  db.raw
    .prepare(
      `UPDATE orders
       SET status = ?,
           refunded_paise = refunded_paise + ?,
           additional_charged_paise = additional_charged_paise + ?,
           delivery_fee_preserved = ?,
           updated_at = ?
       WHERE id = ?`
    )
    .run(
      nextOrderStatus,
      outcome.refundPaise,
      outcome.additionalChargePaise,
      shouldPreserveFee ? 1 : 0,
      nowIso,
      order.id
    );

  const events: PendingEventToEmit[] = [
    {
      type: 'substitution.resolved',
      orderId: order.id,
      ownerUserId: order.user_id,
      data: {
        substitutionId: sub.id,
        status: outcome.status,
        refundPaise: outcome.refundPaise,
        additionalChargePaise: outcome.additionalChargePaise,
        deliveryFeePreserved: shouldPreserveFee
      }
    }
  ];

  if (nextOrderStatus !== order.status) {
    events.push({
      type: 'order.updated',
      orderId: order.id,
      ownerUserId: order.user_id,
      data: { status: nextOrderStatus }
    });
  }

  return {
    status: outcome.status,
    refundPaise: outcome.refundPaise,
    additionalChargePaise: outcome.additionalChargePaise,
    deliveryFeePreserved: shouldPreserveFee,
    events
  };
}

export function resolveSubstitutionById(
  db: AppDatabase,
  clock: ClockProvider,
  eventHub: EventHub,
  input: {
    orderId: number;
    substitutionId: number;
    action: 'ACCEPT' | 'REJECT';
    actorUserId: number;
    actorRole: UserRole;
  }
): {
  expiredAndAutoRefunded: boolean;
  status: 'ACCEPTED' | 'REJECTED' | 'TIMED_OUT';
  refundPaise: number;
  additionalChargePaise: number;
  deliveryFeePreserved: boolean;
} {
  let eventsToEmit: PendingEventToEmit[] = [];

  const outcome = db.runInTransaction(() => {
    const order = db.raw
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(input.orderId) as OrderRow | undefined;

    if (!order) {
      throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found');
    }
    if (input.actorRole === 'SHOPPER' && order.user_id !== input.actorUserId) {
      throw new HttpError(403, 'FORBIDDEN', 'You cannot respond to another shopper’s substitution');
    }

    const sub = db.raw
      .prepare('SELECT * FROM substitutions WHERE id = ? AND order_id = ?')
      .get(input.substitutionId, input.orderId) as SubstitutionRow | undefined;

    if (!sub) {
      throw new HttpError(404, 'SUBSTITUTION_NOT_FOUND', 'Substitution request not found');
    }
    if (sub.status !== 'PENDING') {
      throw new HttpError(
        409,
        'SUBSTITUTION_ALREADY_RESOLVED',
        `Substitution already resolved with status ${sub.status}`
      );
    }

    const item = db.raw
      .prepare('SELECT * FROM order_items WHERE id = ?')
      .get(sub.order_item_id) as OrderItemRow | undefined;
    if (!item) {
      throw new HttpError(404, 'ORDER_ITEM_NOT_FOUND', 'Order item missing');
    }

    const nowIso = clock.nowIso();
    const expired = isSubstitutionExpired(sub.expires_at, clock.nowMs());
    const resolved = finalizeSubstitutionRefundOrReplace(
      db,
      clock,
      sub,
      order,
      item,
      expired ? 'TIMEOUT' : input.action,
      nowIso
    );
    eventsToEmit = resolved.events;

    return {
      expiredAndAutoRefunded: expired,
      status: resolved.status,
      refundPaise: resolved.refundPaise,
      additionalChargePaise: resolved.additionalChargePaise,
      deliveryFeePreserved: resolved.deliveryFeePreserved
    };
  });

  const nowIso = clock.nowIso();
  for (const ev of eventsToEmit) {
    eventHub.emit({ ...ev, timestamp: nowIso });
  }

  return outcome;
}

export function sweepExpiredSubstitutions(
  db: AppDatabase,
  clock: ClockProvider,
  eventHub: EventHub
): number {
  const nowIso = clock.nowIso();
  const expiredSubs = db.raw
    .prepare(
      `SELECT id, order_id FROM substitutions
       WHERE status = 'PENDING' AND expires_at <= ?`
    )
    .all(nowIso) as unknown as Array<{ id: number; order_id: number }>;

  let resolvedCount = 0;

  for (const row of expiredSubs) {
    let eventsToEmit: PendingEventToEmit[] = [];
    const didResolve = db.runInTransaction(() => {
      const sub = db.raw
        .prepare('SELECT * FROM substitutions WHERE id = ?')
        .get(row.id) as SubstitutionRow | undefined;
      if (!sub || sub.status !== 'PENDING') {
        return false;
      }
      const order = db.raw
        .prepare('SELECT * FROM orders WHERE id = ?')
        .get(row.order_id) as OrderRow | undefined;
      const item = db.raw
        .prepare('SELECT * FROM order_items WHERE id = ?')
        .get(sub.order_item_id) as OrderItemRow | undefined;
      if (!order || !item) {
        return false;
      }
      const res = finalizeSubstitutionRefundOrReplace(
        db,
        clock,
        sub,
        order,
        item,
        'TIMEOUT',
        clock.nowIso()
      );
      eventsToEmit = res.events;
      return true;
    });

    if (didResolve) {
      resolvedCount += 1;
      for (const ev of eventsToEmit) {
        eventHub.emit({ ...ev, timestamp: clock.nowIso() });
      }
    }
  }

  return resolvedCount;
}
