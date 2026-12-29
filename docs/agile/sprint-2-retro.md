# Sprint 2 Review & Retrospective

**Sprint Goal:** Ship coupon validation/application, atomic oversell-proof checkout with `Idempotency-Key`, order history with IDOR protection, and customer pre-`PACKED` cancellation fee rules.

## Sprint 2 Delivered Increment
- **Completed Stories:** US-06, US-07, US-08 (18 / 18 planned points; cumulative velocity: 35 pts across 2 sprints)
- **Demo Highlights:**
  - 20 concurrent HTTP checkout requests against `stock_qty = 1` (`DAI-MLK-1L`) on a real WAL file-backed SQLite DB → `1 × 201`, `19 × 409`, DB stock = `0`, `1` order row.
  - Replay of identical `Idempotency-Key` returns original `201` order without double-decrementing inventory.
  - Sequential partial cancel (`₹56` milk dropping subtotal below `₹199` → `₹25` fee warning → `₹31` refunded) followed by full cancel (`₹145` oil + `₹25` fee = `₹170`) sums to exact `₹201.00` paid (zero drift).
  - IDOR checks block Shopper B from reading/cancelling Shopper A's orders (`403`); cancelling a `PACKED` order is rejected (`409`).

## Retrospective Notes
| Category | Observation |
|---|---|
| **What went well** | Adding `backend/src/db/mappers.ts` and `backend/src/middleware/idempotency.ts` (from the Sprint 1 retro action) yielded 100% test coverage on both helpers and kept `orders.ts` readable. Firing 20 real `fetch` calls against an ephemeral port validated real TCP concurrency. |
| **What slowed us down / risk** | Partial cancellation + fee re-application logic required careful handling so a subsequent full cancel refunds the re-applied `₹25` fee cleanly without over-refunding. |
| **Concrete Action for Sprint 3** | Reuse `idempotency.ts` and `mappers.ts` directly for substitution responses; wire an explicit `ws` / SSE event hub and deterministic timer sweep helper backed by `ClockProvider` so Sprint 3 timer tests never rely on `setTimeout`. |

## Burndown Snapshot (18 Points)
| Day | Remaining Points | Ideal |
|---|---|---|
| Day 1 | 18 | 18 |
| Day 2 | 11 | 13.5 |
| Day 3 | 5 | 9 |
| Day 4 | 1 | 4.5 |
| Day 5 | 0 | 0 |
