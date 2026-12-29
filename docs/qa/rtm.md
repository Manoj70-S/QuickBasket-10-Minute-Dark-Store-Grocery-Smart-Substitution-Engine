# Requirements Traceability Matrix (RTM)

Status values reflect **verified execution only** — Sprints 2–4 rows stay `PLANNED` until implemented and executed.

| Story ID | Test ID | Description | Automated Test File | Sprint | Status |
|---|---|---|---|---|---|
| US-01 | TC-AUTH-01 | Register shopper, prevent role escalation, login, logout revokes token | `backend/src/__tests__/api.sprint1.test.ts` | S1 | PASS (2026-12-24) |
| US-01 | TC-AUTH-02 | Weak password / duplicate email rejected (`400`/`409`) | `backend/src/__tests__/api.sprint1.test.ts` | S1 | PASS (2026-12-24) |
| US-02 | TC-RBAC-01 | Unauthenticated requests return `401`; Picker/Admin blocked from Shopper cart (`403`) | `backend/src/__tests__/api.sprint1.test.ts` | S1 | PASS (2026-12-24) |
| US-03 | TC-CAT-01 | Catalog lists active SKUs, search/category filter, expiry metadata, detail/batch guards | `backend/src/__tests__/api.sprint1.test.ts` | S1 | PASS (2026-12-24) |
| US-04 | TC-CART-01 | Server ignores client-tampered price & rejects negative/zero/over-stock qty | `backend/src/__tests__/api.sprint1.test.ts` | S1 | PASS (2026-12-24) |
| US-04 | TC-CART-02 | Cart update (`PATCH qty=0` removes), delete item, clear cart | `backend/src/__tests__/api.sprint1.test.ts` | S1 | PASS (2026-12-24) |
| US-05 | TC-PRC-01 | Free delivery BVA (`19899`, `19900`, `19901`) & bag split (`4999`, `5000`, `5001`, `20000`, `20001`) | `backend/src/__tests__/pricing.test.ts` | S1 | PASS (2026-12-24) |
| US-05 | TC-UI-01 | Cart drawer displays free-delivery progress, bag count & 20 kg warning | `frontend/src/__tests__/CartDrawer.test.tsx` | S1 | PASS (2026-12-24) |
| US-06 | TC-CPN-01 | Coupon min-spend BVA, expiry, no-stacking & largest-remainder paise proration | `backend/src/__tests__/pricing.test.ts` | S1 (unit) | PASS (2026-12-24) |
| US-06 | TC-CPN-02 | Coupon API application, expiry, no-stacking & per-user limit | `backend/src/__tests__/api.sprint2.test.ts` | S2 | PASS (2026-12-24) |
| US-07 | TC-CONC-01 | 20 concurrent HTTP checkouts for `stock=1` -> 1x `201`, 19x `409`, DB `stock=0` + Idempotency replay | `backend/src/__tests__/api.sprint2.test.ts` | S2 | PASS (2026-12-24) |
| US-08 | TC-SEC-01 | IDOR checks (`403`), customer cancel post-`PACKED` blocked (`409`) & partial cancel fee rule | `backend/src/__tests__/api.sprint2.test.ts` | S2 | PASS (2026-12-24) |
| US-09..11 | TC-SUB-01 | Pure substitution decision table (R1–R5 + `+25%` cap) & timer expiry boundary (`119`/`120`/`121`s) | `backend/src/__tests__/pricing.test.ts` | S1 (unit) | PASS (2026-12-24) |
| US-09..11 | TC-SM-01 | Order state machine valid & invalid transitions | `backend/src/__tests__/stateMachine.test.ts` | S1 (unit) | PASS (2026-12-24) |
| US-10..11 | TC-SUB-02 | Live SSE substitution flow (`R1`–`R5`, `+25%` cap, `119s`/`120s`/`121s` timer, idempotency replay, SSE isolation) | `backend/src/__tests__/api.sprint3.test.ts` | S3 | PASS (2026-12-24) |
| US-10..11 | TC-UI-02 | OrdersView renders live substitution prompt, delta hint & preserved free delivery badge | `frontend/src/__tests__/OrdersView.test.tsx` | S3 | PASS (2026-12-24) |
| US-12 | TC-REF-01 | Cumulative partial refund precision (zero drift) & store vs customer delivery fee | `backend/src/__tests__/pricing.test.ts` | S1 (unit) | PASS (2026-12-24) |
| US-13 | TC-ADM-01 | Admin RBAC (`403`), inventory/coupon CRUD, refund ledger IDOR & exact paise metrics | `backend/src/__tests__/api.sprint4.test.ts` | S4 | PASS (2026-12-24) |
| US-13 | TC-UI-03 | AdminView renders KPIs, preserved fee count, refund breakdown, low-stock badge & coupons | `frontend/src/__tests__/AdminView.test.tsx` | S4 | PASS (2026-12-24) |
| US-09..11 | TC-PCK-02 | Picker hardening: queue, invalid IDs (`400`), wrong-state guards (`409`), duplicate pending sub (`409`) | `backend/src/__tests__/api.sprint4.test.ts` | S4 | PASS (2026-12-24) |
| US-14 | TC-E2E-01 | Playwright Shopper + Picker dual-role flow | `tests/e2e/quickbasket.spec.ts` | S4 | AUTHORED (requires Playwright browsers) |
| US-14 | TC-LOAD-01 | `k6` 100-VU peak catalog/cart load test (`p95 < 400ms`) | `tests/load/peak-traffic.js` | S4 | AUTHORED (requires `k6` CLI) |
| US-01..13 | SEL-TC01..09 | Data-driven Selenium WebDriver suite (Chrome 159, CSV/JSON external feeds, 7 WebDriver aspects, HTML/JSON/CSV reports) | `selenium-tests/src/run.mjs` | OEP-1 | PASS (9/9, 2026-12-24) |
