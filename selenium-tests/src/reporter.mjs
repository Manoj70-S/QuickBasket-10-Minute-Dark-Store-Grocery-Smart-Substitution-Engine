import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from './dataLoader.mjs';

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function escapeCsv(str) {
  const s = String(str ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function writeReports(config, results, meta) {
  const reportDir = path.join(ROOT_DIR, config.reportDir);
  fs.mkdirSync(reportDir, { recursive: true });

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;

  const summary = {
    suite: 'QuickBasket Data-Driven Selenium WebDriver Automation',
    executedAt: meta.executedAt,
    browser: meta.browser,
    headless: meta.headless,
    baseUrl: config.baseUrl,
    dataFiles: meta.dataFiles,
    totalTests: results.length,
    passed,
    failed,
    durationMs: meta.durationMs,
    results
  };

  const jsonPath = path.join(reportDir, config.jsonReportFile);
  fs.writeFileSync(jsonPath, JSON.stringify(summary, null, 2), 'utf8');

  const csvHeaders = [
    'testId',
    'scenario',
    'dataSource',
    'status',
    'durationMs',
    'assertionsPassed',
    'assertionsTotal',
    'details',
    'screenshot'
  ];
  const csvRows = results.map((r) =>
    [
      r.testId,
      r.scenario,
      r.dataSource,
      r.status,
      r.durationMs,
      r.assertions.filter((a) => a.passed).length,
      r.assertions.length,
      r.error ? r.error : r.assertions.map((a) => `${a.name}: ${a.actual}`).join(' | '),
      r.screenshot ?? ''
    ]
      .map(escapeCsv)
      .join(',')
  );
  const csvPath = path.join(reportDir, config.csvReportFile);
  fs.writeFileSync(csvPath, [csvHeaders.join(','), ...csvRows].join('\n'), 'utf8');

  const rowsHtml = results
    .map((r) => {
      const badgeBg = r.status === 'PASS' ? '#e7f6e9' : '#fdecea';
      const badgeFg = r.status === 'PASS' ? '#096818' : '#c62828';
      const stepsHtml = r.steps
        .map((s) => `<li><code>${escapeHtml(s.phase)}</code> ${escapeHtml(s.message)}</li>`)
        .join('');
      const assertionsHtml = r.assertions
        .map(
          (a) =>
            `<li><strong>${a.passed ? 'PASS' : 'FAIL'}</strong> — ${escapeHtml(a.name)} (expected: <code>${escapeHtml(a.expected)}</code>, actual: <code>${escapeHtml(a.actual)}</code>)</li>`
        )
        .join('');
      const imgHtml = r.screenshot
        ? `<div class="shot"><a href="${escapeHtml(r.screenshot)}" target="_blank">View Screenshot (${escapeHtml(r.screenshot)})</a></div>`
        : '';

      return `
      <tr>
        <td><strong>${escapeHtml(r.testId)}</strong><br/><span class="muted">${escapeHtml(r.dataSource)}</span></td>
        <td>
          <strong>${escapeHtml(r.scenario)}</strong>
          <details><summary>${r.steps.length} WebDriver steps &amp; ${r.assertions.length} assertions</summary>
            <ul class="detail-list">${stepsHtml}</ul>
            <ul class="detail-list">${assertionsHtml}</ul>
          </details>
          ${r.error ? `<div class="err">${escapeHtml(r.error)}</div>` : ''}
          ${imgHtml}
        </td>
        <td><span class="badge" style="background:${badgeBg};color:${badgeFg}">${escapeHtml(r.status)}</span></td>
        <td>${r.durationMs} ms</td>
      </tr>`;
    })
    .join('\n');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>QuickBasket — Selenium WebDriver Report</title>
  <style>
    body { font-family: "Segoe UI", system-ui, sans-serif; margin: 0; background: #f4f6f4; color: #142218; }
    .wrap { max-width: 1120px; margin: 28px auto; padding: 0 20px; }
    .card { background: #fff; border: 1px solid #dce4dd; border-radius: 14px; padding: 20px; margin-bottom: 18px; }
    h1 { margin: 0 0 6px; font-size: 1.5rem; }
    .muted { color: #5a6c60; font-size: 0.85rem; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-top: 14px; }
    .kpi { background: #f8faf8; border: 1px solid #dce4dd; border-radius: 10px; padding: 12px; }
    .kpi strong { display: block; font-size: 1.5rem; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: 12px; border-bottom: 1px solid #eef2ee; vertical-align: top; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-weight: 700; font-size: 0.78rem; }
    .detail-list { margin: 6px 0; padding-left: 18px; font-size: 0.84rem; color: #334; }
    code { background: #eef2ee; padding: 1px 4px; border-radius: 4px; font-size: 0.82rem; }
    .err { margin-top: 8px; padding: 8px; border-radius: 8px; background: #fdecea; color: #c62828; font-size: 0.84rem; }
    .shot { margin-top: 6px; font-size: 0.82rem; }
    summary { cursor: pointer; color: #0c831f; font-size: 0.84rem; margin-top: 4px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>QuickBasket — Data-Driven Selenium WebDriver Report</h1>
      <div class="muted">Executed: ${escapeHtml(meta.executedAt)} · Browser: ${escapeHtml(meta.browser)} (headless=${escapeHtml(String(meta.headless))}) · URL: ${escapeHtml(config.baseUrl)}</div>
      <div class="muted">External Data Sources: ${meta.dataFiles.map((f) => `<code>${escapeHtml(f)}</code>`).join(', ')}</div>
      <div class="kpis">
        <div class="kpi"><span class="muted">Total Scenarios</span><strong>${results.length}</strong></div>
        <div class="kpi"><span class="muted">Passed</span><strong style="color:#096818">${passed}</strong></div>
        <div class="kpi"><span class="muted">Failed</span><strong style="color:${failed > 0 ? '#c62828' : '#096818'}">${failed}</strong></div>
        <div class="kpi"><span class="muted">Duration</span><strong>${(meta.durationMs / 1000).toFixed(2)} s</strong></div>
      </div>
    </div>
    <div class="card">
      <table>
        <thead>
          <tr><th style="width:140px">Test ID</th><th>Scenario, WebDriver Aspects &amp; Assertions</th><th style="width:90px">Status</th><th style="width:100px">Time</th></tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  </div>
</body>
</html>`;

  const htmlPath = path.join(reportDir, config.htmlReportFile);
  fs.writeFileSync(htmlPath, html, 'utf8');

  return { jsonPath, csvPath, htmlPath, passed, failed };
}
