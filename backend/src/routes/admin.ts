import { Router } from 'express';
import { z } from 'zod';
import { BUSINESS_RULES } from '../config/constants.js';
import type { AppDatabase } from '../db/database.js';
import type { ClockProvider } from '../domain/clock.js';
import { createAuthMiddleware, HttpError, requireRole } from '../middleware/auth.js';

const updateProductSchema = z
  .object({
    stockQty: z.number().int().min(0).max(10000).optional(),
    unitPricePaise: z.number().int().positive().max(10000000).optional(),
    maxQtyPerOrder: z.number().int().positive().max(100).optional(),
    isActive: z.boolean().optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one updatable field is required'
  });

const createCouponSchema = z.object({
  code: z.string().trim().min(3).max(32).regex(/^[A-Za-z0-9_-]+$/),
  description: z.string().trim().min(3).max(140),
  discountType: z.enum(['FLAT', 'PERCENT']),
  discountValue: z.number().int().positive(),
  maxDiscountPaise: z.number().int().positive().nullable().optional(),
  minSpendPaise: z.number().int().min(0),
  perUserLimit: z.number().int().positive().max(100),
  expiresAt: z.string().refine((s) => Number.isFinite(Date.parse(s)), {
    message: 'expiresAt must be a valid ISO timestamp'
  })
});

const patchCouponSchema = z.object({
  isActive: z.boolean()
});

export function createAdminRouter(db: AppDatabase, clock: ClockProvider): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db, clock);

  router.use(requireAuth, requireRole('ADMIN'));

  router.get('/products', (_req, res, next) => {
    try {
      const rows = db.raw
        .prepare(
          `SELECT id, sku, name, category, unit_label, unit_price_paise,
                  weight_grams, stock_qty, max_qty_per_order, is_active, updated_at
           FROM products
           ORDER BY stock_qty ASC, category ASC, name ASC`
        )
        .all() as unknown as Array<{
        id: number;
        sku: string;
        name: string;
        category: string;
        unit_label: string;
        unit_price_paise: number;
        weight_grams: number;
        stock_qty: number;
        max_qty_per_order: number;
        is_active: number;
        updated_at: string;
      }>;

      res.status(200).json({
        products: rows.map((p) => ({
          id: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category,
          unitLabel: p.unit_label,
          unitPricePaise: p.unit_price_paise,
          weightGrams: p.weight_grams,
          stockQty: p.stock_qty,
          maxQtyPerOrder: p.max_qty_per_order,
          isActive: p.is_active === 1,
          inStock: p.is_active === 1 && p.stock_qty > 0,
          updatedAt: p.updated_at
        }))
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/products/:id', (req, res, next) => {
    try {
      const productId = Number(req.params.id);
      if (!Number.isSafeInteger(productId) || productId <= 0) {
        throw new HttpError(400, 'INVALID_PRODUCT_ID', 'Product ID must be a positive integer');
      }
      const body = updateProductSchema.parse(req.body);

      const updated = db.runInTransaction(() => {
        const existing = db.raw
          .prepare('SELECT id, sku, stock_qty FROM products WHERE id = ?')
          .get(productId) as { id: number; sku: string; stock_qty: number } | undefined;
        if (!existing) {
          throw new HttpError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
        }

        const nowIso = clock.nowIso();
        const updates: string[] = ['updated_at = ?'];
        const params: Array<string | number> = [nowIso];

        if (body.stockQty !== undefined) {
          updates.push('stock_qty = ?');
          params.push(body.stockQty);
          const diff = body.stockQty - existing.stock_qty;
          if (diff !== 0) {
            const latestBatch = db.raw
              .prepare(
                `SELECT id, qty_available FROM inventory_batches
                 WHERE product_id = ?
                 ORDER BY expires_at DESC, id DESC LIMIT 1`
              )
              .get(productId) as { id: number; qty_available: number } | undefined;
            if (latestBatch) {
              const nextBatchQty = Math.max(0, latestBatch.qty_available + diff);
              db.raw
                .prepare('UPDATE inventory_batches SET qty_available = ? WHERE id = ?')
                .run(nextBatchQty, latestBatch.id);
            }
          }
        }
        if (body.unitPricePaise !== undefined) {
          updates.push('unit_price_paise = ?');
          params.push(body.unitPricePaise);
        }
        if (body.maxQtyPerOrder !== undefined) {
          updates.push('max_qty_per_order = ?');
          params.push(body.maxQtyPerOrder);
        }
        if (body.isActive !== undefined) {
          updates.push('is_active = ?');
          params.push(body.isActive ? 1 : 0);
        }

        params.push(productId);
        db.raw
          .prepare(`UPDATE products SET ${updates.join(', ')} WHERE id = ?`)
          .run(...params);

        const row = db.raw
          .prepare(
            `SELECT id, sku, name, category, unit_label, unit_price_paise,
                    weight_grams, stock_qty, max_qty_per_order, is_active, updated_at
             FROM products WHERE id = ?`
          )
          .get(productId) as {
          id: number;
          sku: string;
          name: string;
          category: string;
          unit_label: string;
          unit_price_paise: number;
          weight_grams: number;
          stock_qty: number;
          max_qty_per_order: number;
          is_active: number;
          updated_at: string;
        };

        return {
          id: row.id,
          sku: row.sku,
          name: row.name,
          category: row.category,
          unitLabel: row.unit_label,
          unitPricePaise: row.unit_price_paise,
          weightGrams: row.weight_grams,
          stockQty: row.stock_qty,
          maxQtyPerOrder: row.max_qty_per_order,
          isActive: row.is_active === 1,
          inStock: row.is_active === 1 && row.stock_qty > 0,
          updatedAt: row.updated_at
        };
      });

      res.status(200).json({ product: updated });
    } catch (err) {
      next(err);
    }
  });

  router.get('/coupons', (_req, res, next) => {
    try {
      const rows = db.raw
        .prepare(
          `SELECT c.*,
                  (SELECT COUNT(*) FROM coupon_redemptions cr WHERE cr.coupon_id = c.id) AS redemptions
           FROM coupons c
           ORDER BY c.id DESC`
        )
        .all() as unknown as Array<{
        id: number;
        code: string;
        description: string;
        discount_type: 'FLAT' | 'PERCENT';
        discount_value: number;
        max_discount_paise: number | null;
        min_spend_paise: number;
        per_user_limit: number;
        expires_at: string;
        is_active: number;
        redemptions: number;
      }>;

      res.status(200).json({
        coupons: rows.map((c) => ({
          id: c.id,
          code: c.code,
          description: c.description,
          discountType: c.discount_type,
          discountValue: c.discount_value,
          maxDiscountPaise: c.max_discount_paise,
          minSpendPaise: c.min_spend_paise,
          perUserLimit: c.per_user_limit,
          expiresAt: c.expires_at,
          isActive: c.is_active === 1,
          redemptions: c.redemptions
        }))
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/coupons', (req, res, next) => {
    try {
      const body = createCouponSchema.parse(req.body);
      const code = body.code.toUpperCase();

      if (body.discountType === 'PERCENT' && body.discountValue > 10000) {
        throw new HttpError(
          400,
          'INVALID_PERCENT_DISCOUNT',
          'Percentage discount in basis points cannot exceed 10000 (100%)'
        );
      }

      const existing = db.raw.prepare('SELECT id FROM coupons WHERE code = ?').get(code) as
        | { id: number }
        | undefined;
      if (existing) {
        throw new HttpError(409, 'COUPON_EXISTS', `Coupon ${code} already exists`);
      }

      const result = db.raw
        .prepare(
          `INSERT INTO coupons (
            code, description, discount_type, discount_value, max_discount_paise,
            min_spend_paise, per_user_limit, expires_at, is_active
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .run(
          code,
          body.description,
          body.discountType,
          body.discountValue,
          body.maxDiscountPaise ?? null,
          body.minSpendPaise,
          body.perUserLimit,
          new Date(Date.parse(body.expiresAt)).toISOString()
        );

      res.status(201).json({
        coupon: {
          id: Number(result.lastInsertRowid),
          code,
          description: body.description,
          discountType: body.discountType,
          discountValue: body.discountValue,
          maxDiscountPaise: body.maxDiscountPaise ?? null,
          minSpendPaise: body.minSpendPaise,
          perUserLimit: body.perUserLimit,
          expiresAt: new Date(Date.parse(body.expiresAt)).toISOString(),
          isActive: true,
          redemptions: 0
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/coupons/:id', (req, res, next) => {
    try {
      const couponId = Number(req.params.id);
      if (!Number.isSafeInteger(couponId) || couponId <= 0) {
        throw new HttpError(400, 'INVALID_COUPON_ID', 'Coupon ID must be a positive integer');
      }
      const body = patchCouponSchema.parse(req.body);
      const result = db.raw
        .prepare('UPDATE coupons SET is_active = ? WHERE id = ?')
        .run(body.isActive ? 1 : 0, couponId);
      if (result.changes === 0) {
        throw new HttpError(404, 'COUPON_NOT_FOUND', 'Coupon not found');
      }
      res.status(200).json({ ok: true, id: couponId, isActive: body.isActive });
    } catch (err) {
      next(err);
    }
  });

  router.get('/metrics', (_req, res, next) => {
    try {
      const orderAgg = db.raw
        .prepare(
          `SELECT COUNT(*) AS total_orders,
                  COALESCE(SUM(total_paid_paise), 0) AS gross_paid_paise,
                  COALESCE(SUM(refunded_paise), 0) AS total_refunded_paise,
                  COALESCE(SUM(additional_charged_paise), 0) AS total_additional_charged_paise,
                  COALESCE(SUM(delivery_fee_preserved), 0) AS preserved_free_delivery_count
           FROM orders`
        )
        .get() as {
        total_orders: number;
        gross_paid_paise: number;
        total_refunded_paise: number;
        total_additional_charged_paise: number;
        preserved_free_delivery_count: number;
      };

      const ordersByStatus = db.raw
        .prepare(`SELECT status, COUNT(*) AS cnt FROM orders GROUP BY status`)
        .all() as unknown as Array<{ status: string; cnt: number }>;

      const subsByStatus = db.raw
        .prepare(`SELECT status, COUNT(*) AS cnt FROM substitutions GROUP BY status`)
        .all() as unknown as Array<{ status: string; cnt: number }>;

      const refundsByReason = db.raw
        .prepare(
          `SELECT reason, fault_source, COUNT(*) AS cnt, COALESCE(SUM(amount_paise), 0) AS total_paise
           FROM refund_ledger
           GROUP BY reason, fault_source
           ORDER BY total_paise DESC`
        )
        .all() as unknown as Array<{
        reason: string;
        fault_source: 'STORE' | 'CUSTOMER';
        cnt: number;
        total_paise: number;
      }>;

      const lowStock = db.raw
        .prepare(
          `SELECT id, sku, name, stock_qty, unit_price_paise
           FROM products
           WHERE is_active = 1 AND stock_qty <= 2
           ORDER BY stock_qty ASC, name ASC`
        )
        .all() as unknown as Array<{
        id: number;
        sku: string;
        name: string;
        stock_qty: number;
        unit_price_paise: number;
      }>;

      res.status(200).json({
        generatedAt: clock.nowIso(),
        rules: {
          freeDeliveryThresholdPaise: BUSINESS_RULES.FREE_DELIVERY_THRESHOLD_PAISE,
          deliveryFeePaise: BUSINESS_RULES.DELIVERY_FEE_PAISE,
          bagWeightLimitGrams: BUSINESS_RULES.BAG_WEIGHT_LIMIT_GRAMS,
          maxOrderWeightGrams: BUSINESS_RULES.MAX_ORDER_WEIGHT_GRAMS,
          substitutionTimeoutSeconds: BUSINESS_RULES.SUBSTITUTION_TIMEOUT_SECONDS
        },
        orders: {
          total: orderAgg.total_orders,
          grossPaidPaise: orderAgg.gross_paid_paise,
          totalRefundedPaise: orderAgg.total_refunded_paise,
          totalAdditionalChargedPaise: orderAgg.total_additional_charged_paise,
          netRevenuePaise:
            orderAgg.gross_paid_paise -
            orderAgg.total_refunded_paise +
            orderAgg.total_additional_charged_paise,
          preservedFreeDeliveryCount: orderAgg.preserved_free_delivery_count,
          byStatus: Object.fromEntries(ordersByStatus.map((r) => [r.status, r.cnt]))
        },
        substitutions: Object.fromEntries(subsByStatus.map((r) => [r.status, r.cnt])),
        refundsByReason: refundsByReason.map((r) => ({
          reason: r.reason,
          faultSource: r.fault_source,
          count: r.cnt,
          totalPaise: r.total_paise
        })),
        lowStockProducts: lowStock.map((p) => ({
          id: p.id,
          sku: p.sku,
          name: p.name,
          stockQty: p.stock_qty,
          unitPricePaise: p.unit_price_paise
        }))
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
