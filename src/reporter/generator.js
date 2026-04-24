// src/reporter/generator.js
// Generate test case files and comprehensive test reports

import { mkdirSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { config } from '../config/index.js';
import { createLogger } from '../utils/logger.js';
import { computeKPIs } from '../analyzer/analyzer.js';
import { getTotalTokensUsed } from '../utils/ai-client.js';

const log = createLogger('Reporter');

mkdirSync(config.paths.reports, { recursive: true });

/**
 * Save generated test cases to file.
 */
export function saveTestCases(testCases, runId) {
  const jsonPath = resolve(config.paths.reports, `test-cases-${runId}.json`);
  const mdPath   = resolve(config.paths.reports, `test-cases-${runId}.md`);

  writeFileSync(jsonPath, JSON.stringify(testCases, null, 2));
  writeFileSync(mdPath, renderTestCasesMarkdown(testCases));

  log.info('Test cases saved', { json: jsonPath, md: mdPath, count: testCases.length });
  return { jsonPath, mdPath };
}

/**
 * Generate comprehensive HTML test report.
 */
export function generateHTMLReport(runSummary, analysis, kpis, strategy) {
  const runId = runSummary.runId;
  const path = resolve(config.paths.reports, `report-${runId}.html`);

  const html = buildHTMLReport(runSummary, analysis, kpis, strategy);
  writeFileSync(path, html);

  log.info('HTML report generated', { path });
  return path;
}

/**
 * Generate markdown report.
 */
export function generateMarkdownReport(runSummary, analysis, kpis, strategy) {
  const runId = runSummary.runId;
  const path = resolve(config.paths.reports, `report-${runId}.md`);

  writeFileSync(path, buildMarkdownReport(runSummary, analysis, kpis, strategy));
  log.info('Markdown report generated', { path });
  return path;
}

// ─── Markdown test case renderer ───────────────────────────────────────────────

function renderTestCasesMarkdown(testCases) {
  const byType = groupBy(testCases, 'type');

  let md = `# Test Cases\n\n`;
  md += `Generated: ${new Date().toISOString()}\n`;
  md += `Total: **${testCases.length}** test cases\n\n`;

  const typeSummary = Object.entries(byType).map(([t, cs]) => `${t}: ${cs.length}`).join(' | ');
  md += `Distribution: ${typeSummary}\n\n---\n\n`;

  for (const [type, cases] of Object.entries(byType)) {
    md += `## ${capitalize(type)} Tests (${cases.length})\n\n`;
    for (const tc of cases) {
      md += `### ${tc.id}: ${tc.name}\n\n`;
      md += `| Field | Value |\n|-------|-------|\n`;
      md += `| Priority | ${tc.priority} |\n`;
      md += `| Feature | ${tc.feature} |\n`;
      md += `| Tags | ${tc.tags?.join(', ') || '-'} |\n`;
      md += `| Destructive | ${tc.isDestructive ? '⚠️ Yes' : 'No'} |\n\n`;

      if (tc.preconditions?.length) {
        md += `**Preconditions:**\n${tc.preconditions.map(p => `- ${p}`).join('\n')}\n\n`;
      }

      md += `**Steps:**\n\n`;
      tc.steps.forEach((step, i) => {
        md += `${i + 1}. **${step.action}** \`${step.target || ''}\``;
        if (step.value) md += ` → \`${step.value}\``;
        if (step.description) md += ` _(${step.description})_`;
        md += '\n';
      });

      md += `\n**Expected Result:** ${tc.expectedResult}\n\n`;
      if (tc.testData && Object.keys(tc.testData).length) {
        md += `**Test Data:** \`${JSON.stringify(tc.testData)}\`\n\n`;
      }
      md += `---\n\n`;
    }
  }

  return md;
}

// ─── HTML Report ───────────────────────────────────────────────────────────────

function buildHTMLReport(runSummary, analysis, kpis, strategy) {
  const passRate = runSummary.passRate || 0;
  const coveragePct = kpis.testCoverage || 0;
  const ddr = Math.round((kpis.defectDetectionRate || 0) * 100);
  const fpr = Math.round((kpis.falsePositiveRate || 0) * 100);

  const statusColor = (s) => ({ pass: '#22c55e', fail: '#ef4444', error: '#f97316', skip: '#94a3b8' }[s] || '#94a3b8');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>AI Test Agent Report — ${runSummary.runId}</title>
<style>
  :root {
    --bg: #0f172a; --surface: #1e293b; --surface2: #334155;
    --accent: #6366f1; --accent2: #22d3ee; --success: #22c55e;
    --danger: #ef4444; --warn: #f59e0b; --text: #e2e8f0; --muted: #94a3b8;
    --border: #334155; --radius: 12px;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: var(--bg); color: var(--text); font-family: 'SF Mono', 'Cascadia Code', monospace; font-size: 14px; line-height: 1.6; }
  .container { max-width: 1200px; margin: 0 auto; padding: 32px 24px; }
  header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 40px; padding-bottom: 24px; border-bottom: 1px solid var(--border); }
  .logo { font-size: 22px; font-weight: 700; }
  .logo span { color: var(--accent); }
  .run-id { color: var(--muted); font-size: 12px; }
  .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 32px; }
  .kpi-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 24px; text-align: center; position: relative; overflow: hidden; }
  .kpi-card::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px; background: var(--accent); }
  .kpi-card.success::before { background: var(--success); }
  .kpi-card.danger::before { background: var(--danger); }
  .kpi-card.warn::before { background: var(--warn); }
  .kpi-value { font-size: 48px; font-weight: 800; margin: 8px 0; background: linear-gradient(135deg, #e2e8f0, #94a3b8); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
  .kpi-label { color: var(--muted); font-size: 12px; text-transform: uppercase; letter-spacing: 1px; }
  .section { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 24px; margin-bottom: 24px; }
  .section-title { font-size: 16px; font-weight: 600; margin-bottom: 20px; display: flex; align-items: center; gap: 8px; }
  .section-title::before { content: ''; display: inline-block; width: 4px; height: 20px; background: var(--accent); border-radius: 2px; }
  table { width: 100%; border-collapse: collapse; }
  th { background: var(--surface2); padding: 10px 12px; text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: var(--muted); }
  td { padding: 10px 12px; border-bottom: 1px solid var(--border); font-size: 13px; vertical-align: top; }
  tr:last-child td { border-bottom: none; }
  tr:hover td { background: rgba(99,102,241,0.05); }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 20px; font-size: 11px; font-weight: 600; text-transform: uppercase; }
  .badge-pass { background: rgba(34,197,94,0.15); color: #22c55e; }
  .badge-fail { background: rgba(239,68,68,0.15); color: #ef4444; }
  .badge-error { background: rgba(249,115,22,0.15); color: #f97316; }
  .badge-skip { background: rgba(148,163,184,0.15); color: #94a3b8; }
  .badge-critical { background: rgba(239,68,68,0.15); color: #ef4444; }
  .badge-high { background: rgba(249,115,22,0.15); color: #f97316; }
  .badge-medium { background: rgba(234,179,8,0.15); color: #eab308; }
  .badge-low { background: rgba(148,163,184,0.15); color: #94a3b8; }
  .progress-bar { background: var(--surface2); border-radius: 4px; height: 8px; overflow: hidden; }
  .progress-fill { height: 100%; background: linear-gradient(90deg, var(--accent), var(--accent2)); border-radius: 4px; transition: width 1s ease; }
  .insight-item { padding: 10px 14px; background: rgba(99,102,241,0.08); border-left: 3px solid var(--accent); border-radius: 0 6px 6px 0; margin-bottom: 8px; font-size: 13px; }
  .action-item { padding: 8px 14px; background: rgba(34,197,94,0.08); border-left: 3px solid var(--success); border-radius: 0 6px 6px 0; margin-bottom: 8px; font-size: 13px; }
  .error-text { color: var(--danger); font-size: 12px; max-width: 400px; word-break: break-all; }
  .coverage-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; }
  .coverage-item { background: var(--surface2); border-radius: 8px; padding: 12px; }
  .coverage-item-name { font-size: 11px; color: var(--muted); margin-bottom: 6px; text-transform: uppercase; }
  .coverage-item-val { font-size: 22px; font-weight: 700; color: var(--accent2); }
  footer { margin-top: 40px; padding-top: 24px; border-top: 1px solid var(--border); display: flex; justify-content: space-between; color: var(--muted); font-size: 12px; }
</style>
</head>
<body>
<div class="container">

<header>
  <div>
    <div class="logo">AI <span>Test</span> Agent</div>
    <div class="run-id">Run ID: ${runSummary.runId}</div>
  </div>
  <div style="text-align:right; color:var(--muted); font-size:12px;">
    ${new Date().toLocaleString('zh-CN')}<br>
    Target: ${config.target.url}
  </div>
</header>

<!-- KPI Cards -->
<div class="kpi-grid">
  <div class="kpi-card ${passRate >= 80 ? 'success' : 'danger'}">
    <div class="kpi-label">Pass Rate</div>
    <div class="kpi-value">${passRate}%</div>
    <div style="color:var(--muted);font-size:12px;">${runSummary.passed}/${runSummary.total} passed</div>
  </div>
  <div class="kpi-card ${coveragePct >= 80 ? 'success' : 'warn'}">
    <div class="kpi-label">Test Coverage</div>
    <div class="kpi-value">${coveragePct}%</div>
    <div style="color:var(--muted);font-size:12px;">Target: 80%</div>
  </div>
  <div class="kpi-card ${ddr >= 70 ? 'success' : 'warn'}">
    <div class="kpi-label">Defect Detection Rate</div>
    <div class="kpi-value">${ddr}%</div>
    <div style="color:var(--muted);font-size:12px;">${analysis.summary?.genuineDefects || 0} genuine defects</div>
  </div>
  <div class="kpi-card ${fpr <= 15 ? 'success' : 'danger'}">
    <div class="kpi-label">False Positive Rate</div>
    <div class="kpi-value">${fpr}%</div>
    <div style="color:var(--muted);font-size:12px;">Target: &lt;15%</div>
  </div>
  <div class="kpi-card">
    <div class="kpi-label">Flaky Tests</div>
    <div class="kpi-value">${runSummary.flaky || 0}</div>
    <div style="color:var(--muted);font-size:12px;">non-deterministic</div>
  </div>
  <div class="kpi-card">
    <div class="kpi-label">Duration</div>
    <div class="kpi-value" style="font-size:32px;">${formatDuration(runSummary.results)}</div>
    <div style="color:var(--muted);font-size:12px;">total execution time</div>
  </div>
</div>

<!-- Coverage by Type -->
<div class="section">
  <div class="section-title">Coverage by Test Type</div>
  <div class="coverage-grid">
    ${Object.entries(runSummary.coverage?.byType || {}).map(([type, data]) => `
      <div class="coverage-item">
        <div class="coverage-item-name">${type}</div>
        <div class="coverage-item-val">${data.total > 0 ? Math.round(data.covered/data.total*100) : 0}%</div>
        <div style="color:var(--muted);font-size:11px;">${data.covered}/${data.total}</div>
        <div class="progress-bar" style="margin-top:6px;">
          <div class="progress-fill" style="width:${data.total > 0 ? Math.round(data.covered/data.total*100) : 0}%"></div>
        </div>
      </div>
    `).join('')}
  </div>
</div>

<!-- All Test Results -->
<div class="section">
  <div class="section-title">Test Results (${runSummary.total} total)</div>
  <table>
    <thead><tr>
      <th>ID</th><th>Name</th><th>Type</th><th>Priority</th>
      <th>Status</th><th>Duration</th><th>Error</th>
    </tr></thead>
    <tbody>
      ${(runSummary.results || []).map(r => `
        <tr>
          <td style="font-family:monospace;color:var(--accent2);">${r.testId}</td>
          <td>${r.testName}</td>
          <td><span class="badge badge-${r.type}">${r.type || '-'}</span></td>
          <td><span class="badge badge-${r.priority || 'medium'}">${r.priority || '-'}</span></td>
          <td><span class="badge badge-${r.status}">${r.status}</span>${r.flaky ? ' <span class="badge" style="background:rgba(234,179,8,.15);color:#eab308;">flaky</span>' : ''}</td>
          <td style="color:var(--muted);">${r.duration ? r.duration + 'ms' : '-'}</td>
          <td class="error-text">${r.error ? escapeHTML(r.error.slice(0, 150)) : ''}</td>
        </tr>
      `).join('')}
    </tbody>
  </table>
</div>

<!-- Failure Analysis -->
${analysis.failures?.length ? `
<div class="section">
  <div class="section-title">Failure Analysis</div>
  <table>
    <thead><tr>
      <th>Test ID</th><th>Root Cause</th><th>Category</th>
      <th>Defect?</th><th>Severity</th><th>Suggested Fix</th>
    </tr></thead>
    <tbody>
      ${analysis.failures.map(f => `
        <tr>
          <td style="color:var(--accent2);font-family:monospace;">${f.testId}</td>
          <td style="font-size:12px;">${f.rootCause?.description?.slice(0, 100) || '-'}</td>
          <td><span class="badge badge-${f.rootCause?.category === 'code' ? 'fail' : 'medium'}">${f.rootCause?.category || '-'}</span></td>
          <td>${f.isGenuineDefect ? '🐛 Yes' : (f.isFalsePositive ? '⚠️ FP' : '-')}</td>
          <td><span class="badge badge-${f.severity === 'blocker' || f.severity === 'critical' ? 'critical' : 'medium'}">${f.severity || '-'}</span></td>
          <td style="font-size:12px;color:var(--accent2);">${f.suggestedFix?.slice(0, 120) || '-'}</td>
        </tr>
      `).join('')}
    </tbody>
  </table>
</div>
` : ''}

<!-- AI Insights -->
${analysis.summary?.actionItems?.length ? `
<div class="section">
  <div class="section-title">AI Insights & Recommendations</div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;">
    <div>
      <div style="color:var(--muted);font-size:12px;margin-bottom:10px;text-transform:uppercase;">Insights</div>
      ${(analysis.failures?.map(f => f.rootCause?.description).filter(Boolean) || []).slice(0, 5).map(i =>
        `<div class="insight-item">${escapeHTML(i)}</div>`
      ).join('')}
    </div>
    <div>
      <div style="color:var(--muted);font-size:12px;margin-bottom:10px;text-transform:uppercase;">Action Items</div>
      ${(analysis.summary.actionItems || []).map(a =>
        `<div class="action-item">${escapeHTML(a)}</div>`
      ).join('')}
    </div>
  </div>
</div>
` : ''}

<!-- Strategy Evolution -->
${strategy ? `
<div class="section">
  <div class="section-title">Adaptive Strategy (v${strategy.version})</div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;">
    <div>
      <div style="color:var(--muted);font-size:12px;margin-bottom:10px;">Type Distribution</div>
      ${Object.entries(strategy.typeDistribution || {}).map(([type, weight]) => `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <span>${type}</span>
          <div style="display:flex;align-items:center;gap:8px;">
            <div class="progress-bar" style="width:120px;">
              <div class="progress-fill" style="width:${weight*100}%"></div>
            </div>
            <span style="color:var(--muted);font-size:12px;width:36px;">${Math.round(weight*100)}%</span>
          </div>
        </div>
      `).join('')}
    </div>
    <div>
      <div style="color:var(--muted);font-size:12px;margin-bottom:10px;">Strategy Notes</div>
      <div style="font-size:12px;color:var(--muted);">${escapeHTML(strategy.reasoning || 'No reasoning available')}</div>
      ${(strategy.recommendations || []).map(r => `<div class="action-item" style="margin-top:6px;font-size:12px;">${escapeHTML(r)}</div>`).join('')}
    </div>
  </div>
</div>
` : ''}

<footer>
  <div>AI Test Agent v1.0 | Powered by Claude ${config.ai.model}</div>
  <div>Tokens used: ${getTotalTokensUsed().toLocaleString()} | Report: ${new Date().toISOString()}</div>
</footer>

</div>
</body>
</html>`;

  return html;
}

function buildMarkdownReport(runSummary, analysis, kpis, strategy) {
  return `# AI Test Agent Report

**Run ID:** \`${runSummary.runId}\`  
**Generated:** ${new Date().toISOString()}  
**Target:** ${config.target.url}

---

## KPI Summary

| Metric | Value | Target | Status |
|--------|-------|--------|--------|
| Test Coverage | ${kpis.testCoverage}% | 80% | ${kpis.testCoverage >= 80 ? '✅' : '❌'} |
| Pass Rate | ${kpis.passRate}% | >80% | ${kpis.passRate >= 80 ? '✅' : '❌'} |
| Defect Detection Rate | ${Math.round(kpis.defectDetectionRate * 100)}% | >70% | ${kpis.defectDetectionRate >= 0.7 ? '✅' : '⚠️'} |
| False Positive Rate | ${Math.round(kpis.falsePositiveRate * 100)}% | <15% | ${kpis.falsePositiveRate <= 0.15 ? '✅' : '❌'} |
| Flaky Tests | ${runSummary.flaky || 0} | 0 | ${runSummary.flaky === 0 ? '✅' : '⚠️'} |

## Results

- **Total:** ${runSummary.total}
- **Passed:** ${runSummary.passed} ✅
- **Failed:** ${runSummary.failed} ❌  
- **Errors:** ${runSummary.errors} 🔴
- **Flaky:** ${runSummary.flaky} ⚠️

## Failed Tests

${(runSummary.results || []).filter(r => r.status !== 'pass').map(r =>
  `### ${r.testId}: ${r.testName}\n- **Status:** ${r.status}\n- **Error:** ${r.error || 'N/A'}\n- **Duration:** ${r.duration}ms\n`
).join('\n') || 'No failures 🎉'}

## AI Failure Analysis

${(analysis.failures || []).map(f =>
  `### ${f.testId}\n- **Root Cause:** ${f.rootCause?.category} — ${f.rootCause?.description}\n- **Genuine Defect:** ${f.isGenuineDefect ? 'Yes 🐛' : 'No'}\n- **Severity:** ${f.severity}\n- **Fix:** ${f.suggestedFix}\n`
).join('\n') || 'No failures to analyze.'}

## Action Items

${(analysis.summary?.actionItems || []).map(a => `- ${a}`).join('\n') || 'None'}

## Strategy Notes (v${strategy?.version || 1})

${strategy?.reasoning || 'No strategy notes available.'}

---
*Generated by AI Test Agent | ${config.ai.model}*
`;
}

// ─── Utils ─────────────────────────────────────────────────────────────────────

function groupBy(arr, key) {
  return arr.reduce((acc, item) => {
    (acc[item[key]] = acc[item[key]] || []).push(item);
    return acc;
  }, {});
}

function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

function escapeHTML(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatDuration(results) {
  const total = (results || []).reduce((s, r) => s + (r.duration || 0), 0);
  if (total < 1000) return `${total}ms`;
  if (total < 60000) return `${(total/1000).toFixed(1)}s`;
  return `${Math.round(total/60000)}m`;
}

export default { saveTestCases, generateHTMLReport, generateMarkdownReport };
