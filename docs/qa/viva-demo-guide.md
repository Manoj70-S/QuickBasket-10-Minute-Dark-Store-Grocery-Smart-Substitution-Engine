# Section 6 — 5-Minute Viva Demo Guide

This script demonstrates all five core Software Testing & Agile proof points of **QuickBasket** on Windows PowerShell.

## Pre-Demo Setup (1 minute)
```powershell
npm install
npm run seed
```
Start both servers in separate terminals:
```powershell
# Terminal 1 (API: http://localhost:4000)
npm run dev:backend

# Terminal 2 (UI: http://localhost:5173)
npm run dev:frontend
```

---

## Demo 1 — 20-Way Oversell Race Blocked (1 min)
Show evaluators why naive `SELECT` → `UPDATE` code oversells, and prove our `BEGIN IMMEDIATE` conditional `UPDATE` never lets stock go negative:
```powershell
npm --workspace=backend run test -- api.sprint2.test.ts -t "TC-CONC-01"
```
**Point out:** 20 real parallel TCP checkouts hit `DAI-MLK-1L` (`stock_qty = 1`) on a WAL SQLite DB → **exactly `1 × 201`, `19 × 409`, DB `stock_qty = 0`, `1` order row created**.

---

## Demo 2 — Live 2-Minute Substitution Countdown & Auto-Refund (1.5 min)
1. Open **Browser Tab 1** (`http://localhost:5173`) → click **Shopper** quick-fill → **Sign In**.
2. Add **Full Cream Milk** (`₹66`) + **Sunflower Cooking Oil** (`₹145`) → show **Free delivery unlocked!** (`₹211.00`, `₹0` delivery).
3. Click **Place Order** (generates an `Idempotency-Key` automatically).
4. Open **Browser Tab 2** (incognito) → click **Picker** quick-fill → **Sign In** → click **Claim & Start Picking** → **Mark Picked** on oil → on milk choose **Toned Fresh Milk (`₹56`)** (note `Malai Paneer` is flagged `>+25% cap`!) → click **Out of Stock → Propose**.
5. Switch back to **Tab 1 (Shopper)** → live SSE instantly shows **Substitution Action Required · 1:59**!
6. Click **Reject & Refund** (or let timer expire) → show **₹66.00 refunded**, **`Free delivery preserved`** badge despite subtotal dropping to `₹145.00 < ₹199.00`, and immutable `refund_ledger` row.

---

## Demo 3 — Proportional Coupon Math & Customer-Cancel Fee Rule (1 min)
1. In **Tab 1 (Catalog)**, add **Instant Roast Coffee** (`₹199.00`) + **Sunflower Oil** (`₹145.00`) = `₹344.00`, apply `FRESH10` (`10% = ₹34.40`), place order.
2. Open **My Orders** → inspect exact integer-paise discount share across lines (`sum == 3440` paise, zero float drift).
3. On a `₹201` order (`milk` + `oil`), click **Cancel 1** on milk → show the **`₹25.00` Delivery Fee Warning** modal before confirming (`₹56 − ₹25 = ₹31.00` refund), proving *customer-fault* cancels differ from *store-fault* stock-outs.

---

## Demo 4 — Security Tampering & Admin Dashboard (45 sec)
1. Run the Sprint 1–4 security & RBAC tests:
   ```powershell
   npm --workspace=backend run test -- api.sprint1.test.ts api.sprint4.test.ts
   ```
   **Point out:** client-tampered `unitPricePaise: 1` ignored, `qty: -1` rejected (`400`), Shopper/Picker blocked from `/api/admin/*` (`403`), Bob blocked from Alice's `/orders/:id` and `/refunds` (`403`).
2. Sign in as **Admin** (`admin@quickbasket.local` / `Admin@123`) → show live **Store Metrics**, **Gross / Refunded / Net Revenue** (integer paise), **Preserved Free-Delivery Count**, **Low Stock** badges, and **Coupon Manager**.

---

## Demo 5 — Automated Quality Gate, Coverage & Agile Proof (45 sec)
```powershell
npm run typecheck
npm run test:coverage
npm run build
```
Open:
- CI workflow: `.github/workflows/ci.yml`
- RTM: `docs/qa/rtm.md` (`User Story → Test ID → Automated Test File → Verified Status`)
- EP/BVA & Decision Tables: `docs/qa/ep-bva-matrix.md`, `docs/qa/decision-table.md`
- 4-Sprint Retrospectives showing real improvements across sprints: `docs/agile/sprint-1-retro.md` .. `sprint-4-retro.md`
- Load & E2E suites ready to run when `k6` / Playwright browsers are installed: `tests/load/peak-traffic.js`, `tests/e2e/quickbasket.spec.ts`
