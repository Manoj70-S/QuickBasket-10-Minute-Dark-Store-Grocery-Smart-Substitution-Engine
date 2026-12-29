# QuickBasket — 10-Minute Dark-Store Grocery & Smart Substitution Engine

Full-stack quick-commerce project built incrementally across **4 Agile sprints** with **integer-paise financial invariants**, **injectable clock testability**, **atomic SQLite transactions** (via Node 24 built-in `node:sqlite`), and a multi-layer automated test pyramid.

## Current Status: **All 4 Sprints Complete (71 / 71 story points delivered)**
- **Sprint 1:** Architecture Blueprint, Agile/QA docs, pure integer-paise domain engine, full SQLite schema + seed, Auth/RBAC, Dark-store catalog, Cart Drawer (`₹199` free-delivery bar + `5 kg` bag split), CI workflow.
- **Sprint 2:** Coupon API (min spend, expiry, no-stacking, per-user cap), atomic `BEGIN IMMEDIATE` checkout with `Idempotency-Key`, 20-way concurrent HTTP oversell test (`1 × 201`, `19 × 409`, DB `stock = 0`), order history/IDOR protection, and customer partial/full cancellation fee rules.
- **Sprint 3:** Dark-store Picker queue & fulfillment lifecycle, `+25%` capped substitute proposals, 120s `ClockProvider` timer sweep & auto-fallback, authenticated SSE live events (`/api/events`), Picker Queue UI & Shopper live countdown card.
- **Sprint 4:** `GET /api/orders/:id/refunds`, Admin inventory/coupon CRUD & exact paise metrics dashboard, picker hardening tests, Playwright E2E spec (`tests/e2e/quickbasket.spec.ts`), `k6` load test (`tests/load/peak-traffic.js`), and 5-minute Viva Demo Guide (`docs/qa/viva-demo-guide.md`).

## Prerequisites
- Node.js `>= 24.0.0` (uses built-in `node:sqlite` — zero native build tools required on Windows)
- npm `>= 10`

## Quick Start — One Command (Vitest + Data-Driven Selenium + Opens App)
Double-click **`start-quickbasket.bat`** OR run in Windows PowerShell:
```powershell
npm start
```
This automatically installs dependencies (if missing), seeds a fresh session SQLite DB (`backend/data/quickbasket-session.db`), executes **all 38 Vitest tests with coverage**, starts both backend (`http://localhost:4000`) and frontend (`http://localhost:5173`), executes **all 9 data-driven Chrome Selenium WebDriver scenarios** (all inputs loaded from `selenium-tests/data/*.csv` & `*.json`), opens **both** the live app and the **HTML Selenium Report** (`selenium-tests/reports/selenium-report.html`), and cleanly stops both servers when you press `Ctrl+C`.

Run Selenium alone against a running server:
```powershell
npm run test:selenium
npm run test:selenium:headless
```

Or run backend and frontend separately in two PowerShell terminals:
```powershell
# Terminal 1 (API on http://localhost:4000)
npm run dev:backend

# Terminal 2 (UI on http://localhost:5173)
npm run dev:frontend
```

## Demo Accounts (Seeded by `npm run seed`)
| Role | Email | Password |
|---|---|---|
| Shopper | `shopper@quickbasket.local` | `Shopper@123` |
| Dark-Store Picker | `picker@quickbasket.local` | `Picker@123` |
| Store Admin | `admin@quickbasket.local` | `Admin@123` |

## Testing & Verification Commands
```powershell
npm run typecheck
npm run test
npm run test:coverage
npm run build
```

## Documentation Index
- **Blueprint:** [`docs/architecture.md`](docs/architecture.md)
- **Agile Artifacts:** [`docs/agile/product-backlog.md`](docs/agile/product-backlog.md), [`docs/agile/user-stories.md`](docs/agile/user-stories.md), [`docs/agile/dor-dod.md`](docs/agile/dor-dod.md), [`docs/agile/sprint-1-retro.md`](docs/agile/sprint-1-retro.md), [`docs/agile/sprint-2-retro.md`](docs/agile/sprint-2-retro.md), [`docs/agile/sprint-3-retro.md`](docs/agile/sprint-3-retro.md), [`docs/agile/sprint-4-retro.md`](docs/agile/sprint-4-retro.md)
- **QA Artifacts & Demo:** [`docs/qa/test-plan.md`](docs/qa/test-plan.md), [`docs/qa/ep-bva-matrix.md`](docs/qa/ep-bva-matrix.md), [`docs/qa/decision-table.md`](docs/qa/decision-table.md), [`docs/qa/rtm.md`](docs/qa/rtm.md), [`docs/qa/defect-log.md`](docs/qa/defect-log.md), [`docs/qa/viva-demo-guide.md`](docs/qa/viva-demo-guide.md)
- **Open-Ended Syllabus Programs:** [`docs/qa/selenium-test-documentation.md`](docs/qa/selenium-test-documentation.md) (Program 1 — Selenium data-driven suite) · [`docs/qa/jira-workflow-guide.md`](docs/qa/jira-workflow-guide.md) (Program 3 — Jira workflow example)
