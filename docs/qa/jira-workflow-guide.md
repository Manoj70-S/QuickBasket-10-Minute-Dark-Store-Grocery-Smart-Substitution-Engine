# Open-Ended Program 3 — Jira Workflow Demonstration (Real-Time Example: QuickBasket)

This guide maps **QuickBasket** directly onto **Jira** so you can demonstrate Scrum boards, Epics, User Stories, Test Execution, Defect Lifecycle, and Sprint Reports using a real project.

---

## 1. Jira Project Setup
- **Project Type:** Scrum (Software Development)
- **Project Name:** `QuickBasket` · **Key:** `QB`
- **Board Columns (Workflow States):**
  `To Do` → `In Progress` → `Code Review` → `QA Testing` → `Done`
- **Issue Types Used:** `Epic`, `Story`, `Task`, `Bug`

---

## 2. Epics & Linked Stories (Real Backlog)
| Epic Key | Epic Name | Example Stories |
|---|---|---|
| `QB-E1` | Auth, RBAC & Dark-Store Catalog | `QB-1` Register/Login, `QB-2` RBAC Guards, `QB-3` Catalog Filters |
| `QB-E2` | Cart, Delivery & Bag Limits | `QB-4` Server Cart Math, `QB-5` ₹199 Delivery & 5 kg Bag Split |
| `QB-E3` | Atomic Checkout & Coupons | `QB-6` Coupon Engine, `QB-7` Oversell Lock, `QB-8` IDOR & Cancel Fee |
| `QB-E4` | Picker Queue & 2-Min Substitution | `QB-9` Picker Queue, `QB-10` +25% Cap Timer, `QB-11` SSE Live Prompt |
| `QB-E5` | Refunds, Admin & Automation | `QB-12` Refund Ledger, `QB-13` Admin KPIs, `QB-14` Selenium Data-Driven Suite |

---

## 3. Sample Story Ticket (`QB-11`)
- **Summary:** Shopper responds to live 2-minute substitution prompt with safe timeout auto-refund
- **Story Points:** `8` · **Sprint:** `Sprint 3` · **Priority:** `Highest`
- **Acceptance Criteria (Gherkin):**
  - *Given* an order is `SUBSTITUTION_PENDING` with a substitute costing `₹12` more
  - *When* 120 seconds elapse with no action
  - *Then* status becomes `TIMED_OUT`, original item is auto-refunded, extra `₹12` is NOT charged, and free delivery stays preserved.
- **Linked Test Cases:** `TC-SUB-01`, `TC-SUB-02`, `SEL-TC07`

---

## 4. Sample Defect / Bug Lifecycle Walkthrough (`QB-101`)
1. **QA finds bug** during Sprint 2 testing and creates a **Bug** ticket:
   - **Key:** `QB-101`
   - **Summary:** Floating-point discount proration drops 1 paisa on 3-way ₹1.00 split
   - **Severity / Priority:** `High`
   - **Steps to Reproduce:** Apply `₹1.00` (`100` paise) discount across 3 equal items (`₹100.00` each) → sum of allocated discounts equals `99` paise instead of `100`.
   - **Environment:** Backend v0.2 · Vitest
   - **Status:** `To Do` → assigned to Backend Dev.
2. **Developer moves** `QB-101` → `In Progress` → implements **Largest Remainder integer-paise allocation** (`allocateCouponDiscount` in `backend/src/domain/pricing.ts`) → opens PR → moves to `Code Review`.
3. **QA verifies** automated unit test `pricing.test.ts` (`[34, 33, 33]` summing to `100` paise) → moves `QB-101` → `QA Testing` → `Done` (Resolution: *Fixed*).

---

## 5. Jira Reports to Show in the Viva
1. **Active Sprint Board** — Sprint 4 cards across workflow columns.
2. **Burndown Chart** — Remaining points across Days 1–5 (`17 → 0`, `18 → 0`, `21 → 0`, `15 → 0`).
3. **Velocity Chart** — Sprint commitments vs completed (`17`, `18`, `21`, `15` = **71 / 71 pts**).
4. **Control / Issues Filter** — Filter `project = QB AND issuetype = Bug` to demonstrate traceability.
