# Definition of Ready (DoR) & Definition of Done (DoD)

## Definition of Ready (DoR)
A story may enter a sprint only when:
1. Written in clear user-value language with unambiguous **Gherkin (`Given/When/Then`)** acceptance criteria.
2. Monetary, weight, and timing rules are specified in exact integer units (`paise`, `grams`, `seconds`).
3. Security/RBAC impact and error responses (`400`, `401`, `403`, `409`) are defined.
4. Estimated in story points (Fibonacci scale) and small enough to finish within one sprint.
5. Mapped to at least one planned test ID in `docs/qa/rtm.md`.

## Definition of Done (DoD)
A story is marked **Done** only when:
1. Core logic is implemented cleanly with zero `TODO` placeholders and strict TypeScript passing (`npm run typecheck`).
2. Business math lives in pure domain modules (no floating-point currency math).
3. Automated tests covering happy path, BVA/edge cases, and negative/RBAC cases **pass**.
4. Production build (`npm run build`) succeeds cleanly on Windows PowerShell and CI config.
5. `docs/qa/rtm.md` is updated with actual test file paths and verified execution status (never assumed).
6. Any bug discovered during development/testing is logged in `docs/qa/defect-log.md` with root cause & fix.
