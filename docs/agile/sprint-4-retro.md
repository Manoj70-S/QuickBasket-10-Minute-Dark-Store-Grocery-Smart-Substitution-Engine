# Sprint 4 Review & Retrospective (Final Sprint)

**Sprint Goal:** Ship Admin inventory/coupon management & financial metrics, immutable refund ledger endpoint, harden `picker.ts` branch coverage, author Playwright E2E & `k6` load scripts, and finalize the 5-minute Viva Demo Guide.

## Sprint 4 Delivered Increment
- **Completed Stories:** US-12, US-13, US-14 (15 / 15 planned points; **final cumulative velocity: 71 / 71 pts across 4 sprints**)
- **Demo Highlights:**
  - `GET /api/orders/:id/refunds` enforces owner/Admin RBAC (blocks Bob & Picker `403`).
  - Admin Dashboard shows exact integer-paise KPIs (Gross Paid, Refunded, Net Revenue, Preserved Free-Delivery Count), `STORE` vs `CUSTOMER` refund breakdown, low-stock inventory inline editor, and coupon creator/toggle.
  - `picker.ts` hardened from `72.65%` stmts / `42.3%` branches to **`87.50%` stmts / `71.87%` branches** (overall backend: **`89.98%` stmts / `79.91%` branches / `94.80%` funcs**).
  - Ready-to-run external scripts authored: `tests/e2e/quickbasket.spec.ts` (Playwright) and `tests/load/peak-traffic.js` (`k6`), plus `docs/qa/viva-demo-guide.md`.

## Retrospective Notes (4-Sprint Arc)
| Category | Observation |
|---|---|
| **What went well** | Pure integer-paise domain math + `ManualClock` kept all 38 automated Vitest tests (34 backend + 4 frontend) fast and flake-free from Sprint 1 through Sprint 4. Each sprint retro drove a concrete improvement in the next sprint (`mappers.ts` & `idempotency.ts` in S2, SSE + `ClockProvider` sweep in S3, `picker.ts` coverage hardening in S4). |
| **Residual gaps (honestly tracked)** | Playwright browser binaries and `k6` CLI are not installed in this environment, so `tests/e2e/quickbasket.spec.ts` and `tests/load/peak-traffic.js` are authored & ready for external execution; frontend component tests cover `CartDrawer`, `OrdersView`, and `AdminView` (leaving `AuthPanel`, `CatalogView`, `PickerView`, and `App` for E2E verification). |
| **Follow-up recommendation** | Install `@playwright/test` + Chromium and `k6` on the demo machine to run the dual-role E2E and 100-VU load checks before final submission. |

## Burndown Snapshot (15 Points)
| Day | Remaining Points | Ideal |
|---|---|---|
| Day 1 | 15 | 15 |
| Day 2 | 10 | 11.25 |
| Day 3 | 5 | 7.5 |
| Day 4 | 1 | 3.75 |
| Day 5 | 0 | 0 |
