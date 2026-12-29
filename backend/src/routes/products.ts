import { Router } from 'express';
import { BUSINESS_RULES } from '../config/constants.js';
import type { AppDatabase } from '../db/database.js';
import type { ClockProvider } from '../domain/clock.js';
import { createAuthMiddleware, HttpError } from '../middleware/auth.js';

interface ProductRow {
  id: number;
  sku: string;
  name: string;
  category: string;
  unit_label: string;
  unit_price_paise: number;
  weight_grams: number;
  stock_qty: number;
  max_qty_per_order: number;
  earliest_expiry_at: string | null;
}

function mapProduct(row: ProductRow) {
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
    inStock: row.stock_qty > 0,
    earliestExpiryAt: row.earliest_expiry_at
  };
}

export function createProductsRouter(db: AppDatabase, clock: ClockProvider): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db, clock);

  router.use(requireAuth);

  router.get('/', (req, res, next) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
      const inStockOnly = req.query.inStockOnly === 'true';

      const store = db.raw
        .prepare(
          `SELECT id, code, name, free_delivery_threshold_paise, delivery_fee_paise,
                  bag_weight_limit_grams, max_order_weight_grams
           FROM dark_stores
           WHERE code = ?`
        )
        .get(BUSINESS_RULES.DEFAULT_DARK_STORE_CODE) as
        | {
            id: number;
            code: string;
            name: string;
            free_delivery_threshold_paise: number;
            delivery_fee_paise: number;
            bag_weight_limit_grams: number;
            max_order_weight_grams: number;
          }
        | undefined;

      if (!store) {
        throw new HttpError(404, 'DARK_STORE_NOT_FOUND', 'Configured dark store not found');
      }

      const conditions: string[] = ['p.dark_store_id = ?', 'p.is_active = 1'];
      const params: Array<string | number> = [store.id];

      if (category && category !== 'All') {
        conditions.push('p.category = ?');
        params.push(category);
      }
      if (search) {
        conditions.push('(LOWER(p.name) LIKE ? OR LOWER(p.sku) LIKE ?)');
        const like = `%${search.toLowerCase()}%`;
        params.push(like, like);
      }
      if (inStockOnly) {
        conditions.push('p.stock_qty > 0');
      }

      const sql = `
        SELECT p.id, p.sku, p.name, p.category, p.unit_label,
               p.unit_price_paise, p.weight_grams, p.stock_qty, p.max_qty_per_order,
               (
                 SELECT MIN(b.expires_at)
                 FROM inventory_batches b
                 WHERE b.product_id = p.id AND b.qty_available > 0
               ) AS earliest_expiry_at
        FROM products p
        WHERE ${conditions.join(' AND ')}
        ORDER BY p.category ASC, p.name ASC
      `;

      const rows = db.raw.prepare(sql).all(...params) as unknown as ProductRow[];
      const categories = (
        db.raw
          .prepare(
            `SELECT DISTINCT category FROM products
             WHERE dark_store_id = ? AND is_active = 1
             ORDER BY category ASC`
          )
          .all(store.id) as unknown as Array<{ category: string }>
      ).map((r) => r.category);

      res.status(200).json({
        darkStore: {
          code: store.code,
          name: store.name,
          freeDeliveryThresholdPaise: store.free_delivery_threshold_paise,
          deliveryFeePaise: store.delivery_fee_paise,
          bagWeightLimitGrams: store.bag_weight_limit_grams,
          maxOrderWeightGrams: store.max_order_weight_grams
        },
        categories,
        products: rows.map(mapProduct)
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id <= 0) {
        throw new HttpError(400, 'INVALID_PRODUCT_ID', 'Product ID must be a positive integer');
      }

      const row = db.raw
        .prepare(
          `SELECT p.id, p.sku, p.name, p.category, p.unit_label,
                  p.unit_price_paise, p.weight_grams, p.stock_qty, p.max_qty_per_order,
                  (
                    SELECT MIN(b.expires_at)
                    FROM inventory_batches b
                    WHERE b.product_id = p.id AND b.qty_available > 0
                  ) AS earliest_expiry_at
           FROM products p
           WHERE p.id = ? AND p.is_active = 1`
        )
        .get(id) as ProductRow | undefined;

      if (!row) {
        throw new HttpError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
      }

      const batches = db.raw
        .prepare(
          `SELECT batch_code, qty_available, expires_at
           FROM inventory_batches
           WHERE product_id = ?
           ORDER BY expires_at ASC`
        )
        .all(id) as unknown as Array<{
        batch_code: string;
        qty_available: number;
        expires_at: string;
      }>;

      res.status(200).json({
        product: {
          ...mapProduct(row),
          batches: batches.map((b) => ({
            batchCode: b.batch_code,
            qtyAvailable: b.qty_available,
            expiresAt: b.expires_at
          }))
        }
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
