import { BUSINESS_RULES } from '../config/constants.js';
import type { AppDatabase } from './database.js';
import { hashPassword } from '../auth/crypto.js';
import type { ClockProvider } from '../domain/clock.js';

interface SeedProduct {
  sku: string;
  name: string;
  category: string;
  unitLabel: string;
  unitPricePaise: number;
  weightGrams: number;
  stockQty: number;
  maxQtyPerOrder: number;
  expiryDaysFromNow: number;
}

const SEED_PRODUCTS: SeedProduct[] = [
  { sku: 'DAI-MLK-1L', name: 'Full Cream Milk', category: 'Dairy', unitLabel: '1 L', unitPricePaise: 6600, weightGrams: 1030, stockQty: 1, maxQtyPerOrder: 6, expiryDaysFromNow: 2 },
  { sku: 'DAI-TND-1L', name: 'Toned Fresh Milk', category: 'Dairy', unitLabel: '1 L', unitPricePaise: 5600, weightGrams: 1020, stockQty: 14, maxQtyPerOrder: 6, expiryDaysFromNow: 3 },
  { sku: 'DAI-ORG-1L', name: 'Organic Cow Milk', category: 'Dairy', unitLabel: '1 L', unitPricePaise: 7800, weightGrams: 1030, stockQty: 8, maxQtyPerOrder: 4, expiryDaysFromNow: 4 },
  { sku: 'DAI-CUR-400', name: 'Classic Set Curd', category: 'Dairy', unitLabel: '400 g', unitPricePaise: 3800, weightGrams: 420, stockQty: 12, maxQtyPerOrder: 5, expiryDaysFromNow: 5 },
  { sku: 'DAI-PAN-200', name: 'Malai Paneer Cubes', category: 'Dairy', unitLabel: '200 g', unitPricePaise: 9200, weightGrams: 220, stockQty: 6, maxQtyPerOrder: 4, expiryDaysFromNow: 6 },
  { sku: 'BAK-WWB-400', name: 'Whole Wheat Bread', category: 'Bakery', unitLabel: '400 g', unitPricePaise: 4800, weightGrams: 410, stockQty: 10, maxQtyPerOrder: 4, expiryDaysFromNow: 4 },
  { sku: 'BAK-MLT-400', name: 'Multigrain Bread', category: 'Bakery', unitLabel: '400 g', unitPricePaise: 5800, weightGrams: 420, stockQty: 9, maxQtyPerOrder: 4, expiryDaysFromNow: 5 },
  { sku: 'PRD-BAN-6PC', name: 'Robusta Bananas', category: 'Produce', unitLabel: '6 pcs', unitPricePaise: 4500, weightGrams: 750, stockQty: 18, maxQtyPerOrder: 5, expiryDaysFromNow: 3 },
  { sku: 'PRD-TOM-500', name: 'Hybrid Tomatoes', category: 'Produce', unitLabel: '500 g', unitPricePaise: 3200, weightGrams: 520, stockQty: 20, maxQtyPerOrder: 6, expiryDaysFromNow: 4 },
  { sku: 'PRD-ONI-1KG', name: 'Nashik Red Onions', category: 'Produce', unitLabel: '1 kg', unitPricePaise: 5400, weightGrams: 1000, stockQty: 25, maxQtyPerOrder: 8, expiryDaysFromNow: 15 },
  { sku: 'STA-ATA-5KG', name: 'Chakki Fresh Atta', category: 'Staples', unitLabel: '5 kg', unitPricePaise: 24500, weightGrams: 5000, stockQty: 10, maxQtyPerOrder: 4, expiryDaysFromNow: 90 },
  { sku: 'STA-RIC-5KG', name: 'Basmati Rice Classic', category: 'Staples', unitLabel: '5 kg', unitPricePaise: 49900, weightGrams: 5000, stockQty: 7, maxQtyPerOrder: 4, expiryDaysFromNow: 180 },
  { sku: 'STA-OIL-1L', name: 'Sunflower Cooking Oil', category: 'Staples', unitLabel: '1 L', unitPricePaise: 14500, weightGrams: 940, stockQty: 15, maxQtyPerOrder: 5, expiryDaysFromNow: 120 },
  { sku: 'SNK-CHP-90G', name: 'Classic Salted Chips', category: 'Snacks', unitLabel: '90 g', unitPricePaise: 3500, weightGrams: 110, stockQty: 30, maxQtyPerOrder: 10, expiryDaysFromNow: 60 },
  { sku: 'BEV-COF-100', name: 'Instant Roast Coffee', category: 'Beverages', unitLabel: '100 g', unitPricePaise: 19900, weightGrams: 260, stockQty: 10, maxQtyPerOrder: 4, expiryDaysFromNow: 240 },
  { sku: 'BEV-OJU-1L', name: 'Cold Pressed Orange Juice', category: 'Beverages', unitLabel: '1 L', unitPricePaise: 13500, weightGrams: 1050, stockQty: 0, maxQtyPerOrder: 4, expiryDaysFromNow: 14 }
];

export function seedDatabase(db: AppDatabase, clock: ClockProvider): void {
  const nowIso = clock.nowIso();

  db.runInTransaction(() => {
    // Dark store
    db.raw
      .prepare(
        `INSERT OR IGNORE INTO dark_stores (
          code, name, free_delivery_threshold_paise, delivery_fee_paise,
          bag_weight_limit_grams, max_order_weight_grams, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        BUSINESS_RULES.DEFAULT_DARK_STORE_CODE,
        'Indiranagar Dark Store #01',
        BUSINESS_RULES.FREE_DELIVERY_THRESHOLD_PAISE,
        BUSINESS_RULES.DELIVERY_FEE_PAISE,
        BUSINESS_RULES.BAG_WEIGHT_LIMIT_GRAMS,
        BUSINESS_RULES.MAX_ORDER_WEIGHT_GRAMS,
        nowIso
      );

    const store = db.raw
      .prepare('SELECT id FROM dark_stores WHERE code = ?')
      .get(BUSINESS_RULES.DEFAULT_DARK_STORE_CODE) as { id: number };

    // Demo users (one per role)
    const users = [
      { email: 'shopper@quickbasket.local', password: 'Shopper@123', name: 'Asha Rao', role: 'SHOPPER' },
      { email: 'picker@quickbasket.local', password: 'Picker@123', name: 'Rohan Nair', role: 'PICKER' },
      { email: 'admin@quickbasket.local', password: 'Admin@123', name: 'Priya Menon', role: 'ADMIN' }
    ];

    const insertUser = db.raw.prepare(
      `INSERT OR IGNORE INTO users (email, password_hash, full_name, role, created_at)
       VALUES (?, ?, ?, ?, ?)`
    );
    for (const u of users) {
      insertUser.run(u.email, hashPassword(u.password), u.name, u.role, nowIso);
    }

    // Products + initial FEFO expiry batch
    const insertProduct = db.raw.prepare(
      `INSERT OR IGNORE INTO products (
        dark_store_id, sku, name, category, unit_label,
        unit_price_paise, weight_grams, stock_qty, max_qty_per_order, is_active, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    );
    const selectProduct = db.raw.prepare('SELECT id FROM products WHERE sku = ?');
    const insertBatch = db.raw.prepare(
      `INSERT OR IGNORE INTO inventory_batches (product_id, batch_code, qty_available, expires_at)
       VALUES (?, ?, ?, ?)`
    );

    for (const p of SEED_PRODUCTS) {
      insertProduct.run(
        store.id,
        p.sku,
        p.name,
        p.category,
        p.unitLabel,
        p.unitPricePaise,
        p.weightGrams,
        p.stockQty,
        p.maxQtyPerOrder,
        nowIso
      );
      const prodRow = selectProduct.get(p.sku) as { id: number };
      const expiresAt = new Date(clock.nowMs() + p.expiryDaysFromNow * 86400 * 1000).toISOString();
      insertBatch.run(prodRow.id, `B-${p.sku}-01`, p.stockQty, expiresAt);
    }

    // Coupons (used heavily from Sprint 2 onwards)
    const futureExpiry = new Date(clock.nowMs() + 90 * 86400 * 1000).toISOString();
    const pastExpiry = new Date(clock.nowMs() - 86400 * 1000).toISOString();

    const insertCoupon = db.raw.prepare(
      `INSERT OR IGNORE INTO coupons (
        code, description, discount_type, discount_value, max_discount_paise,
        min_spend_paise, per_user_limit, expires_at, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );

    insertCoupon.run('SAVE30', '₹30 off on orders ₹200+', 'FLAT', 3000, null, 20000, 2, futureExpiry);
    insertCoupon.run('FRESH10', '10% off (up to ₹75) on orders ₹300+', 'PERCENT', 1000, 7500, 30000, 1, futureExpiry);
    insertCoupon.run('EXPIRED10', 'Expired demo promo', 'FLAT', 2000, null, 10000, 5, pastExpiry);
  });
}
