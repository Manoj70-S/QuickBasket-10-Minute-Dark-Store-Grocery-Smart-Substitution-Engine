import { Router } from 'express';
import { z } from 'zod';
import { BUSINESS_RULES } from '../config/constants.js';
import type { AppDatabase } from '../db/database.js';
import type { OrderItemRow, OrderRow } from '../db/mappers.js';
import type { ClockProvider } from '../domain/clock.js';
import { getMaxAllowedSubstituteUnitPaise } from '../domain/pricing.js';
import { canTransitionOrder } from '../domain/stateMachine.js';
import { createAuthMiddleware, HttpError, requireRole } from '../middleware/auth.js';
import type { EventHub } from '../realtime/eventHub.js';
import { sweepExpiredSubstitutions } from '../services/substitutions.js';
import { loadOrderDetail } from './orders.js';

const outOfStockSchema = z.object({
  substituteProductId: z.number().int().positive(),
  affectedQty: z.number().int().positive().optional()
});

export function createPickerRouter(
  db: AppDatabase,
  clock: ClockProvider,
  eventHub: EventHub
): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db, clock);

  router.use(requireAuth, requireRole('PICKER', 'ADMIN'));

  router.get('/queue', (_req, res, next) => {
    try {
      sweepExpiredSubstitutions(db, clock, eventHub);
      const rows = db.raw
        .prepare(
          `SELECT id FROM orders
           WHERE status IN ('PLACED', 'PICKING', 'SUBSTITUTION_PENDING', 'PACKED', 'OUT_FOR_DELIVERY')
           ORDER BY id ASC`
        )
        .all() as unknown as Array<{ id: number }>;

      const queue = rows
        .map((r) => loadOrderDetail(db, r.id, clock))
        .filter((d): d is NonNullable<typeof d> => d !== null);

      res.status(200).json({
        serverNowIso: clock.nowIso(),
        orders: queue
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/sweep-expired', (_req, res, next) => {
    try {
      const resolvedCount = sweepExpiredSubstitutions(db, clock, eventHub);
      res.status(200).json({ resolvedCount, serverNowIso: clock.nowIso() });
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders/:id/claim', (req, res, next) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        throw new HttpError(400, 'INVALID_ORDER_ID', 'Invalid order ID');
      }

      const detail = db.runInTransaction(() => {
        const order = db.raw
          .prepare('SELECT * FROM orders WHERE id = ?')
          .get(orderId) as OrderRow | undefined;
        if (!order) {
          throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found');
        }
        if (!canTransitionOrder(order.status, 'PICKING', req.user!.role)) {
          throw new HttpError(
            409,
            'INVALID_STATE_TRANSITION',
            `Cannot claim order in status ${order.status}`
          );
        }
        db.raw
          .prepare(
            `UPDATE orders SET status = 'PICKING', picker_id = ?, updated_at = ? WHERE id = ?`
          )
          .run(req.user!.id, clock.nowIso(), orderId);

        return loadOrderDetail(db, orderId, clock)!;
      });

      eventHub.emit({
        type: 'order.updated',
        orderId,
        ownerUserId: detail.order.userId,
        data: { status: detail.order.status, pickerId: req.user!.id },
        timestamp: clock.nowIso()
      });

      res.status(200).json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders/:id/items/:itemId/pick', (req, res, next) => {
    try {
      const orderId = Number(req.params.id);
      const itemId = Number(req.params.itemId);
      if (!Number.isSafeInteger(orderId) || orderId <= 0 || !Number.isSafeInteger(itemId) || itemId <= 0) {
        throw new HttpError(400, 'INVALID_ID', 'Order ID and Item ID must be positive integers');
      }

      const detail = db.runInTransaction(() => {
        const order = db.raw
          .prepare('SELECT * FROM orders WHERE id = ?')
          .get(orderId) as OrderRow | undefined;
        if (!order) {
          throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found');
        }
        if (order.status !== 'PICKING' && order.status !== 'SUBSTITUTION_PENDING') {
          throw new HttpError(
            409,
            'INVALID_STATE_TRANSITION',
            `Items can only be picked while order is PICKING (current: ${order.status})`
          );
        }

        const item = db.raw
          .prepare('SELECT * FROM order_items WHERE id = ? AND order_id = ?')
          .get(itemId, orderId) as OrderItemRow | undefined;
        if (!item) {
          throw new HttpError(404, 'ORDER_ITEM_NOT_FOUND', 'Order item not found');
        }
        const activeQty = item.ordered_qty - item.refunded_qty;
        if (activeQty <= 0) {
          throw new HttpError(409, 'ITEM_NOT_ACTIVE', 'Item was already cancelled or refunded');
        }

        db.raw
          .prepare(
            `UPDATE order_items SET picked_qty = ?, line_status = 'PICKED' WHERE id = ?`
          )
          .run(activeQty, itemId);

        db.raw
          .prepare('UPDATE orders SET updated_at = ? WHERE id = ?')
          .run(clock.nowIso(), orderId);

        return loadOrderDetail(db, orderId, clock)!;
      });

      res.status(200).json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders/:id/items/:itemId/out-of-stock', (req, res, next) => {
    try {
      const orderId = Number(req.params.id);
      const itemId = Number(req.params.itemId);
      if (!Number.isSafeInteger(orderId) || orderId <= 0 || !Number.isSafeInteger(itemId) || itemId <= 0) {
        throw new HttpError(400, 'INVALID_ID', 'Order ID and Item ID must be positive integers');
      }
      const body = outOfStockSchema.parse(req.body);

      const { detail, subId, expiresAt } = db.runInTransaction(() => {
        const order = db.raw
          .prepare('SELECT * FROM orders WHERE id = ?')
          .get(orderId) as OrderRow | undefined;
        if (!order) {
          throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found');
        }
        if (order.status !== 'PICKING' && order.status !== 'SUBSTITUTION_PENDING') {
          throw new HttpError(
            409,
            'INVALID_STATE_TRANSITION',
            `Cannot flag out-of-stock in status ${order.status}`
          );
        }

        const item = db.raw
          .prepare('SELECT * FROM order_items WHERE id = ? AND order_id = ?')
          .get(itemId, orderId) as OrderItemRow | undefined;
        if (!item) {
          throw new HttpError(404, 'ORDER_ITEM_NOT_FOUND', 'Order item not found');
        }
        const activeQty = item.ordered_qty - item.refunded_qty;
        const affectedQty = body.affectedQty ?? activeQty;
        if (affectedQty <= 0 || affectedQty > activeQty) {
          throw new HttpError(400, 'INVALID_QTY', `Affected qty must be between 1 and ${activeQty}`);
        }

        const existingPending = db.raw
          .prepare(
            `SELECT id FROM substitutions WHERE order_item_id = ? AND status = 'PENDING'`
          )
          .get(itemId) as { id: number } | undefined;
        if (existingPending) {
          throw new HttpError(
            409,
            'SUBSTITUTION_ALREADY_PENDING',
            'A substitution proposal is already pending for this item'
          );
        }

        if (body.substituteProductId === item.product_id) {
          throw new HttpError(
            400,
            'SAME_PRODUCT_SUBSTITUTE',
            'Substitute product must be different from the out-of-stock product'
          );
        }

        const subProduct = db.raw
          .prepare(
            `SELECT id, name, unit_price_paise, stock_qty, is_active
             FROM products WHERE id = ?`
          )
          .get(body.substituteProductId) as
          | {
              id: number;
              name: string;
              unit_price_paise: number;
              stock_qty: number;
              is_active: number;
            }
          | undefined;

        if (!subProduct || subProduct.is_active !== 1 || subProduct.stock_qty < affectedQty) {
          throw new HttpError(
            409,
            'SUBSTITUTE_OUT_OF_STOCK',
            'Proposed substitute product is unavailable or has insufficient stock'
          );
        }

        // Enforce +25% price increase cap up front.
        const maxAllowedUnitPaise = getMaxAllowedSubstituteUnitPaise(
          item.unit_price_paise,
          BUSINESS_RULES.MAX_SUBSTITUTE_PRICE_INCREASE_BPS
        );
        if (subProduct.unit_price_paise > maxAllowedUnitPaise) {
          throw new HttpError(
            400,
            'SUBSTITUTE_PRICE_CAP_EXCEEDED',
            `Substitute exceeds +25% cap (${subProduct.unit_price_paise}p > ${maxAllowedUnitPaise}p)`,
            {
              originalUnitPaise: item.unit_price_paise,
              substituteUnitPaise: subProduct.unit_price_paise,
              maxAllowedUnitPaise
            }
          );
        }

        const nowIso = clock.nowIso();
        const expiresAtIso = new Date(
          clock.nowMs() + BUSINESS_RULES.SUBSTITUTION_TIMEOUT_SECONDS * 1000
        ).toISOString();
        const priceDeltaPaise = (subProduct.unit_price_paise - item.unit_price_paise) * affectedQty;

        const subInsert = db.raw
          .prepare(
            `INSERT INTO substitutions (
              order_id, order_item_id, original_product_id, substitute_product_id,
              affected_qty, original_unit_paise, substitute_unit_paise,
              price_delta_paise, status, expires_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`
          )
          .run(
            orderId,
            itemId,
            item.product_id,
            subProduct.id,
            affectedQty,
            item.unit_price_paise,
            subProduct.unit_price_paise,
            priceDeltaPaise,
            expiresAtIso
          );

        db.raw
          .prepare(`UPDATE order_items SET line_status = 'OUT_OF_STOCK' WHERE id = ?`)
          .run(itemId);
        db.raw
          .prepare(
            `UPDATE orders SET status = 'SUBSTITUTION_PENDING', updated_at = ? WHERE id = ?`
          )
          .run(nowIso, orderId);

        return {
          detail: loadOrderDetail(db, orderId, clock)!,
          subId: Number(subInsert.lastInsertRowid),
          expiresAt: expiresAtIso
        };
      });

      eventHub.emit({
        type: 'substitution.proposed',
        orderId,
        ownerUserId: detail.order.userId,
        data: { substitutionId: subId, expiresAt },
        timestamp: clock.nowIso()
      });
      eventHub.emit({
        type: 'order.updated',
        orderId,
        ownerUserId: detail.order.userId,
        data: { status: 'SUBSTITUTION_PENDING' },
        timestamp: clock.nowIso()
      });

      res.status(201).json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders/:id/pack', (req, res, next) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        throw new HttpError(400, 'INVALID_ORDER_ID', 'Invalid order ID');
      }

      sweepExpiredSubstitutions(db, clock, eventHub);

      const detail = db.runInTransaction(() => {
        const order = db.raw
          .prepare('SELECT * FROM orders WHERE id = ?')
          .get(orderId) as OrderRow | undefined;
        if (!order) {
          throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found');
        }

        const pendingSub = db.raw
          .prepare(
            `SELECT COUNT(*) AS cnt FROM substitutions WHERE order_id = ? AND status = 'PENDING'`
          )
          .get(orderId) as { cnt: number };
        if (pendingSub.cnt > 0) {
          throw new HttpError(
            409,
            'PENDING_SUBSTITUTIONS',
            'Resolve all pending substitutions before packing the order'
          );
        }

        if (!canTransitionOrder(order.status, 'PACKED', req.user!.role)) {
          throw new HttpError(
            409,
            'INVALID_STATE_TRANSITION',
            `Cannot pack order in status ${order.status}`
          );
        }

        const unpicked = db.raw
          .prepare(
            `SELECT COUNT(*) AS cnt FROM order_items
             WHERE order_id = ?
               AND (ordered_qty - refunded_qty) > 0
               AND line_status NOT IN ('PICKED', 'SUBSTITUTED')`
          )
          .get(orderId) as { cnt: number };
        if (unpicked.cnt > 0) {
          throw new HttpError(
            409,
            'ITEMS_NOT_PICKED',
            'All active items must be picked or substituted before packing'
          );
        }

        db.raw
          .prepare(`UPDATE orders SET status = 'PACKED', updated_at = ? WHERE id = ?`)
          .run(clock.nowIso(), orderId);

        return loadOrderDetail(db, orderId, clock)!;
      });

      eventHub.emit({
        type: 'order.updated',
        orderId,
        ownerUserId: detail.order.userId,
        data: { status: 'PACKED' },
        timestamp: clock.nowIso()
      });

      res.status(200).json(detail);
    } catch (err) {
      next(err);
    }
  });

  const advanceStatus = (
    targetStatus: 'OUT_FOR_DELIVERY' | 'DELIVERED',
    orderId: number,
    actorRole: 'PICKER' | 'ADMIN'
  ) => {
    const detail = db.runInTransaction(() => {
      const order = db.raw
        .prepare('SELECT * FROM orders WHERE id = ?')
        .get(orderId) as OrderRow | undefined;
      if (!order) {
        throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order not found');
      }
      if (!canTransitionOrder(order.status, targetStatus, actorRole)) {
        throw new HttpError(
          409,
          'INVALID_STATE_TRANSITION',
          `Cannot transition order from ${order.status} to ${targetStatus}`
        );
      }
      db.raw
        .prepare(`UPDATE orders SET status = ?, updated_at = ? WHERE id = ?`)
        .run(targetStatus, clock.nowIso(), orderId);
      return loadOrderDetail(db, orderId, clock)!;
    });

    eventHub.emit({
      type: 'order.updated',
      orderId,
      ownerUserId: detail.order.userId,
      data: { status: targetStatus },
      timestamp: clock.nowIso()
    });
    return detail;
  };

  router.post('/orders/:id/dispatch', (req, res, next) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        throw new HttpError(400, 'INVALID_ORDER_ID', 'Invalid order ID');
      }
      res.status(200).json(advanceStatus('OUT_FOR_DELIVERY', orderId, req.user!.role as 'PICKER' | 'ADMIN'));
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders/:id/deliver', (req, res, next) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        throw new HttpError(400, 'INVALID_ORDER_ID', 'Invalid order ID');
      }
      res.status(200).json(advanceStatus('DELIVERED', orderId, req.user!.role as 'PICKER' | 'ADMIN'));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
