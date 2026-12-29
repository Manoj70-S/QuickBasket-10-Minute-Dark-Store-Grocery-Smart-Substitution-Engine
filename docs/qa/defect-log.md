# Defect Log — QuickBasket

Track every real bug discovered during development, code review, automated tests, or bug bashes.

| Bug ID | Severity | Found In | Summary | Steps to Reproduce | Root Cause | Fix Commit / File | Retest Status |
|---|---|---|---|---|---|---|---|
| DEF-01 | High (S2) | Launcher / Vite | `start-quickbasket.ps1` timed out polling `http://localhost:5173` on Windows PowerShell 5.1 | Launch backend & frontend simultaneously via `Start-Process npm.cmd -NoNewWindow` | Vite bound without `host: true` and shared console handles caused stalled startup | `frontend/vite.config.ts` (`host: true`, `strictPort: true`) & `start-quickbasket.ps1` (direct `vite.js` + redirected logs) | Closed — Verified PASS |
| DEF-02 | High (S2) | Selenium (`SEL-TC05`–`SEL-TC08`) | `btn.click()` dropped click events in Chrome 159 headless scaled viewport; `searchAndAddProduct` raced grid reflow | Filter catalog (`"Coffee"`) and call W3C `element.click()` on `Add` | React 18 synthetic delegation missed W3C pointer click; async search refetch could race stale results | `selenium-tests/src/pages/QuickBasketPages.mjs` (`safeClick` + settled wait) & `frontend/src/App.tsx` (`catalogReqIdRef`) | Closed — Verified 9/9 PASS |
| DEF-03 | Medium (S3) | Selenium CSV (`SEL-TC09`) | Extra comma shifted `actionType` column causing `SEL-TC09` to skip silently with 0 assertions | Parse `data/test-cases.csv` row `SEL-TC09` | Unvalidated CSV schema + silent fallthrough in `run.mjs` | `selenium-tests/data/test-cases.csv` + explicit `throw` on unknown `actionType` in `run.mjs` | Closed — Verified 9/9 PASS |
| DEF-04 | Medium (S3) | Selenium (`SEL-TC06`) | `clearAndType` failed to clear `"Coffee"` before typing `"Sunflower"` when preceded by JS click | Search `"Coffee"`, add item, search `"Sunflower"` | JS `el.click()` did not focus `<input type="search">` for `Ctrl+A` | `QuickBasketPages.mjs` (`clearAndType` uses native React `value` setter + `input`/`change` events) | Closed — Verified 9/9 PASS |
| DEF-05 | Low (S4) | Browser console | `404 Not Found` for `/favicon.ico` logged as `SEVERE` browser error | Open `http://localhost:5173` in Chrome | Missing favicon `<link>` in `frontend/index.html` | `frontend/index.html` (`<link rel="icon" href="data:," />`) | Closed — Verified |

### Severity Definitions
- **Critical (S1):** Data loss, overselling (`stock < 0`), unauthorized access/IDOR, incorrect billing/double refund.
- **High (S2):** Core flow broken (checkout, timer auto-fallback, coupon math drift).
- **Medium (S3):** Edge-case validation or non-blocking UI mismatch.
- **Low (S4):** Cosmetic/copy issue.
