# Sprint 1 Review & Retrospective

**Sprint Goal:** Establish pure testable domain rules, complete transactional SQLite schema, secure Auth/RBAC, dark-store catalog, and server-authoritative cart with delivery/bag meters.

## Sprint 1 Delivered Increment
- **Completed Stories:** US-01, US-02, US-03, US-04, US-05 (17 / 17 planned points)
- **Demo Highlights:**
  - Role login/logout (`SHOPPER`, `PICKER`, `ADMIN`) with revocable SHA-256 session tokens
  - Live dark-store catalog with search, category filter, stock badge, weight, and earliest expiry batch
  - Live Cart Drawer enforcing server-computed `₹199.00` free-delivery meter, `5.00 kg` bag-split counter, and `20.00 kg` hard-limit warning
  - Pure integer-paise domain engine unit-tested ahead of Sprint 2 checkout/refund wiring

## Retrospective Notes
| Category | Observation |
|---|---|
| **What went well** | Using Node 24's built-in `node:sqlite` eliminated Windows native C++ build friction while retaining full `CHECK` constraints, foreign keys, and `BEGIN IMMEDIATE` transactions. Pure domain modules made EP/BVA testing fast and deterministic. |
| **What slowed us down / risk** | SQLite `node:sqlite` returns null-prototype row objects; normalizing rows explicitly in DB mappers keeps deep-equality assertions clean. |
| **Concrete Action for Sprint 2** | Add shared API row-mapper helpers and enforce `Idempotency-Key` header validation middleware before writing checkout routes; add a 20-request concurrency stress test against a file-backed WAL database (not just `:memory:`) to prove real locking behavior. |

## Burndown Snapshot (17 Points)
| Day | Remaining Points | Ideal |
|---|---|---|
| Day 1 | 17 | 17 |
| Day 2 | 12 | 13 |
| Day 3 | 6 | 8.5 |
| Day 4 | 2 | 4 |
| Day 5 | 0 | 0 |
