export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS dark_stores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  free_delivery_threshold_paise INTEGER NOT NULL CHECK (free_delivery_threshold_paise >= 0),
  delivery_fee_paise INTEGER NOT NULL CHECK (delivery_fee_paise >= 0),
  bag_weight_limit_grams INTEGER NOT NULL CHECK (bag_weight_limit_grams > 0),
  max_order_weight_grams INTEGER NOT NULL CHECK (max_order_weight_grams > 0),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('SHOPPER', 'PICKER', 'ADMIN')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dark_store_id INTEGER NOT NULL,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  unit_label TEXT NOT NULL,
  unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise > 0),
  weight_grams INTEGER NOT NULL CHECK (weight_grams > 0),
  stock_qty INTEGER NOT NULL CHECK (stock_qty >= 0),
  max_qty_per_order INTEGER NOT NULL CHECK (max_qty_per_order > 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  updated_at TEXT NOT NULL,
  FOREIGN KEY (dark_store_id) REFERENCES dark_stores(id)
);
CREATE INDEX IF NOT EXISTS idx_products_store_cat ON products(dark_store_id, category);

CREATE TABLE IF NOT EXISTS inventory_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  batch_code TEXT NOT NULL UNIQUE,
  qty_available INTEGER NOT NULL CHECK (qty_available >= 0),
  expires_at TEXT NOT NULL,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_batches_product_expiry ON inventory_batches(product_id, expires_at);

CREATE TABLE IF NOT EXISTS coupons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('FLAT', 'PERCENT')),
  discount_value INTEGER NOT NULL CHECK (discount_value > 0),
  max_discount_paise INTEGER CHECK (max_discount_paise IS NULL OR max_discount_paise > 0),
  min_spend_paise INTEGER NOT NULL CHECK (min_spend_paise >= 0),
  per_user_limit INTEGER NOT NULL CHECK (per_user_limit > 0),
  expires_at TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
);

CREATE TABLE IF NOT EXISTS carts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE,
  dark_store_id INTEGER NOT NULL,
  coupon_code TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (dark_store_id) REFERENCES dark_stores(id)
);

CREATE TABLE IF NOT EXISTS cart_items (
  cart_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (cart_id, product_id),
  FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  dark_store_id INTEGER NOT NULL,
  picker_id INTEGER,
  status TEXT NOT NULL CHECK (status IN ('PLACED', 'PICKING', 'SUBSTITUTION_PENDING', 'PACKED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
  original_subtotal_paise INTEGER NOT NULL CHECK (original_subtotal_paise >= 0),
  discount_paise INTEGER NOT NULL CHECK (discount_paise >= 0),
  delivery_fee_paise INTEGER NOT NULL CHECK (delivery_fee_paise >= 0),
  total_paid_paise INTEGER NOT NULL CHECK (total_paid_paise >= 0),
  refunded_paise INTEGER NOT NULL DEFAULT 0 CHECK (refunded_paise >= 0),
  additional_charged_paise INTEGER NOT NULL DEFAULT 0 CHECK (additional_charged_paise >= 0),
  total_weight_grams INTEGER NOT NULL CHECK (total_weight_grams >= 0),
  bag_count INTEGER NOT NULL CHECK (bag_count >= 0),
  coupon_code TEXT,
  delivery_fee_preserved INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee_preserved IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (dark_store_id) REFERENCES dark_stores(id),
  FOREIGN KEY (picker_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  product_name_snapshot TEXT NOT NULL,
  unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise > 0),
  weight_grams INTEGER NOT NULL CHECK (weight_grams > 0),
  ordered_qty INTEGER NOT NULL CHECK (ordered_qty > 0),
  picked_qty INTEGER NOT NULL DEFAULT 0 CHECK (picked_qty >= 0),
  refunded_qty INTEGER NOT NULL DEFAULT 0 CHECK (refunded_qty >= 0),
  allocated_discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (allocated_discount_paise >= 0),
  refunded_paise INTEGER NOT NULL DEFAULT 0 CHECK (refunded_paise >= 0),
  line_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (line_status IN ('PENDING', 'PICKED', 'OUT_OF_STOCK', 'SUBSTITUTED', 'REFUNDED', 'CANCELLED')),
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE TABLE IF NOT EXISTS coupon_redemptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  coupon_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  order_id INTEGER NOT NULL,
  discount_paise INTEGER NOT NULL CHECK (discount_paise >= 0),
  redeemed_at TEXT NOT NULL,
  UNIQUE (coupon_id, order_id),
  FOREIGN KEY (coupon_id) REFERENCES coupons(id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (order_id) REFERENCES orders(id)
);
CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_user ON coupon_redemptions(coupon_id, user_id);

CREATE TABLE IF NOT EXISTS substitutions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  order_item_id INTEGER NOT NULL,
  original_product_id INTEGER NOT NULL,
  substitute_product_id INTEGER NOT NULL,
  affected_qty INTEGER NOT NULL CHECK (affected_qty > 0),
  original_unit_paise INTEGER NOT NULL CHECK (original_unit_paise > 0),
  substitute_unit_paise INTEGER NOT NULL CHECK (substitute_unit_paise > 0),
  price_delta_paise INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'TIMED_OUT')),
  expires_at TEXT NOT NULL,
  resolved_at TEXT,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE,
  FOREIGN KEY (original_product_id) REFERENCES products(id),
  FOREIGN KEY (substitute_product_id) REFERENCES products(id)
);

CREATE TABLE IF NOT EXISTS refund_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  order_item_id INTEGER,
  reason TEXT NOT NULL CHECK (reason IN ('OUT_OF_STOCK', 'SUB_REJECTED', 'SUB_TIMED_OUT', 'SUB_CHEAPER_DELTA', 'CUSTOMER_CANCEL')),
  fault_source TEXT NOT NULL CHECK (fault_source IN ('STORE', 'CUSTOMER')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  delivery_fee_adjustment_paise INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (order_item_id) REFERENCES order_items(id)
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  scope TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  key TEXT NOT NULL,
  response_status INTEGER NOT NULL,
  response_body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (scope, user_id, key),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
`;
