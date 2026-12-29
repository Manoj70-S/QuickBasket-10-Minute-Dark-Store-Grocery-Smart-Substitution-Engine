# Sprint 3 Review & Retrospective

**Sprint Goal:** Deliver the Dark-Store Picker fulfillment queue, `+25%` capped substitute proposals, 120-second `ClockProvider`-driven countdown & timeout auto-refund, authenticated real-time SSE notifications, and live Shopper/Picker UIs.

## Sprint 3 Delivered Increment
- **Completed Stories:** US-09, US-10, US-11 (21 / 21 planned points; cumulative velocity: 56 pts across 3 sprints)
- **Demo Highlights:**
  - Full `R1`–`R5` substitution matrix verified end-to-end against HTTP API (`ACCEPT` cheaper refunds exact delta; `ACCEPT` equal ₹0; `ACCEPT` costlier within `+25%` charges delta; `>+25%` blocked `400`; `REJECT` preserves free delivery below `₹199`; `TIMEOUT` at `120s`/`121s` auto-refunds safely with zero extra charge).
  - Real-time authenticated SSE (`GET /api/events`) strictly isolates `SHOPPER` events by owner user ID while delivering dark-store events to `PICKER`/`ADMIN`.
  - Duplicate `Idempotency-Key` replay returns cached `200`; re-submitting with a new key after resolution returns `409 SUBSTITUTION_ALREADY_RESOLVED`.
  - `PACK` blocked (`409`) whenever pending substitutions or unpicked active items exist.

## Retrospective Notes
| Category | Observation |
|---|---|
| **What went well** | Using authenticated SSE (`GET /api/events` over `fetch` stream) avoided adding any third-party WebSocket dependency or extra Vite proxy config while still pushing instant order/substitution updates. Injecting `ManualClock` made `119s`/`120s`/`121s` timer tests instantaneous and flake-free. |
| **What slowed us down / risk** | `src/routes/picker.ts` branch coverage is `42.3%` because several defensive error branches (`GET /queue`, invalid IDs, duplicate pending sub) aren't yet explicitly asserted in `api.sprint3.test.ts`. |
| **Concrete Action for Sprint 4** | Add Admin CRUD/metrics routes + dashboard, close remaining branch-coverage gaps on `picker.ts`, author the `k6` load script & Playwright E2E spec (with mocked clock), and deliver the 5-minute Viva Demo Guide. |

## Burndown Snapshot (21 Points)
| Day | Remaining Points | Ideal |
|---|---|---|
| Day 1 | 21 | 21 |
| Day 2 | 15 | 16 |
| Day 3 | 9 | 10.5 |
| Day 4 | 3 | 5 |
| Day 5 | 0 | 0 |
