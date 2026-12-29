# Open-Ended Program 1 — Data-Driven Selenium WebDriver Test Documentation

**Application Under Test:** **QuickBasket** (10-Minute Dark-Store Grocery & Smart Substitution E-Commerce Web App)  
**Automation Tool:** Selenium WebDriver `4.27.0` (Node.js) with built-in Selenium Manager + Google Chrome `159`  
**Framework Pattern:** Data-Driven Page Object Model (zero test inputs hardcoded in source files)

---

## 1. Mandatory WebDriver Aspects Demonstrated

Every test scenario in [run.mjs](../../selenium-tests/src/run.mjs) explicitly logs and executes all 7 required syllabus steps (visible both in terminal output and inside the generated HTML report):

| # | Required Aspect | Implementation in QuickBasket Selenium Suite |
|---|---|---|
| 1 | **Create a WebDriver session** | `[CREATE SESSION]` — `new Builder().forBrowser(config.browser)` (reads browser, viewport & headless mode from `data/config.json`) |
| 2 | **Navigate to a Web page** | `[NAVIGATE]` — `driver.get(config.baseUrl)` |
| 3 | **Locate web elements** | `[LOCATE]` — explicit `WebDriverWait` + CSS/XPath locators loaded from `data/locators.json` |
| 4 | **Perform an action** | `[ACTION]` — `clearAndType` (React-compatible native value setter + `input` event), `safeClick`, dropdown option selection |
| 5 | **Assert performed actions** | `[ASSERT]` — compares actual DOM text/badges/amounts against expected values from CSV files |
| 6 | **Report assertion results** | `[REPORT]` — exports [HTML report](../../selenium-tests/reports/selenium-report.html), JSON report, CSV report & PNG screenshots |
| 7 | **End the session** | `[QUIT SESSION]` — guaranteed `await driver.quit()` inside `finally` block (even on failure) |

---

## 2. External Linked Data Files (Zero Hardcoded Inputs in Code)

| File | Supplies |
|---|---|
| [`selenium-tests/data/config.json`](../../selenium-tests/data/config.json) | `baseUrl`, `apiHealthUrl`, `browser`, `headless`, viewport dimensions, timeouts, report paths |
| [`selenium-tests/data/locators.json`](../../selenium-tests/data/locators.json) | CSS/button selectors decoupled from test logic (Page Object data layer) |
| [`selenium-tests/data/auth-data.csv`](../../selenium-tests/data/auth-data.csv) | Invalid & valid role logins (`SHOPPER`, `PICKER`, `ADMIN`) and expected texts |
| [`selenium-tests/data/test-cases.csv`](../../selenium-tests/data/test-cases.csv) | Product search terms, product names, coupon codes, substitutes, actions, expected refund amounts, reasons & final statuses |

To test a **new** login, coupon, product, or browser without editing any JavaScript, simply add/edit a row in the CSV or JSON file and re-run `npm run test:selenium`.

---

## 3. Executed Test Scenarios & Results (`2026-12-24`)

| Test ID | Scenario | Data File | Expected Outcome | Result |
|---|---|---|---|---|
| `SEL-TC01` | Invalid login negative test | `data/auth-data.csv` | Error banner `Invalid email or password` | **PASS** |
| `SEL-TC02` | Valid Shopper login & catalog load | `data/auth-data.csv` | Role badge `SHOPPER` | **PASS** |
| `SEL-TC03` | Valid Picker login & queue load | `data/auth-data.csv` | Role badge `PICKER` | **PASS** |
| `SEL-TC04` | Valid Admin login & metrics dashboard | `data/auth-data.csv` | Role badge `ADMIN` | **PASS** |
| `SEL-TC05` | Free delivery at exact `₹199.00` + `SAVE30` rejection | `data/test-cases.csv` | `₹199.00` shown; coupon rejected `MIN_SPEND_NOT_MET` | **PASS** |
| `SEL-TC06` | `FRESH10` order + proportional partial refund | `data/test-cases.csv` | Cancel 1 Oil → `₹130.50` refunded (`CUSTOMER_CANCEL`) | **PASS** |
| `SEL-TC07` | Dual-session live substitution reject (store fault) | `data/test-cases.csv` | `Free delivery preserved`, `₹56.00` refunded (`SUB_REJECTED`) | **PASS** |
| `SEL-TC08` | Dual-session full delivery lifecycle (not refunded) | `data/test-cases.csv` | Final status `DELIVERED`, refunded `₹0.00` | **PASS** |
| `SEL-TC09` | Admin financial integrity KPIs | `data/test-cases.csv` | `Store Metrics`, total refunded `₹186.50` (`₹130.50 + ₹56.00`), `SUB_REJECTED` | **PASS** |

**Suite Summary:** **9 / 9 Passed (0 Failed)** · Reports generated in `selenium-tests/reports/` (`selenium-report.html`, `selenium-report.json`, `selenium-report.csv`, `screenshots/*.png`).

---

## 4. How to Run
```powershell
# Run EVERYTHING (fresh DB seed + 38 Vitest tests + 9 live Chrome Selenium tests + auto-open app & HTML report)
npm start

# Run Selenium alone against an already running QuickBasket server
npm run test:selenium
# Headless mode:
npm run test:selenium:headless
```
