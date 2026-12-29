import { Router } from 'express';
import { z } from 'zod';
import type { AppDatabase } from '../db/database.js';
import {
  mapCouponToSpec,
  mapOrderItem,
  mapOrderSummary,
  mapRefundEntry,
  mapSubstitution,
  type CouponRow,
  type OrderItemRow,
  type OrderRow,
  type RefundLedgerRow,
  type SubstitutionRow
} from '../db/mappers.js';
import type { ClockProvider } from '../domain/clock.js';
import {
  allocateCouponDiscount,
  calculateCartTotals,
  calculateCumulativeRefund,
  evaluateCoupon,
  recalculateDeliveryFeeAfterRefund,
  type DeliveryConfig
} from '../domain/pricing.js';
import { canTransitionOrder } from '../domain/stateMachine.js';
import { createAuthMiddleware, HttpError, requireRole } from '../middleware/auth.js';
import {
  extractRequiredIdempotencyKey,
  getStoredIdempotentResponse,
  saveIdempotentResponse
} from '../middleware/idempotency.js';
import type { EventHub } from '../realtime/eventHub.js';
import {
  resolveSubstitutionById,
  sweepExpiredSubstitutions
} from '../services/substitutions.js';
import { getStoreConfig, getUserCouponRedemptionCount } from './cart.js';

const cancelOrderSchema = z
  .object({
    items: z
      .array(
        z.object({
          orderItemId: z.number().int().positive(),
          quantity: z.number().int().positive()
        })
      )
      .min(1)
      .optional(),
    confirmDeliveryFeeReapply: z.boolean().optional()
  })
  .optional();

const respondSubstitutionSchema = z.object({
  action: z.enum(['ACCEPT', 'REJECT'])
});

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

function restoreBatchStock(db: AppDatabase, productId: number, qtyToRestore: number): void {
  const batch = db.raw
    .prepare(
      `SELECT id FROM inventory_batches
       WHERE product_id = ?
       ORDER BY expires_at DESC, id DESC
       LIMIT 1`
    )
    .get(productId) as { id: number } | undefined;

  if (batch) {
    db.raw
      .prepare('UPDATE inventory_batches SET qty_available = qty_available + ? WHERE id = ?')
      .run(qtyToRestore, batch.id);
  }
}

export function loadOrderDetail(db: AppDatabase, orderId: number, clock?: ClockProvider) {
  const orderRow = db.raw
    .prepare('SELECT * FROM orders WHERE id = ?')
    .get(orderId) as OrderRow | undefined;
  if (!orderRow) {
    return null;
  }

  const itemRows = db.raw
    .prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC')
    .all(orderId) as unknown as OrderItemRow[];

  const refundRows = db.raw
    .prepare('SELECT * FROM refund_ledger WHERE order_id = ? ORDER BY id ASC')
    .all(orderId) as unknown as RefundLedgerRow[];

  const subRows = db.raw
    .prepare(
      `SELECT s.*,
              op.name AS original_name,
              sp.name AS substitute_name
       FROM substitutions s
       LEFT JOIN products op ON op.id = s.original_product_id
       LEFT JOIN products sp ON sp.id = s.substitute_product_id
       WHERE s.order_id = ?
       ORDER BY s.id DESC`
    )
    .all(orderId) as unknown as Array<
    SubstitutionRow & { original_name?: string; substitute_name?: string }
  >;

  return {
    serverNowIso: clock ? clock.nowIso() : new Date().toISOString(),
    order: mapOrderSummary(orderRow),
    items: itemRows.map(mapOrderItem),
    substitutions: subRows.map(mapSubstitution),
    refunds: refundRows.map(mapRefundEntry)
  };
}

export function createOrdersRouter(
  db: AppDatabase,
  clock: ClockProvider,
  eventHub: EventHub
): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db, clock);

  router.use(requireAuth);

  router.post('/checkout', requireRole('SHOPPER'), (req, res, next) => {
    try {
      const idempotencyKey = extractRequiredIdempotencyKey(req);
      const userId = req.user!.id;

      const result = db.runInTransaction(() => {
        const cached = getStoredIdempotentResponse(db, 'CHECKOUT', userId, idempotencyKey);
        if (cached) {
          return cached;
        }

        const store = getStoreConfig(db);
        const config: DeliveryConfig = {
          freeDeliveryThresholdPaise: store.free_delivery_threshold_paise,
          deliveryFeePaise: store.delivery_fee_paise,
          bagWeightLimitGrams: store.bag_weight_limit_grams,
          maxOrderWeightGrams: store.max_order_weight_grams
        };

        const cart = db.raw
          .prepare('SELECT id, coupon_code FROM carts WHERE user_id = ?')
          .get(userId) as { id: number; coupon_code: string | null } | undefined;

        if (!cart) {
          throw new HttpError(400, 'EMPTY_CART', 'Your cart is empty');
        }

        const cartLines = db.raw
          .prepare(
            `SELECT ci.product_id, ci.quantity, p.name, p.unit_price_paise,
                    p.weight_grams, p.stock_qty, p.is_active
             FROM cart_items ci
             JOIN products p ON p.id = ci.product_id
             WHERE ci.cart_id = ?
             ORDER BY ci.product_id ASC`
          )
          .all(cart.id) as unknown as Array<{
          product_id: number;
          quantity: number;
          name: string;
          unit_price_paise: number;
          weight_grams: number;
          stock_qty: number;
          is_active: number;
        }>;

        if (cartLines.length === 0) {
          throw new HttpError(400, 'EMPTY_CART', 'Your cart is empty');
        }

        const totals = calculateCartTotals(
          cartLines.map((line) => ({
            lineId: String(line.product_id),
            unitPricePaise: line.unit_price_paise,
            weightGrams: line.weight_grams,
            quantity: line.quantity
          })),
          config
        );

        if (totals.maxOrderWeightExceeded) {
          throw new HttpError(
            400,
            'MAX_ORDER_WEIGHT_EXCEEDED',
            `Order weight (${totals.totalWeightGrams}g) exceeds dark-store limit (${config.maxOrderWeightGrams}g)`
          );
        }

        // Re-validate coupon atomically inside the write transaction.
        let discountPaise = 0;
        let couponRow: CouponRow | undefined;
        if (cart.coupon_code) {
          couponRow = db.raw
            .prepare('SELECT * FROM coupons WHERE code = ?')
            .get(cart.coupon_code) as CouponRow | undefined;

          if (!couponRow) {
            throw new HttpError(400, 'COUPON_INVALID', 'Applied coupon no longer exists');
          }

          const usedCount = getUserCouponRedemptionCount(db, couponRow.id, userId);
          const evaluation = evaluateCoupon(
            mapCouponToSpec(couponRow),
            totals.subtotalPaise,
            usedCount,
            clock.nowMs(),
            false
          );
          if (!evaluation.eligible) {
            throw new HttpError(
              409,
              evaluation.reason ?? 'COUPON_INELIGIBLE',
              `Coupon ${couponRow.code} is no longer eligible (${evaluation.reason ?? 'INELIGIBLE'})`
            );
          }
          discountPaise = evaluation.discountPaise;
        }

        const nowIso = clock.nowIso();

        // Atomic oversell guard: conditional UPDATE inside BEGIN IMMEDIATE.
        for (const line of cartLines) {
          const updateRes = db.raw
            .prepare(
              `UPDATE products
               SET stock_qty = stock_qty - ?, updated_at = ?
               WHERE id = ? AND is_active = 1 AND stock_qty >= ?`
            )
            .run(line.quantity, nowIso, line.product_id, line.quantity);

          if (updateRes.changes !== 1) {
            throw new HttpError(
              409,
              'OUT_OF_STOCK',
              `${line.name} is out of stock or has insufficient inventory`,
              { productId: line.product_id, requestedQty: line.quantity }
            );
          }

          decrementBatchesFefo(db, line.product_id, line.quantity);
        }

        const allocations = allocateCouponDiscount(
          cartLines.map((line) => ({
            lineId: String(line.product_id),
            lineTotalPaise: line.unit_price_paise * line.quantity
          })),
          discountPaise
        );
        const allocByProductId = new Map(
          allocations.map((a) => [Number(a.lineId), a.allocatedDiscountPaise])
        );

        const totalPaidPaise =
          Math.max(0, totals.subtotalPaise - discountPaise) + totals.deliveryFeePaise;

        const orderInsert = db.raw
          .prepare(
            `INSERT INTO orders (
              user_id, dark_store_id, status,
              original_subtotal_paise, discount_paise, delivery_fee_paise,
              total_paid_paise, refunded_paise, additional_charged_paise,
              total_weight_grams, bag_count, coupon_code, delivery_fee_preserved,
              created_at, updated_at
            ) VALUES (?, ?, 'PLACED', ?, ?, ?, ?, 0, 0, ?, ?, ?, 0, ?, ?)`
          )
          .run(
            userId,
            store.id,
            totals.subtotalPaise,
            discountPaise,
            totals.deliveryFeePaise,
            totalPaidPaise,
            totals.totalWeightGrams,
            totals.bagCount,
            couponRow ? couponRow.code : null,
            nowIso,
            nowIso
          );

        const orderId = Number(orderInsert.lastInsertRowid);

        const insertItem = db.raw.prepare(
          `INSERT INTO order_items (
            order_id, product_id, product_name_snapshot, unit_price_paise,
            weight_grams, ordered_qty, picked_qty, refunded_qty,
            allocated_discount_paise, refunded_paise, line_status
          ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, 0, 'PENDING')`
        );
        for (const line of cartLines) {
          insertItem.run(
            orderId,
            line.product_id,
            line.name,
            line.unit_price_paise,
            line.weight_grams,
            line.quantity,
            allocByProductId.get(line.product_id) ?? 0
          );
        }

        if (couponRow) {
          db.raw
            .prepare(
              `INSERT INTO coupon_redemptions (coupon_id, user_id, order_id, discount_paise, redeemed_at)
               VALUES (?, ?, ?, ?, ?)`
            )
            .run(couponRow.id, userId, orderId, discountPaise, nowIso);
        }

        db.raw.prepare('DELETE FROM cart_items WHERE cart_id = ?').run(cart.id);
        db.raw
          .prepare('UPDATE carts SET coupon_code = NULL, updated_at = ? WHERE id = ?')
          .run(nowIso, cart.id);

        const responseBody = loadOrderDetail(db, orderId);
        saveIdempotentResponse(db, 'CHECKOUT', userId, idempotencyKey, 201, responseBody, nowIso);
        return { status: 201, body: responseBody };
      });

      res.status(result.status).json(result.body);
    } catch (err) {
      next(err);
    }
  });

  router.get('/', (req, res, next) => {
    try {
      const user = req.user!;
      const rows =
        user.role === 'SHOPPER'
          ? (db.raw
              .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC')
              .all(user.id) as unknown as OrderRow[])
          : (db.raw
              .prepare('SELECT * FROM orders ORDER BY id DESC')
              .all() as unknown as OrderRow[]);

      res.status(200).json({
        orders: rows.map(mapOrderSummary)
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', (req, res, next) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        throw new HttpError(400, 'INVALID_ORDER_ID', 'Order ID must be a positive integer');
      }

      const detail = loadOrderDetail(db, orderId, clock);
      if (!detail) {
        throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found');
      }

      if (req.user!.role === 'SHOPPER' && detail.order.userId !== req.user!.id) {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have permission to view this order');
      }

      sweepExpiredSubstitutions(db, clock, eventHub);
      res.status(200).json(loadOrderDetail(db, orderId, clock));
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/refunds', requireRole('SHOPPER', 'ADMIN'), (req, res, next) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        throw new HttpError(400, 'INVALID_ORDER_ID', 'Order ID must be a positive integer');
      }
      const detail = loadOrderDetail(db, orderId, clock);
      if (!detail) {
        throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found');
      }
      if (req.user!.role === 'SHOPPER' && detail.order.userId !== req.user!.id) {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have permission to view these refunds');
      }
      res.status(200).json({
        orderId: detail.order.id,
        totalPaidPaise: detail.order.totalPaidPaise,
        refundedPaise: detail.order.refundedPaise,
        additionalChargedPaise: detail.order.additionalChargedPaise,
        netEffectivePaise: detail.order.netEffectivePaise,
        deliveryFeePreserved: detail.order.deliveryFeePreserved,
        refunds: detail.refunds
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:id/substitutions/:subId/respond',
    requireRole('SHOPPER'),
    (req, res, next) => {
      try {
        const orderId = Number(req.params.id);
        const subId = Number(req.params.subId);
        if (
          !Number.isSafeInteger(orderId) ||
          orderId <= 0 ||
          !Number.isSafeInteger(subId) ||
          subId <= 0
        ) {
          throw new HttpError(400, 'INVALID_ID', 'Order ID and substitution ID must be positive');
        }

        const idempotencyKey = extractRequiredIdempotencyKey(req);
        const body = respondSubstitutionSchema.parse(req.body);
        const scope = `SUB_RESPOND_${subId}`;
        const userId = req.user!.id;

        const cached = getStoredIdempotentResponse(db, scope, userId, idempotencyKey);
        if (cached) {
          res.status(cached.status).json(cached.body);
          return;
        }

        const result = resolveSubstitutionById(db, clock, eventHub, {
          orderId,
          substitutionId: subId,
          action: body.action,
          actorUserId: userId,
          actorRole: req.user!.role
        });

        const updatedDetail = loadOrderDetail(db, orderId, clock);
        if (result.expiredAndAutoRefunded) {
          const payload = {
            error: {
              code: 'SUBSTITUTION_EXPIRED',
              message:
                'The 2-minute substitution window expired; missing item has been safely auto-refunded.',
              details: result
            },
            orderDetail: updatedDetail
          };
          saveIdempotentResponse(db, scope, userId, idempotencyKey, 409, payload, clock.nowIso());
          res.status(409).json(payload);
          return;
        }

        saveIdempotentResponse(
          db,
          scope,
          userId,
          idempotencyKey,
          200,
          updatedDetail,
          clock.nowIso()
        );
        res.status(200).json(updatedDetail);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/:id/cancel', requireRole('SHOPPER', 'ADMIN'), (req, res, next) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        throw new HttpError(400, 'INVALID_ORDER_ID', 'Order ID must be a positive integer');
      }
      const body = cancelOrderSchema.parse(req.body);
      const user = req.user!;

      const responseBody = db.runInTransaction(() => {
        const order = db.raw
          .prepare('SELECT * FROM orders WHERE id = ?')
          .get(orderId) as OrderRow | undefined;

        if (!order) {
          throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found');
        }
        if (user.role === 'SHOPPER' && order.user_id !== user.id) {
          throw new HttpError(403, 'FORBIDDEN', 'You do not have permission to cancel this order');
        }
        if (!canTransitionOrder(order.status, 'CANCELLED', user.role)) {
          throw new HttpError(
            409,
            'INVALID_STATE_TRANSITION',
            `Order in status ${order.status} cannot be cancelled`
          );
        }

        const nowIso = clock.nowIso();
        const items = db.raw
          .prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC')
          .all(orderId) as unknown as OrderItemRow[];

        const itemMap = new Map(items.map((item) => [item.id, item]));
        const store = getStoreConfig(db);
        const config: DeliveryConfig = {
          freeDeliveryThresholdPaise: store.free_delivery_threshold_paise,
          deliveryFeePaise: store.delivery_fee_paise,
          bagWeightLimitGrams: store.bag_weight_limit_grams,
          maxOrderWeightGrams: store.max_order_weight_grams
        };

        // Full order cancel when no specific items are provided.
        if (!body?.items) {
          let totalRefundPaise = 0;

          for (const item of items) {
            const remainingQty = item.ordered_qty - item.refunded_qty;
            if (remainingQty <= 0) continue;

            const netPaid = item.unit_price_paise * item.ordered_qty - item.allocated_discount_paise;
            const calc = calculateCumulativeRefund({
              netPaidPaise: netPaid,
              orderedQty: item.ordered_qty,
              previouslyRefundedQty: item.refunded_qty,
              previouslyRefundedPaise: item.refunded_paise,
              refundQtyNow: remainingQty
            });

            db.raw
              .prepare('UPDATE products SET stock_qty = stock_qty + ?, updated_at = ? WHERE id = ?')
              .run(remainingQty, nowIso, item.product_id);
            restoreBatchStock(db, item.product_id, remainingQty);

            db.raw
              .prepare(
                `UPDATE order_items
                 SET refunded_qty = ?, refunded_paise = ?, line_status = 'CANCELLED'
                 WHERE id = ?`
              )
              .run(calc.newRefundedQty, calc.newRefundedPaise, item.id);

            totalRefundPaise += calc.refundPaise;
          }

          const feeCalc = recalculateDeliveryFeeAfterRefund({
            originalDeliveryFeePaise: order.delivery_fee_paise,
            remainingActiveGrossSubtotalPaise: 0,
            faultSource: 'CUSTOMER',
            config
          });
          const deliveryFeeRefund = Math.max(0, -feeCalc.deliveryFeeAdjustmentPaise);
          const finalRefund = Math.min(
            order.total_paid_paise - order.refunded_paise,
            totalRefundPaise + deliveryFeeRefund
          );

          db.raw
            .prepare(
              `UPDATE orders
               SET status = 'CANCELLED',
                   delivery_fee_paise = ?,
                   refunded_paise = refunded_paise + ?,
                   updated_at = ?
               WHERE id = ?`
            )
            .run(feeCalc.newDeliveryFeePaise, finalRefund, nowIso, orderId);

          db.raw
            .prepare(
              `INSERT INTO refund_ledger (
                order_id, order_item_id, reason, fault_source,
                amount_paise, delivery_fee_adjustment_paise, note, created_at
              ) VALUES (?, NULL, 'CUSTOMER_CANCEL', 'CUSTOMER', ?, ?, ?, ?)`
            )
            .run(
              orderId,
              finalRefund,
              feeCalc.deliveryFeeAdjustmentPaise,
              'Full customer cancellation prior to packing',
              nowIso
            );

          return loadOrderDetail(db, orderId);
        }

        // Partial item cancellation: enforce unique IDs and validate quantities.
        const cancelQtyByItemId = new Map<number, number>();
        for (const reqItem of body.items) {
          cancelQtyByItemId.set(
            reqItem.orderItemId,
            (cancelQtyByItemId.get(reqItem.orderItemId) ?? 0) + reqItem.quantity
          );
        }

        let remainingActiveGross = 0;
        let grossItemRefund = 0;
        const plannedUpdates: Array<{
          item: OrderItemRow;
          cancelQty: number;
          refundPaise: number;
          newRefundedQty: number;
          newRefundedPaise: number;
        }> = [];

        for (const item of items) {
          const cancelQty = cancelQtyByItemId.get(item.id) ?? 0;
          const activeQty = item.ordered_qty - item.refunded_qty;
          if (cancelQty > activeQty) {
            throw new HttpError(
              400,
              'INVALID_CANCEL_QTY',
              `Cannot cancel ${cancelQty} unit(s) of ${item.product_name_snapshot}; only ${activeQty} active`
            );
          }
          if (cancelQty > 0) {
            const netPaid = item.unit_price_paise * item.ordered_qty - item.allocated_discount_paise;
            const calc = calculateCumulativeRefund({
              netPaidPaise: netPaid,
              orderedQty: item.ordered_qty,
              previouslyRefundedQty: item.refunded_qty,
              previouslyRefundedPaise: item.refunded_paise,
              refundQtyNow: cancelQty
            });
            plannedUpdates.push({
              item,
              cancelQty,
              refundPaise: calc.refundPaise,
              newRefundedQty: calc.newRefundedQty,
              newRefundedPaise: calc.newRefundedPaise
            });
            grossItemRefund += calc.refundPaise;
          }
          remainingActiveGross += item.unit_price_paise * (activeQty - cancelQty);
        }

        for (const reqItemId of cancelQtyByItemId.keys()) {
          if (!itemMap.has(reqItemId)) {
            throw new HttpError(
              404,
              'ORDER_ITEM_NOT_FOUND',
              `Order item ${reqItemId} does not belong to order ${orderId}`
            );
          }
        }

        const feeCalc = recalculateDeliveryFeeAfterRefund({
          originalDeliveryFeePaise: order.delivery_fee_paise,
          remainingActiveGrossSubtotalPaise: remainingActiveGross,
          faultSource: 'CUSTOMER',
          config
        });

        if (feeCalc.deliveryFeeAdjustmentPaise > 0 && !body.confirmDeliveryFeeReapply) {
          throw new HttpError(
            409,
            'DELIVERY_FEE_CONFIRMATION_REQUIRED',
            'Cancelling these items drops your subtotal below ₹199.00 and re-applies the ₹25.00 delivery fee.',
            {
              remainingActiveGrossSubtotalPaise: remainingActiveGross,
              deliveryFeeAdjustmentPaise: feeCalc.deliveryFeeAdjustmentPaise,
              itemRefundBeforeFeePaise: grossItemRefund,
              netRefundAfterFeePaise: Math.max(
                0,
                grossItemRefund - feeCalc.deliveryFeeAdjustmentPaise
              )
            }
          );
        }

        for (const u of plannedUpdates) {
          db.raw
            .prepare('UPDATE products SET stock_qty = stock_qty + ?, updated_at = ? WHERE id = ?')
            .run(u.cancelQty, nowIso, u.item.product_id);
          restoreBatchStock(db, u.item.product_id, u.cancelQty);

          const nextLineStatus =
            u.newRefundedQty === u.item.ordered_qty ? 'CANCELLED' : u.item.line_status;
          db.raw
            .prepare(
              `UPDATE order_items
               SET refunded_qty = ?, refunded_paise = ?, line_status = ?
               WHERE id = ?`
            )
            .run(u.newRefundedQty, u.newRefundedPaise, nextLineStatus, u.item.id);
        }

        const adjustedRefund =
          feeCalc.deliveryFeeAdjustmentPaise >= 0
            ? Math.max(0, grossItemRefund - feeCalc.deliveryFeeAdjustmentPaise)
            : grossItemRefund + Math.abs(feeCalc.deliveryFeeAdjustmentPaise);

        const maxRefundable = Math.max(0, order.total_paid_paise - order.refunded_paise);
        const appliedRefund = Math.min(maxRefundable, adjustedRefund);
        const nextStatus = remainingActiveGross === 0 ? 'CANCELLED' : order.status;

        db.raw
          .prepare(
            `UPDATE orders
             SET status = ?,
                 delivery_fee_paise = ?,
                 refunded_paise = refunded_paise + ?,
                 updated_at = ?
             WHERE id = ?`
          )
          .run(nextStatus, feeCalc.newDeliveryFeePaise, appliedRefund, nowIso, orderId);

        db.raw
          .prepare(
            `INSERT INTO refund_ledger (
              order_id, order_item_id, reason, fault_source,
              amount_paise, delivery_fee_adjustment_paise, note, created_at
            ) VALUES (?, ?, 'CUSTOMER_CANCEL', 'CUSTOMER', ?, ?, ?, ?)`
          )
          .run(
            orderId,
            plannedUpdates.length === 1 ? plannedUpdates[0]!.item.id : null,
            appliedRefund,
            feeCalc.deliveryFeeAdjustmentPaise,
            feeCalc.deliveryFeeAdjustmentPaise > 0
              ? 'Partial customer cancellation; ₹25.00 delivery fee re-applied below ₹199.00 threshold'
              : 'Partial customer cancellation',
            nowIso
          );

        return loadOrderDetail(db, orderId);
      });

      res.status(200).json(responseBody);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
