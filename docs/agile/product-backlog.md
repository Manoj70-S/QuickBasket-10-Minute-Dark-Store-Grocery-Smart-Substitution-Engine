# Product Backlog & 4-Sprint Plan — QuickBasket

**Team:** 3 Developers (Backend, Frontend, QA/Full-Stack) · **Sprint Cadence:** 4 Sprints

## Epics
- **E1:** Authentication, RBAC & Dark-Store Catalog
- **E2:** Server-Authoritative Cart, Delivery & Bag Rules
- **E3:** Atomic Checkout, Oversell Lock & Coupon Engine
- **E4:** Picker Workflow & 2-Minute Smart Substitution Timer
- **E5:** Partial Refunds, Ledger Integrity, Admin Analytics & Hardening

## Prioritized Product Backlog & Sprint Allocation

| Story ID | Epic | Summary | Priority | Points | Sprint | Status |
|---|---|---|---|---|---|---|
| US-01 | E1 | Register/login/logout with hashed passwords & revocable sessions | P0 | 3 | S1 | Done |
| US-02 | E1 | Enforce RBAC (`SHOPPER`, `PICKER`, `ADMIN`) across API & UI | P0 | 3 | S1 | Done |
| US-03 | E1 | Browse dark-store products with search, category, stock & expiry info | P0 | 3 | S1 | Done |
| US-04 | E2 | Manage cart with server-recomputed paise totals & stock caps | P0 | 5 | S1 | Done |
| US-05 | E2 | Free delivery threshold (`₹199.00`) & bag split (`5.00 kg` / `20.00 kg` cap) | P0 | 3 | S1 | Done |
| US-06 | E3 | Apply/validate single non-stackable coupon (min spend, expiry, user cap) | P0 | 5 | S2 | Done |
| US-07 | E3 | Atomic transactional checkout preventing oversell (`stock = 1` race) | P0 | 8 | S2 | Done |
| US-08 | E3 | Order history, IDOR protection & pre-`PACKED` customer cancel fee rule | P0 | 5 | S2 | Done |
| US-09 | E4 | Picker queue, claim order, pick items & enforce `PACKED` guard | P0 | 5 | S3 | Done |
| US-10 | E4 | Flag out-of-stock, propose substitute (`+25%` cap) & start 120s timer | P0 | 8 | S3 | Done |
| US-11 | E4 | Shopper `ACCEPT`/`REJECT`/`TIMEOUT` resolution over SSE live events | P0 | 8 | S3 | Done |
| US-12 | E5 | Immutable partial refund ledger with proportional coupon math & preserved free delivery | P0 | 5 | S4 | Done |
| US-13 | E5 | Admin inventory/coupon CRUD & refund/defect metrics dashboard | P1 | 5 | S4 | Done |
| US-14 | E5 | Playwright E2E spec, k6 load script, Viva Demo Guide & CI release hardening | P0 | 5 | S4 | Done |

## Sprint Summaries
- **Sprint 1 (17 pts — Delivered):** Pure domain math (`money`, `clock`, `pricing`, `stateMachine`), complete SQLite schema + seed, Auth + RBAC, Dark-store catalog, Cart drawer with delivery & bag meters, unit/API/component tests, and GitHub Actions CI.
- **Sprint 2 (18 pts — Delivered):** Coupon validation API, atomic checkout (`BEGIN IMMEDIATE` + `Idempotency-Key` + FEFO batch deduction), 20-way concurrency oversell test over real localhost HTTP + WAL SQLite, order history/IDOR checks, customer partial/full cancellation with fee confirmation warning, and My Orders UI.
- **Sprint 3 (21 pts — Delivered):** Picker queue & fulfillment lifecycle API, zero-dependency authenticated SSE EventHub (`/api/events`), `+25%` substitute cap guard, 120s `ClockProvider`-driven timer sweep & auto-fallback, R1–R5 decision-table API tests, Picker queue UI, and live Shopper countdown card.
- **Sprint 4 (15 pts — Delivered):** `GET /api/orders/:id/refunds`, Admin inventory/coupon CRUD & live financial metrics API + dashboard UI, picker error-branch hardening (`42.3%` → `71.87%` branch coverage), Playwright dual-role E2E spec, `k6` load script, and 5-minute Viva Demo Guide. **Total delivered: 71 / 71 story points.**
