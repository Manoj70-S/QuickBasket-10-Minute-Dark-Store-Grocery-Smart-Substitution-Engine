import { Router } from 'express';
import { z } from 'zod';
import { BUSINESS_RULES } from '../config/constants.js';
import type { AppDatabase } from '../db/database.js';
import { mapCouponToSpec, type CouponRow, type StoreRow } from '../db/mappers.js';
import type { ClockProvider } from '../domain/clock.js';
import {
  calculateCartTotals,
  evaluateCoupon,
  type DeliveryConfig
} from '../domain/pricing.js';
import { createAuthMiddleware, HttpError, requireRole } from '../middleware/auth.js';

const addItemSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().positive().max(100)
});

const patchItemSchema = z.object({
  quantity: z.number().int().min(0).max(100)
});

const applyCouponSchema = z.object({
  code: z.string().trim().min(1).max(40)
});

interface CartLineRow {
  product_id: number;
  sku: string;
  name: string;
  category: string;
  unit_label: string;
  unit_price_paise: number;
  weight_grams: number;
  stock_qty: number;
  max_qty_per_order: number;
  quantity: number;
}

export function getStoreConfig(db: AppDatabase): StoreRow {
  const store = db.raw
    .prepare(
      `SELECT id, code, name, free_delivery_threshold_paise, delivery_fee_paise,
              bag_weight_limit_grams, max_order_weight_grams
       FROM dark_stores WHERE code = ?`
    )
    .get(BUSINESS_RULES.DEFAULT_DARK_STORE_CODE) as StoreRow | undefined;

  if (!store) {
    throw new HttpError(404, 'DARK_STORE_NOT_FOUND', 'Default dark store not found');
  }
  return store;
}

export function getUserCouponRedemptionCount(
  db: AppDatabase,
  couponId: number,
  userId: number
): number {
  const row = db.raw
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM coupon_redemptions
       WHERE coupon_id = ? AND user_id = ?`
    )
    .get(couponId, userId) as { cnt: number };
  return row.cnt;
}

export function createCartRouter(db: AppDatabase, clock: ClockProvider): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db, clock);

  router.use(requireAuth, requireRole('SHOPPER'));

  const getOrCreateCart = (userId: number, storeId: number): { id: number; coupon_code: string | null } => {
    const existing = db.raw
      .prepare('SELECT id, coupon_code FROM carts WHERE user_id = ?')
      .get(userId) as { id: number; coupon_code: string | null } | undefined;
    if (existing) {
      return { id: existing.id, coupon_code: existing.coupon_code };
    }
    const result = db.raw
      .prepare(
        `INSERT INTO carts (user_id, dark_store_id, updated_at)
         VALUES (?, ?, ?)`
      )
      .run(userId, storeId, clock.nowIso());
    return { id: Number(result.lastInsertRowid), coupon_code: null };
  };

  const buildCartResponse = (userId: number) => {
    const store = getStoreConfig(db);
    const cart = getOrCreateCart(userId, store.id);
    const config: DeliveryConfig = {
      freeDeliveryThresholdPaise: store.free_delivery_threshold_paise,
      deliveryFeePaise: store.delivery_fee_paise,
      bagWeightLimitGrams: store.bag_weight_limit_grams,
      maxOrderWeightGrams: store.max_order_weight_grams
    };

    const rows = db.raw
      .prepare(
        `SELECT ci.product_id, p.sku, p.name, p.category, p.unit_label,
                p.unit_price_paise, p.weight_grams, p.stock_qty, p.max_qty_per_order,
                ci.quantity
         FROM cart_items ci
         JOIN products p ON p.id = ci.product_id
         WHERE ci.cart_id = ? AND p.is_active = 1
         ORDER BY p.name ASC`
      )
      .all(cart.id) as unknown as CartLineRow[];

    const baseTotals = calculateCartTotals(
      rows.map((row) => ({
        lineId: String(row.product_id),
        unitPricePaise: row.unit_price_paise,
        weightGrams: row.weight_grams,
        quantity: row.quantity
      })),
      config
    );

    let appliedCoupon: {
      code: string;
      description: string;
      eligible: boolean;
      discountPaise: number;
      reason?: string;
    } | null = null;
    let discountPaise = 0;

    if (cart.coupon_code) {
      const couponRow = db.raw
        .prepare('SELECT * FROM coupons WHERE code = ?')
        .get(cart.coupon_code) as CouponRow | undefined;

      if (couponRow) {
        const usedCount = getUserCouponRedemptionCount(db, couponRow.id, userId);
        const evaluation = evaluateCoupon(
          mapCouponToSpec(couponRow),
          baseTotals.subtotalPaise,
          usedCount,
          clock.nowMs(),
          false
        );
        discountPaise = evaluation.eligible ? evaluation.discountPaise : 0;
        appliedCoupon = {
          code: couponRow.code,
          description: couponRow.description,
          eligible: evaluation.eligible,
          discountPaise,
          ...(evaluation.reason ? { reason: evaluation.reason } : {})
        };
      }
    }

    return {
      cartId: cart.id,
      thresholds: config,
      coupon: appliedCoupon,
      items: rows.map((row) => ({
        productId: row.product_id,
        sku: row.sku,
        name: row.name,
        category: row.category,
        unitLabel: row.unit_label,
        unitPricePaise: row.unit_price_paise,
        weightGrams: row.weight_grams,
        stockQty: row.stock_qty,
        maxQtyPerOrder: row.max_qty_per_order,
        quantity: row.quantity,
        lineTotalPaise: row.unit_price_paise * row.quantity,
        lineWeightGrams: row.weight_grams * row.quantity
      })),
      summary: {
        ...baseTotals,
        discountPaise,
        totalPaise: Math.max(0, baseTotals.subtotalPaise - discountPaise) + baseTotals.deliveryFeePaise
      }
    };
  };

  const assertProductAndQty = (productId: number, targetQty: number): void => {
    const product = db.raw
      .prepare(
        `SELECT id, name, stock_qty, max_qty_per_order, is_active
         FROM products WHERE id = ?`
      )
      .get(productId) as
      | {
          id: number;
          name: string;
          stock_qty: number;
          max_qty_per_order: number;
          is_active: number;
        }
      | undefined;

    if (!product || product.is_active !== 1) {
      throw new HttpError(404, 'PRODUCT_NOT_FOUND', 'Product is unavailable');
    }
    if (product.stock_qty === 0 || targetQty > product.stock_qty) {
      throw new HttpError(
        409,
        'INSUFFICIENT_STOCK',
        `Only ${product.stock_qty} unit(s) of ${product.name} available`,
        { availableStock: product.stock_qty, requestedQty: targetQty }
      );
    }
    if (targetQty > product.max_qty_per_order) {
      throw new HttpError(
        400,
        'MAX_QTY_EXCEEDED',
        `Maximum ${product.max_qty_per_order} unit(s) allowed per order for ${product.name}`,
        { maxQtyPerOrder: product.max_qty_per_order, requestedQty: targetQty }
      );
    }
  };

  router.get('/', (req, res, next) => {
    try {
      res.status(200).json(buildCartResponse(req.user!.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/items', (req, res, next) => {
    try {
      const body = addItemSchema.parse(req.body);
      const store = getStoreConfig(db);

      db.runInTransaction(() => {
        const cart = getOrCreateCart(req.user!.id, store.id);
        const existing = db.raw
          .prepare('SELECT quantity FROM cart_items WHERE cart_id = ? AND product_id = ?')
          .get(cart.id, body.productId) as { quantity: number } | undefined;

        const targetQty = (existing?.quantity ?? 0) + body.quantity;
        assertProductAndQty(body.productId, targetQty);

        if (existing) {
          db.raw
            .prepare('UPDATE cart_items SET quantity = ? WHERE cart_id = ? AND product_id = ?')
            .run(targetQty, cart.id, body.productId);
        } else {
          db.raw
            .prepare('INSERT INTO cart_items (cart_id, product_id, quantity) VALUES (?, ?, ?)')
            .run(cart.id, body.productId, targetQty);
        }

        db.raw
          .prepare('UPDATE carts SET updated_at = ? WHERE id = ?')
          .run(clock.nowIso(), cart.id);
      });

      res.status(200).json(buildCartResponse(req.user!.id));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/items/:productId', (req, res, next) => {
    try {
      const productId = Number(req.params.productId);
      if (!Number.isSafeInteger(productId) || productId <= 0) {
        throw new HttpError(400, 'INVALID_PRODUCT_ID', 'Product ID must be a positive integer');
      }
      const body = patchItemSchema.parse(req.body);
      const store = getStoreConfig(db);

      db.runInTransaction(() => {
        const cart = getOrCreateCart(req.user!.id, store.id);

        if (body.quantity === 0) {
          db.raw
            .prepare('DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?')
            .run(cart.id, productId);
        } else {
          assertProductAndQty(productId, body.quantity);
          const updated = db.raw
            .prepare('UPDATE cart_items SET quantity = ? WHERE cart_id = ? AND product_id = ?')
            .run(body.quantity, cart.id, productId);
          if (updated.changes === 0) {
            db.raw
              .prepare('INSERT INTO cart_items (cart_id, product_id, quantity) VALUES (?, ?, ?)')
              .run(cart.id, productId, body.quantity);
          }
        }

        db.raw
          .prepare('UPDATE carts SET updated_at = ? WHERE id = ?')
          .run(clock.nowIso(), cart.id);
      });

      res.status(200).json(buildCartResponse(req.user!.id));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/items/:productId', (req, res, next) => {
    try {
      const productId = Number(req.params.productId);
      if (!Number.isSafeInteger(productId) || productId <= 0) {
        throw new HttpError(400, 'INVALID_PRODUCT_ID', 'Product ID must be a positive integer');
      }
      const store = getStoreConfig(db);
      const cart = getOrCreateCart(req.user!.id, store.id);

      db.raw
        .prepare('DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?')
        .run(cart.id, productId);
      db.raw
        .prepare('UPDATE carts SET updated_at = ? WHERE id = ?')
        .run(clock.nowIso(), cart.id);

      res.status(200).json(buildCartResponse(req.user!.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/coupon', (req, res, next) => {
    try {
      const body = applyCouponSchema.parse(req.body);
      const normalizedCode = body.code.toUpperCase();
      const store = getStoreConfig(db);

      db.runInTransaction(() => {
        const cart = getOrCreateCart(req.user!.id, store.id);
        if (cart.coupon_code && cart.coupon_code !== normalizedCode) {
          throw new HttpError(
            409,
            'COUPON_STACKING_NOT_ALLOWED',
            `Remove coupon ${cart.coupon_code} before applying another coupon`
          );
        }

        const couponRow = db.raw
          .prepare('SELECT * FROM coupons WHERE code = ?')
          .get(normalizedCode) as CouponRow | undefined;

        if (!couponRow) {
          throw new HttpError(404, 'COUPON_NOT_FOUND', `Coupon ${normalizedCode} does not exist`);
        }

        const subtotalRow = db.raw
          .prepare(
            `SELECT COALESCE(SUM(p.unit_price_paise * ci.quantity), 0) AS subtotal_paise
             FROM cart_items ci
             JOIN products p ON p.id = ci.product_id
             WHERE ci.cart_id = ? AND p.is_active = 1`
          )
          .get(cart.id) as { subtotal_paise: number };

        const usedCount = getUserCouponRedemptionCount(db, couponRow.id, req.user!.id);
        const evaluation = evaluateCoupon(
          mapCouponToSpec(couponRow),
          subtotalRow.subtotal_paise,
          usedCount,
          clock.nowMs(),
          false
        );

        if (!evaluation.eligible) {
          throw new HttpError(
            400,
            evaluation.reason ?? 'COUPON_INELIGIBLE',
            `Coupon ${normalizedCode} cannot be applied (${evaluation.reason ?? 'INELIGIBLE'})`
          );
        }

        db.raw
          .prepare('UPDATE carts SET coupon_code = ?, updated_at = ? WHERE id = ?')
          .run(normalizedCode, clock.nowIso(), cart.id);
      });

      res.status(200).json(buildCartResponse(req.user!.id));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/coupon', (req, res, next) => {
    try {
      const store = getStoreConfig(db);
      const cart = getOrCreateCart(req.user!.id, store.id);
      db.raw
        .prepare('UPDATE carts SET coupon_code = NULL, updated_at = ? WHERE id = ?')
        .run(clock.nowIso(), cart.id);
      res.status(200).json(buildCartResponse(req.user!.id));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/', (req, res, next) => {
    try {
      const store = getStoreConfig(db);
      const cart = getOrCreateCart(req.user!.id, store.id);

      db.raw.prepare('DELETE FROM cart_items WHERE cart_id = ?').run(cart.id);
      db.raw
        .prepare('UPDATE carts SET coupon_code = NULL, updated_at = ? WHERE id = ?')
        .run(clock.nowIso(), cart.id);

      res.status(200).json(buildCartResponse(req.user!.id));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
