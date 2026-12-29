# Master Test Plan — QuickBasket

## 1. Objectives & Scope
Verify functional correctness, financial precision (zero paise drift), transactional oversell safety, real-time substitution expiry behavior, RBAC/security isolation, and acceptable peak load latency across 4 Agile sprints.

## 2. Test Pyramid & Tooling
| Layer | Tooling | Target | Sprint Introduced |
|---|---|---|---|
| **Unit Tests** | Vitest | Pure domain modules (`money`, `clock`, `pricing`, `stateMachine`) | S1 |
| **Component Tests** | Vitest + React Testing Library | Threshold UI rendering (free-delivery bar, bag split, warnings) | S1 |
| **API / Integration Tests** | Supertest + isolated temp SQLite DB | Auth, RBAC, catalog, cart tampering, IDOR, atomic checkout | S1 (Auth/Catalog/Cart), S2 (Checkout/Cancel) |
| **Concurrency Tests** | `Promise.all` against WAL SQLite DB | 20 simultaneous checkouts for `stock_qty = 1` | S2 |
| **E2E Tests** | Playwright (controllable clock) | Shopper + Picker side-by-side substitution & refund flows | S3–S4 |
| **Load Tests** | `k6` | 100 concurrent browsers + 30 burst checkouts (p95 < 400ms) | S4 |

## 3. Test Environments & Determinism
- Backend API tests spin up a fresh isolated SQLite file in OS temp dir per suite using `createApp({ dbPath, clock })`.
- `ClockProvider` defaults to `SystemClock` in runtime and `ManualClock` in tests so 120-second substitution timers execute in milliseconds with zero flakiness.

## 4. Entry & Exit Criteria
- **Entry:** Story meets DoR; local build compiles with strict TypeScript.
- **Exit (per Sprint):** 100% pass rate on automated suites, zero unresolved Critical/High defects in `defect-log.md`, coverage >= 85% statements / >= 80% branches on `backend/src/domain/`, CI workflow green.

## 5. Out of Scope
- Real external payment gateway settlement, live courier GPS/maps, and SMS/push gateways.
