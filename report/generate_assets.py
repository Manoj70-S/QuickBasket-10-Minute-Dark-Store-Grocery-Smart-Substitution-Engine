import os, html, subprocess, json

ASSET_DIR = r'd:\Prem\report\assets'
HTML_TMP = os.path.join(ASSET_DIR, '_tmp_html')
os.makedirs(HTML_TMP, exist_ok=True)
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'

def shot(name, body_html, width=1040, height=620):
    hp = os.path.join(HTML_TMP, f'{name}.html')
    op = os.path.join(ASSET_DIR, f'{name}.png')
    doc = f'''<!doctype html><html><head><meta charset="utf-8"><style>
      * {{ box-sizing: border-box; }}
      body {{ margin: 0; padding: 0; font-family: "Segoe UI", system-ui, sans-serif; background: #fff; }}
    </style></head><body>{body_html}</body></html>'''
    with open(hp, 'w', encoding='utf-8') as f:
        f.write(doc)
    subprocess.run([
        CHROME, '--headless=new', '--disable-gpu', '--no-sandbox',
        '--force-device-scale-factor=2',
        f'--window-size={width},{height}',
        f'--screenshot={op}',
        'file:///' + hp.replace('\\', '/')
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print('Generated:', op)

def read_text(p):
    with open(p, 'r', encoding='utf-8') as f:
        return f.read()

# 1. Config JSON + CSV Preview
cfg = read_text(r'd:\Prem\selenium-tests\data\config.json').strip()
auth_csv = read_text(r'd:\Prem\selenium-tests\data\auth-data.csv').strip()
tc_csv = read_text(r'd:\Prem\selenium-tests\data\test-cases.csv').strip()
shot('fig_config_json', f'''
<div style="background:#1e1e1e;color:#d4d4d4;font-family:Consolas,monospace;font-size:13px;padding:18px 22px;line-height:1.45;height:100vh;">
  <div style="color:#9cdcfe;font-weight:700;margin-bottom:6px;">// selenium-tests/data/config.json</div>
  <pre style="margin:0;white-space:pre-wrap;color:#ce9178;">{html.escape(cfg)}</pre>
  <div style="color:#9cdcfe;font-weight:700;margin:14px 0 6px;">// selenium-tests/data/auth-data.csv</div>
  <pre style="margin:0;white-space:pre-wrap;font-size:11.5px;color:#b5cea8;">{html.escape(auth_csv)}</pre>
  <div style="color:#9cdcfe;font-weight:700;margin:14px 0 6px;">// selenium-tests/data/test-cases.csv</div>
  <pre style="margin:0;white-space:pre-wrap;word-break:break-all;font-size:8.6px;line-height:1.38;color:#dcdcaa;">{html.escape(tc_csv)}</pre>
</div>
''', width=1020, height=580)

# 2. Selenium run.mjs code excerpt
run_lines = read_text(r'd:\Prem\selenium-tests\src\run.mjs').splitlines()
excerpt = '\n'.join(f'{i+1:3d}  {run_lines[i]}' for i in range(0, 56))
shot('fig_runner_code', f'''
<div style="background:#1e1e1e;color:#d4d4d4;font-family:Consolas,monospace;font-size:11.5px;padding:14px 18px;line-height:1.38;height:100vh;">
  <div style="background:#2d2d2d;color:#fff;padding:6px 12px;margin:-14px -18px 10px;font-size:12px;">selenium-tests/src/run.mjs — Data-Driven WebDriver Session &amp; Browser Setup</div>
  <pre style="margin:0;white-space:pre;color:#c8e1ff;">{html.escape(excerpt)}</pre>
</div>
''', width=980, height=740)

# 3. QuickBasketPages.mjs excerpt
pg_lines = read_text(r'd:\Prem\selenium-tests\src\pages\QuickBasketPages.mjs').splitlines()
pg_excerpt = '\n'.join(f'{i+1:3d}  {pg_lines[i]}' for i in range(0, 48))
shot('fig_pages_code', f'''
<div style="background:#1e1e1e;color:#d4d4d4;font-family:Consolas,monospace;font-size:11.5px;padding:14px 18px;line-height:1.4;height:100vh;">
  <div style="background:#2d2d2d;color:#fff;padding:6px 12px;margin:-14px -18px 10px;font-size:12px;">selenium-tests/src/pages/QuickBasketPages.mjs — Page Object Helpers</div>
  <pre style="margin:0;white-space:pre;color:#d7f5dc;">{html.escape(pg_excerpt)}</pre>
</div>
''', width=980, height=640)

# 4. VS Code Folder Tree
tree = '''QuickBasket (d:\\Prem)
├── .github/workflows/ci.yml
├── package.json
├── start-quickbasket.ps1
├── start-quickbasket.bat
├── backend/
│   ├── src/config/constants.ts
│   ├── src/domain/ (clock, money, pricing, stateMachine)
│   ├── src/db/ (schema, database, mappers, seed)
│   ├── src/realtime/eventHub.ts (SSE)
│   ├── src/services/substitutions.ts (120s timer)
│   ├── src/routes/ (auth, products, cart, orders, picker, admin)
│   └── src/__tests__/ (6 Vitest suites — 34 tests)
├── frontend/
│   ├── src/components/ (AuthPanel, CatalogView, CartDrawer, OrdersView, PickerView, AdminView)
│   └── src/__tests__/ (3 RTL suites — 4 tests)
├── selenium-tests/
│   ├── data/ (config.json, locators.json, auth-data.csv, test-cases.csv)
│   ├── src/ (dataLoader.mjs, reporter.mjs, run.mjs, pages/)
│   └── reports/ (selenium-report.html/json/csv + screenshots/)
├── tests/ (e2e/quickbasket.spec.ts, load/peak-traffic.js)
└── docs/ (architecture.md, agile/, qa/)'''
shot('fig_project_tree', f'''
<div style="background:#252526;color:#cccccc;font-family:Consolas,monospace;font-size:13px;padding:18px 24px;line-height:1.5;height:100vh;">
  <div style="color:#ffffff;font-weight:700;font-size:12px;letter-spacing:.08em;margin-bottom:8px;border-bottom:1px solid #3c3c3c;padding-bottom:6px;">EXPLORER — QUICKBASKET</div>
  <pre style="margin:0;color:#d4d4d4;">{html.escape(tree)}</pre>
</div>
''', width=820, height=490)

# 5. Terminal consolidated results (exact verified run values)
term = '''PS D:\\Prem> powershell -ExecutionPolicy Bypass -File .\\start-quickbasket.ps1 -NoOpen -HeadlessSelenium -StopAfterReady

==> Seeding fresh session SQLite database (D:\\Prem\\backend\\data\\quickbasket-session.db)...
Seeded QuickBasket database at D:\\Prem\\backend\\data\\quickbasket-session.db

==> Backend Vitest + Supertest + 20-Way Concurrency (6 test files)
 ✓ src/__tests__/stateMachine.test.ts   (3 tests)   11ms
 ✓ src/__tests__/pricing.test.ts        (17 tests)  46ms
 ✓ src/__tests__/api.sprint4.test.ts    (2 tests)   1541ms
 ✓ src/__tests__/api.sprint1.test.ts    (4 tests)   1867ms
 ✓ src/__tests__/api.sprint3.test.ts    (4 tests)   2272ms
 ✓ src/__tests__/api.sprint2.test.ts    (4 tests)   4126ms  [TC-CONC-01: 1×201, 19×409, stock=0]
 Test Files  6 passed (6)  |  Tests  34 passed (34)  |  Coverage: 89.98% Stmts / 79.91% Branch

==> Frontend Vitest + React Testing Library (3 test files)
 ✓ src/__tests__/AdminView.test.tsx     (1 test)
 ✓ src/__tests__/OrdersView.test.tsx    (1 test)
 ✓ src/__tests__/CartDrawer.test.tsx    (2 tests)
 Test Files  3 passed (3)  |  Tests  4 passed (4)

==> Data-Driven Selenium WebDriver (Google Chrome 159, CSV/JSON External Data)
  [SEL-TC01] PASS — Invalid login rejected: Invalid email or password        (1434 ms)
  [SEL-TC02] PASS — Valid Shopper login: SHOPPER                             (1408 ms)
  [SEL-TC03] PASS — Valid Picker login: PICKER                               (1416 ms)
  [SEL-TC04] PASS — Valid Admin login: ADMIN                                 (1541 ms)
  [SEL-TC05] PASS — Free delivery ₹199.00 & SAVE30 MIN_SPEND_NOT_MET         (2500 ms)
  [SEL-TC06] PASS — FRESH10 proportional refund ₹130.50 (CUSTOMER_CANCEL)    (2770 ms)
  [SEL-TC07] PASS — Dual-session substitute reject ₹56.00 (Free kept)        (3959 ms)
  [SEL-TC08] PASS — Dual-session full delivery DELIVERED (₹0.00 refund)      (3444 ms)
  [SEL-TC09] PASS — Admin KPIs: ₹186.50 total refunded, SUB_REJECTED         (1137 ms)

============================================================
  SELENIUM REPORT: 9/9 PASSED (0 FAILED) | 18/18 ASSERTIONS
  HTML : D:\\Prem\\selenium-tests\\reports\\selenium-report.html
  TOTAL AUTOMATED TESTS VERIFIED: 47 / 47 PASSED (48 s)
============================================================'''
shot('fig_terminal_results', f'''
<div style="background:#0c0c0c;color:#e6e6e6;font-family:Consolas,monospace;font-size:11.6px;padding:18px 22px;line-height:1.42;height:100vh;">
  <pre style="margin:0;color:#d6f5d6;">{html.escape(term)}</pre>
</div>
''', width=1020, height=540)

# 6. Screenshot of real generated selenium-report.html
subprocess.run([
    CHROME, '--headless=new', '--disable-gpu', '--no-sandbox',
    '--force-device-scale-factor=2',
    '--window-size=1180,820',
    f'--screenshot={os.path.join(ASSET_DIR, "fig_html_report.png")}',
    'file:///d:/Prem/selenium-tests/reports/selenium-report.html'
], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
print('Generated: fig_html_report.png')

# 7. Illustrative Jira Scrum Board (QuickBasket — QB Sprint 4)
def jira_card(key, title, pts, tag, color):
    return f'''<div style="background:#fff;border:1px solid #dfe1e6;border-radius:4px;padding:9px;margin-bottom:8px;box-shadow:0 1px 2px rgba(9,30,66,.08);">
      <div style="font-size:11.5px;color:#172b4d;font-weight:600;margin-bottom:6px;">{html.escape(title)}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:10px;">
        <span style="color:#5e6c84;font-weight:700;">{key}</span>
        <span style="background:{color};color:#fff;padding:1px 6px;border-radius:99px;font-weight:700;">{tag} · {pts} SP</span>
      </div>
    </div>'''

shot('fig_jira_board', f'''
<div style="background:#f4f5f7;height:100vh;padding:14px 18px;font-family:'Segoe UI',sans-serif;">
  <div style="background:#0052cc;color:#fff;padding:8px 14px;border-radius:4px;display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
    <div style="font-weight:700;font-size:14px;">Jira Software &nbsp;|&nbsp; Projects / QuickBasket (QB) / QB Sprint 4</div>
    <div style="font-size:10px;background:#deebff;color:#0747a6;padding:2px 8px;border-radius:3px;font-weight:700;">ILLUSTRATIVE CASE-STUDY MOCKUP</div>
  </div>
  <div style="font-size:16px;font-weight:700;color:#172b4d;margin-bottom:10px;">QB Sprint 4 — Admin, Hardening &amp; Selenium Automation <span style="font-size:11px;font-weight:600;color:#006644;background:#e3fcef;padding:2px 8px;border-radius:3px;margin-left:8px;">71 / 71 SP COMPLETE</span></div>
  <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;">
    <div style="background:#ebecf0;border-radius:4px;padding:8px;">
      <div style="font-size:10px;font-weight:700;color:#5e6c84;margin-bottom:8px;">TO DO (FUTURE) 2</div>
      {jira_card('QB-15','Install Playwright Chromium E2E','3','Task','#6554c0')}
      {jira_card('QB-16','Run k6 100-VU Peak Load Test','2','Load','#6554c0')}
    </div>
    <div style="background:#ebecf0;border-radius:4px;padding:8px;">
      <div style="font-size:10px;font-weight:700;color:#5e6c84;margin-bottom:8px;">IN PROGRESS 0</div>
      <div style="font-size:10.5px;color:#7a869a;text-align:center;padding:26px 4px;">No active WIP items</div>
    </div>
    <div style="background:#ebecf0;border-radius:4px;padding:8px;">
      <div style="font-size:10px;font-weight:700;color:#5e6c84;margin-bottom:8px;">QA REVIEW 2</div>
      {jira_card('QB-101','Chrome 159 W3C click drop fix','2','Bug','#de350b')}
      {jira_card('QB-102','CSV column guard validation','1','Bug','#ff8b00')}
    </div>
    <div style="background:#ebecf0;border-radius:4px;padding:8px;">
      <div style="font-size:10px;font-weight:700;color:#5e6c84;margin-bottom:8px;">DONE 5</div>
      {jira_card('QB-7','20-Way Oversell Lock (1×201,19×409)','8','Story','#00875a')}
      {jira_card('QB-11','120s Substitution + SSE Prompt','8','Story','#00875a')}
      {jira_card('QB-12','Immutable Refund Ledger API','5','Story','#00875a')}
      {jira_card('QB-13','Admin KPI & Coupon Dashboard','5','Story','#00875a')}
      {jira_card('QB-14','Data-Driven Selenium Suite (9/9)','5','Task','#00875a')}
    </div>
  </div>
</div>
''', width=1060, height=440)

# 8. Illustrative Jira Issue View (QB-101)
shot('fig_jira_issue', f'''
<div style="background:#fff;height:100vh;padding:18px 22px;font-family:'Segoe UI',sans-serif;border:1px solid #dfe1e6;">
  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #dfe1e6;padding-bottom:8px;margin-bottom:12px;">
    <div style="font-size:12px;color:#5e6c84;">Projects / QuickBasket (QB) / <strong style="color:#de350b;">QB-101</strong></div>
    <span style="font-size:10px;background:#deebff;color:#0747a6;padding:2px 8px;border-radius:3px;font-weight:700;">ILLUSTRATIVE JIRA ISSUE MOCKUP</span>
  </div>
  <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
    <div>
      <h2 style="margin:0 0 8px;font-size:17px;color:#172b4d;">Chrome 159 drops W3C click() inside headless scaled viewport (DEF-02)</h2>
      <div style="font-size:11.5px;color:#172b4d;line-height:1.5;">
        <p style="margin:4px 0;"><strong>Defect Ref:</strong> DEF-02 (Selenium WebDriver Automation Suite)</p>
        <p style="margin:4px 0;"><strong>Environment:</strong> Node.js v24.22.3, Google Chrome 159, Selenium WebDriver 4.27.0, Windows 11</p>
        <p style="margin:8px 0 4px;"><strong>Steps to Reproduce:</strong></p>
        <ol style="margin:0;padding-left:18px;">
          <li>Filter dark-store catalog for &ldquo;Coffee&rdquo; using Selenium WebDriver.</li>
          <li>Call W3C <code>element.click()</code> on &ldquo;Add&rdquo; button inside Chrome 159 headless viewport.</li>
          <li>Observe <code>Your Basket (0)</code> remains empty with zero API request fired.</li>
        </ol>
        <p style="margin:8px 0 4px;"><strong>Resolution Applied:</strong></p>
        <p style="margin:0;background:#e3fcef;padding:8px;border-radius:4px;color:#006644;">Implemented <code>safeClick()</code> (scrollIntoView + direct DOM click), native React value setter in <code>clearAndType()</code>, and stale-response guard <code>catalogReqIdRef</code> in <code>App.tsx</code>. Retest verified <strong>9/9 Selenium scenarios PASS (18/18 assertions)</strong>.</p>
      </div>
    </div>
    <div style="background:#f4f5f7;border:1px solid #dfe1e6;border-radius:4px;padding:12px;font-size:11.5px;">
      <div style="margin-bottom:8px;"><strong>Status:</strong> <span style="background:#00875a;color:#fff;padding:2px 8px;border-radius:3px;font-size:10.5px;font-weight:700;">DONE</span></div>
      <div style="margin-bottom:6px;"><strong>Issue Type:</strong> Bug</div>
      <div style="margin-bottom:6px;"><strong>Severity:</strong> High (S2)</div>
      <div style="margin-bottom:6px;"><strong>Priority:</strong> High</div>
      <div style="margin-bottom:6px;"><strong>Reporter:</strong> Premkumar S (1DT25IS411)</div>
      <div style="margin-bottom:6px;"><strong>Linked Stories:</strong> QB-11, QB-14</div>
      <div style="margin-bottom:6px;"><strong>Sprint:</strong> QB Sprint 4</div>
      <div style="margin-bottom:6px;"><strong>Attachment:</strong> SEL-TC05-FAIL.png → SEL-TC05.png</div>
    </div>
  </div>
</div>
''', width=1020, height=380)
print('All figures generated successfully.')
