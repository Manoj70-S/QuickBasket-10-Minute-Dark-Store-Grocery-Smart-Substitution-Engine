# Section 1 — Architecture & Schema Blueprint

**QuickBasket** is a 10-minute dark-store grocery & smart substitution engine engineered for deterministic financial math (integer paise), serialized transactional oversell prevention, and high automated testability.

## 1. Repository Structure

```text
QuickBasket/
├── package.json                  # npm workspaces root
├── .github/workflows/ci.yml      # Typecheck + tests + coverage + build gate
├── docs/
│   ├── architecture.md           # This blueprint
│   ├── agile/                    # Backlog, 4-sprint plan, Gherkin stories, DoR/DoD, Retro
│   └── qa/                       # Test plan, EP/BVA, decision table, RTM, defect log
├── backend/
│   ├── src/
│   │   ├── config/constants.ts   # Business thresholds (integer paise, grams, seconds)
│   │   ├── domain/               # Pure side-effect-free modules
│   │   │   ├── clock.ts          # Injectable ClockProvider (SystemClock / ManualClock)
│   │   │   ├── money.ts          # Integer-paise validation & formatting
│   │   │   ├── pricing.ts        # Subtotal, delivery, bags, coupon proration, refund/substitution math
│   │   │   └── stateMachine.ts   # Order transition guard matrix
│   │   ├── db/
│   │   │   ├── schema.ts         # Complete SQLite DDL (FKs, CHECK constraints, indexes)
│   │   │   ├── database.ts       # node:sqlite connection + BEGIN IMMEDIATE transaction helper
│   │   │   └── seed.ts           # Deterministic seed (3 roles, dark store, 16 SKUs, coupons)
│   │   ├── middleware/           # Auth/session RBAC + structured error handler
│   │   ├── routes/               # Express routers (Sprint 1: auth, products, cart)
│   │   ├── app.ts                # Testable Express app factory
│   │   └── server.ts             # Runtime bootstrap
│   └── __tests__/                # Vitest unit & Supertest API tests
└── frontend/
    └── src/
        ├── types.ts              # Shared DTO interfaces
        ├── api.ts                # Typed REST client
        ├── components/           # AuthPanel, CatalogView, CartDrawer (S1); Picker/Admin (S3-S4)
        └── __tests__/            # Vitest + React Testing Library tests
```

## 2. Database Schema (SQLite via `node:sqlite`)

All tables enforce `PRAGMA foreign_keys = ON;`, `PRAGMA journal_mode = WAL;`, and `CHECK` constraints so invalid states (negative stock, negative prices, illegal roles) are rejected at the storage layer as defense-in-depth.

| Table | Key Columns & Constraints | Purpose |
|---|---|---|
| `dark_stores` | `id PK`, `code UNIQUE`, `name`, `free_delivery_threshold_paise CHECK (>=0)`, `delivery_fee_paise`, `bag_weight_limit_grams CHECK (>0)`, `max_order_weight_grams CHECK (>0)` | Dark-store config thresholds |
| `users` | `id PK`, `email UNIQUE`, `password_hash`, `full_name`, `role CHECK IN ('SHOPPER','PICKER','ADMIN')` | Role-based accounts (`scrypt` salted hash) |
| `sessions` | `token_hash PK`, `user_id FK -> users`, `expires_at`, `created_at` | Revocable server-side auth sessions (SHA-256 hash stored) |
| `products` | `id PK`, `dark_store_id FK`, `sku UNIQUE`, `name`, `category`, `unit_label`, `unit_price_paise CHECK (>0)`, `weight_grams CHECK (>0)`, `stock_qty CHECK (>=0)`, `max_qty_per_order CHECK (>0)`, `is_active` | Dark-store SKUs with non-negative stock invariant |
| `inventory_batches` | `id PK`, `product_id FK`, `batch_code UNIQUE`, `qty_available CHECK (>=0)`, `expires_at` | FEFO expiry batch tracking |
| `coupons` | `id PK`, `code UNIQUE`, `discount_type CHECK IN ('FLAT','PERCENT')`, `discount_value CHECK (>0)`, `max_discount_paise`, `min_spend_paise CHECK (>=0)`, `per_user_limit CHECK (>0)`, `expires_at`, `is_active` | Non-stackable promo rules |
| `coupon_redemptions` | `id PK`, `coupon_id FK`, `user_id FK`, `order_id FK`, `discount_paise`, `UNIQUE(coupon_id, order_id)` | Enforces per-user usage limit |
| `carts` | `id PK`, `user_id UNIQUE FK`, `dark_store_id FK`, `coupon_code`, `updated_at` | Server-authoritative shopper cart |
| `cart_items` | `cart_id FK`, `product_id FK`, `quantity CHECK (>0)`, `PRIMARY KEY(cart_id, product_id)` | Cart line items (price/weight always joined from `products`) |
| `orders` | `id PK`, `user_id FK`, `dark_store_id FK`, `picker_id FK NULL`, `status CHECK (...)`, `original_subtotal_paise`, `discount_paise`, `delivery_fee_paise`, `total_paid_paise`, `refunded_paise`, `total_weight_grams`, `bag_count`, `coupon_code`, `delivery_fee_preserved`, `created_at`, `updated_at` | Snapshot of finalized order & live financial totals |
| `order_items` | `id PK`, `order_id FK`, `product_id FK`, `product_name_snapshot`, `unit_price_paise`, `weight_grams`, `ordered_qty`, `picked_qty`, `refunded_qty`, `allocated_discount_paise`, `refunded_paise`, `line_status` | Line-level snapshots + refund tracking |
| `substitutions` | `id PK`, `order_id FK`, `order_item_id FK`, `original_product_id FK`, `substitute_product_id FK`, `affected_qty`, `original_unit_paise`, `substitute_unit_paise`, `price_delta_paise`, `status CHECK IN ('PENDING','ACCEPTED','REJECTED','TIMED_OUT')`, `expires_at`, `resolved_at` | 2-minute live substitution state & audit |
| `refund_ledger` | `id PK`, `order_id FK`, `order_item_id FK NULL`, `reason CHECK (...)`, `fault_source CHECK IN ('STORE','CUSTOMER')`, `amount_paise CHECK (>=0)`, `delivery_fee_adjustment_paise`, `note`, `created_at` | Immutable append-only refund & adjustment trail |
| `idempotency_keys` | `scope`, `user_id FK`, `key`, `response_status`, `response_body`, `created_at`, `PRIMARY KEY(scope, user_id, key)` | Guarantees idempotent checkout & substitution actions |

### Concurrency Invariant (Sprint 2 Checkout)
Inside `db.transaction()` using `BEGIN IMMEDIATE`:
```sql
UPDATE products
SET stock_qty = stock_qty - ?, updated_at = ?
WHERE id = ? AND is_active = 1 AND stock_qty >= ?;
```
Check `result.changes === 1`. If `0`, roll back the entire transaction and return `409 OUT_OF_STOCK`. Under 20 parallel requests against `stock_qty = 1`, SQLite serializes the write lock so **exactly 1 returns `201`** and **19 return `409`**, leaving `stock_qty = 0`.

## 3. Order State-Transition Matrix

| Current State | Allowed Next States | Actor(s) | Invalid Example (Blocked with `409`) |
|---|---|---|---|
| `CART` | `PLACED` | `SHOPPER` | `CART -> PACKED` |
| `PLACED` | `PICKING`, `CANCELLED` | `PICKER`, `SHOPPER` (cancel) | `PLACED -> DELIVERED` |
| `PICKING` | `SUBSTITUTION_PENDING`, `PACKED`, `CANCELLED` | `PICKER`, `SHOPPER` (cancel) | `PICKING -> OUT_FOR_DELIVERY` |
| `SUBSTITUTION_PENDING` | `PICKING`, `PACKED`, `CANCELLED` | `SHOPPER`, `SYSTEM` (timeout) | `SUBSTITUTION_PENDING -> DELIVERED` |
| `PACKED` | `OUT_FOR_DELIVERY` | `PICKER`, `ADMIN` | `PACKED -> CANCELLED` (cutoff passed) |
| `OUT_FOR_DELIVERY` | `DELIVERED` | `PICKER`, `ADMIN` | `OUT_FOR_DELIVERY -> CANCELLED` |
| `DELIVERED` | *(terminal)* | — | Any transition |
| `CANCELLED` | *(terminal)* | — | Any transition |

`PARTIALLY_REFUNDED` is tracked as an orthogonal financial/ledger flag (`orders.refunded_paise > 0 && status !== 'CANCELLED'`) so fulfillment continues smoothly without losing delivery state.

## 4. Exact Integer-Paise Pricing, Coupon & Refund Formulas

- **Constants:**
  - Free delivery threshold: `19900` paise (`₹199.00`); fee below threshold: `2500` paise (`₹25.00`).
  - Bag weight limit: `5000` g (`5.00 kg`); max order weight: `20000` g (`20.00 kg`).
  - `bagCount = totalWeightGrams === 0 ? 0 : Math.ceil(totalWeightGrams / 5000)`.
  - Substitution window: `120` seconds (via injectable `ClockProvider`).
  - Max costlier substitute cap: `+25%` (`Math.floor((originalUnitPaise * 12500) / 10000)`).

- **Proportional Coupon Allocation (Largest Remainder Method — zero drift):**
  Given line totals `L_i = u_i * q_i`, subtotal `S = sum(L_i) > 0`, and discount `D` (`0 <= D <= S`):
  1. `floor_i = Math.floor((D * L_i) / S)` and `rem_i = (D * L_i) % S`.
  2. Remainder paise `R = D - sum(floor_i)` (`0 <= R < n`).
  3. Sort items by `rem_i` DESC, tie-break by `lineId` ASC; add `+1` paise to the first `R` lines.
  4. **Invariant:** `sum(allocatedDiscount_i) === D`, and net paid for line `i` is `P_i = L_i - allocatedDiscount_i >= 0`.

- **Cumulative Partial Refund (Line `i`, qty `q_i`, previously refunded `k_prev` / `a_prev`):**
  1. `k_cum = k_prev + k_refund`.
  2. `cumTarget = k_cum === q_i ? P_i : Math.floor((P_i * k_cum) / q_i)`.
  3. `refundThisCall = cumTarget - a_prev`.
  4. **Invariant:** Refunding `q_i` units one-by-one yields `exact P_i`; total order refund never exceeds `S - D`.

- **Delivery Fee Recalculation:**
  - `STORE` fault (`OUT_OF_STOCK`, `REJECT`, `TIMEOUT`): if original delivery fee was `0`, it **remains `0`** even when remaining gross subtotal drops below `19900`.
  - `CUSTOMER` cancellation: if original delivery fee was `0` and remaining active gross subtotal is `> 0 && < 19900`, re-apply `2500` paise fee (deducted from refund, clamped at `>= 0`). If remaining active gross subtotal is `0` (entire order cancelled), refund delivery fee too if originally charged.

- **Substitution Adjustment:**
  - `ACCEPT` cheaper: refund `max(0, netPaidForAffected - max(0, subLineGross - allocatedDiscountForAffected))`. (Equals exact price difference when no coupon is active; never exceeds net paid when discounted.)
  - `ACCEPT` equal: `₹0` adjustment.
  - `ACCEPT` costlier (within `+25%` cap): charge exact `subLineGross - origLineGross` (requires explicit `ACCEPT`).
  - `REJECT` or `TIMEOUT`: refund exact `netPaidForAffected`; never charge extra on timeout.

## 5. REST & WebSocket Endpoint Plan

| Sprint | Method & Path | Role | Description |
|---|---|---|---|
| S1 | `POST /api/auth/register` | Public | Register `SHOPPER` account |
| S1 | `POST /api/auth/login` | Public | Issue revocable Bearer session token |
| S1 | `POST /api/auth/logout` | Auth | Revoke current session token |
| S1 | `GET /api/auth/me` | Auth | Current authenticated user profile |
| S1 | `GET /api/products` | Auth | List dark-store catalog (search, category, active stock, earliest expiry) |
| S1 | `GET /api/products/:id` | Auth | Single SKU details + expiry batches |
| S1 | `GET /api/cart` | `SHOPPER` | Server-computed cart, delivery fee, gap, bag split & weight warnings |
| S1 | `POST /api/cart/items` | `SHOPPER` | Add/increment item (qty validated server-side against max & stock) |
| S1 | `PATCH /api/cart/items/:productId` | `SHOPPER` | Set exact qty (`0` removes) |
| S1 | `DELETE /api/cart/items/:productId` | `SHOPPER` | Remove item from cart |
| S1 | `DELETE /api/cart` | `SHOPPER` | Clear cart |
| S2 | `POST /api/cart/coupon` / `DELETE /api/cart/coupon` | `SHOPPER` | Validate/apply or clear coupon |
| S2 | `POST /api/orders/checkout` | `SHOPPER` | Atomic checkout (`Idempotency-Key` header required) |
| S2 | `GET /api/orders` / `GET /api/orders/:id` | Owner / Picker / Admin | Order history & detail (strict IDOR guard) |
| S2 | `POST /api/orders/:id/cancel` | Owner | Cancel pre-`PACKED` order or partial item (customer fault fee rule) |
| S3 | `GET /api/picker/queue` | `PICKER`, `ADMIN` | Claimable & assigned dark-store orders |
| S3 | `POST /api/picker/orders/:id/claim` | `PICKER` | Move `PLACED -> PICKING` |
| S3 | `POST /api/picker/orders/:id/items/:itemId/pick` | `PICKER` | Confirm item picked |
| S3 | `POST /api/picker/orders/:id/items/:itemId/out-of-stock` | `PICKER` | Propose substitute & start 120s timer |
| S3 | `POST /api/picker/orders/:id/pack` | `PICKER` | Complete picking -> `PACKED` (blocked while substitution pending) |
| S3 | `POST /api/orders/:id/substitutions/:subId/respond` | Owner | `ACCEPT` or `REJECT` (idempotent; clock-checked) |
| S3 | `WS /ws` | Auth | Live events: `substitution.proposed`, `substitution.resolved`, `order.updated` |
| S4 | `GET /api/orders/:id/refunds` | Owner / Admin | Immutable itemized refund ledger |
| S4 | `PATCH /api/admin/products/:id` | `ADMIN` | Adjust stock, price, active flag |
| S4 | `POST /api/admin/coupons` / `GET /api/admin/metrics` | `ADMIN` | Manage coupons & refund/substitution metrics |
