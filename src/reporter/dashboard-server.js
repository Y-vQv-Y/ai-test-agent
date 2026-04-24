// src/reporter/dashboard-server.js
// Real-time web dashboard for monitoring agent runs

import express from 'express';
import { readFileSync, existsSync, readdirSync } from 'fs';
import { resolve } from 'path';
import { config } from '../config/index.js';
import { loadHistory, getAggregateStats } from '../learner/history-store.js';
import { createLogger } from '../utils/logger.js';

const log = createLogger('Dashboard');
const app = express();

app.use(express.json());

// ─── API Routes ────────────────────────────────────────────────────────────────

// Latest run summary
app.get('/api/runs', async (req, res) => {
  const history = await loadHistory(50);
  res.json(history.map(h => ({
    runId: h.runId,
    startedAt: h.startedAt,
    total: h.total,
    passed: h.passed,
    failed: h.failed,
    passRate: h.passRate,
    coverage: h.coverage?.overall,
  })));
});

// Single run detail
app.get('/api/runs/:runId', async (req, res) => {
  const history = await loadHistory(100);
  const run = history.find(h => h.runId === req.params.runId);
  if (!run) return res.status(404).json({ error: 'Run not found' });
  res.json(run);
});

// Aggregate stats
app.get('/api/stats', async (req, res) => {
  const history = await loadHistory(50);
  const stats = getAggregateStats(history);
  res.json(stats);
});

// List reports
app.get('/api/reports', (req, res) => {
  if (!existsSync(config.paths.reports)) return res.json([]);
  const files = readdirSync(config.paths.reports)
    .filter(f => f.endsWith('.html') || f.endsWith('.json') || f.endsWith('.md'))
    .map(f => ({
      name: f,
      path: `/reports/${f}`,
      size: (() => { try { return readFileSync(resolve(config.paths.reports, f)).length; } catch { return 0; } })(),
    }));
  res.json(files);
});

// Serve report files
app.use('/reports', express.static(config.paths.reports));

// ─── Dashboard HTML ────────────────────────────────────────────────────────────

app.get('/', (req, res) => {
  res.send(buildDashboardHTML());
});

function buildDashboardHTML() {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>AI Test Agent Dashboard</title>
<style>
  :root {
    --bg:#0f172a;--surface:#1e293b;--surface2:#334155;
    --accent:#6366f1;--accent2:#22d3ee;--success:#22c55e;
    --danger:#ef4444;--warn:#f59e0b;--text:#e2e8f0;--muted:#94a3b8;
    --border:#334155;
  }
  *{box-sizing:border-box;margin:0;padding:0;}
  body{background:var(--bg);color:var(--text);font-family:'SF Mono',monospace;font-size:14px;}
  nav{background:var(--surface);border-bottom:1px solid var(--border);padding:16px 32px;display:flex;align-items:center;justify-content:space-between;}
  .logo{font-size:18px;font-weight:700;}.logo span{color:var(--accent);}
  .status{display:flex;align-items:center;gap:8px;color:var(--muted);font-size:12px;}
  .dot{width:8px;height:8px;border-radius:50%;background:var(--success);animation:pulse 2s infinite;}
  @keyframes pulse{0%,100%{opacity:1}50%{opacity:0.4}}
  .main{padding:32px;max-width:1400px;margin:0 auto;}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin-bottom:32px;}
  .card{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:24px;}
  .card-title{color:var(--muted);font-size:11px;text-transform:uppercase;letter-spacing:1px;margin-bottom:12px;}
  .card-value{font-size:40px;font-weight:800;color:var(--accent2);}
  .card-sub{color:var(--muted);font-size:12px;margin-top:4px;}
  .section{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:24px;margin-bottom:24px;}
  .section-title{font-size:15px;font-weight:600;margin-bottom:20px;display:flex;align-items:center;gap:10px;}
  .section-title::before{content:'';display:inline-block;width:4px;height:18px;background:var(--accent);border-radius:2px;}
  table{width:100%;border-collapse:collapse;}
  th{background:var(--surface2);padding:10px 14px;text-align:left;font-size:11px;text-transform:uppercase;color:var(--muted);letter-spacing:1px;}
  td{padding:10px 14px;border-bottom:1px solid var(--border);font-size:13px;}
  tr:last-child td{border-bottom:none;}
  tr:hover td{background:rgba(99,102,241,.05);}
  .badge{display:inline-block;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:600;}
  .pass{background:rgba(34,197,94,.15);color:#22c55e;}
  .fail{background:rgba(239,68,68,.15);color:#ef4444;}
  .warn{background:rgba(245,158,11,.15);color:#f59e0b;}
  .bar{background:var(--surface2);border-radius:4px;height:6px;margin-top:6px;}
  .bar-fill{height:100%;border-radius:4px;background:linear-gradient(90deg,var(--accent),var(--accent2));}
  .trend-up{color:var(--success);}
  .trend-down{color:var(--danger);}
  a{color:var(--accent2);text-decoration:none;}a:hover{text-decoration:underline;}
  .refresh-btn{background:var(--accent);color:#fff;border:none;padding:8px 16px;border-radius:8px;cursor:pointer;font-size:12px;}
  .refresh-btn:hover{opacity:.85;}
  .empty{color:var(--muted);text-align:center;padding:40px;font-size:13px;}
</style>
</head>
<body>
<nav>
  <div class="logo">AI <span>Test</span> Agent</div>
  <div style="display:flex;align-items:center;gap:16px;">
    <div class="status"><div class="dot"></div>Live Dashboard</div>
    <button class="refresh-btn" onclick="loadAll()">↻ Refresh</button>
  </div>
</nav>

<div class="main">
  <!-- Stat cards -->
  <div class="grid" id="stats-grid">
    <div class="card"><div class="card-title">Total Runs</div><div class="card-value" id="stat-runs">—</div></div>
    <div class="card"><div class="card-title">Avg Pass Rate</div><div class="card-value" id="stat-pass">—</div></div>
    <div class="card"><div class="card-title">Avg Coverage</div><div class="card-value" id="stat-cov">—</div></div>
    <div class="card"><div class="card-title">Top Failure Area</div><div class="card-value" id="stat-fail" style="font-size:22px;">—</div></div>
  </div>

  <!-- Coverage trend -->
  <div class="section">
    <div class="section-title">Coverage Trend (last 5 runs)</div>
    <canvas id="trend-chart" height="80" style="width:100%;"></canvas>
    <div id="trend-table"></div>
  </div>

  <!-- Run history -->
  <div class="section">
    <div class="section-title">Run History</div>
    <table>
      <thead><tr>
        <th>Run ID</th><th>Time</th><th>Total</th><th>Pass</th><th>Fail</th>
        <th>Pass Rate</th><th>Coverage</th><th>Report</th>
      </tr></thead>
      <tbody id="runs-table"><tr><td colspan="8" class="empty">Loading...</td></tr></tbody>
    </table>
  </div>

  <!-- Failure hotspots -->
  <div class="section">
    <div class="section-title">Failure Hotspots (most failing tests)</div>
    <div id="hotspots"></div>
  </div>

  <!-- Reports list -->
  <div class="section">
    <div class="section-title">Generated Reports</div>
    <div id="reports-list"></div>
  </div>
</div>

<script>
async function fetchJSON(url) {
  try { const r = await fetch(url); return r.json(); } catch { return null; }
}

async function loadStats() {
  const stats = await fetchJSON('/api/stats');
  if (!stats) return;
  document.getElementById('stat-runs').textContent = stats.totalRuns || 0;
  document.getElementById('stat-pass').textContent = Math.round(stats.avgPassRate || 0) + '%';
  document.getElementById('stat-cov').textContent = Math.round(stats.avgCoverage || 0) + '%';
  document.getElementById('stat-fail').textContent = stats.hotspots?.[0]?.testId?.split('-').slice(0,2).join('-') || '—';

  // Trend table
  const trend = stats.trend || [];
  const trendHTML = trend.map(t => \`
    <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);">
      <span style="color:var(--muted);font-size:12px;">\${new Date(t.date).toLocaleString('zh-CN')}</span>
      <span>Pass: <b>\${Math.round(t.passRate||0)}%</b></span>
      <span>Coverage: <b>\${Math.round(t.coverage||0)}%</b></span>
    </div>
  \`).join('');
  document.getElementById('trend-table').innerHTML = trendHTML || '<div class="empty">No trend data yet</div>';

  // Hotspots
  const hotspots = stats.hotspots || [];
  const maxCount = hotspots[0]?.failureCount || 1;
  document.getElementById('hotspots').innerHTML = hotspots.length
    ? hotspots.map(h => \`
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px;">
          <span style="color:var(--accent2);font-family:monospace;width:160px;flex-shrink:0;">\${h.testId}</span>
          <div class="bar" style="flex:1;"><div class="bar-fill" style="width:\${Math.round(h.failureCount/maxCount*100)}%"></div></div>
          <span style="color:var(--danger);width:40px;text-align:right;">\${h.failureCount}x</span>
        </div>
      \`).join('')
    : '<div class="empty">No failure hotspots yet 🎉</div>';
}

async function loadRuns() {
  const runs = await fetchJSON('/api/runs');
  if (!runs || !runs.length) {
    document.getElementById('runs-table').innerHTML = '<tr><td colspan="8" class="empty">No runs yet. Start the agent to begin.</td></tr>';
    return;
  }
  document.getElementById('runs-table').innerHTML = runs.reverse().map(r => \`
    <tr>
      <td style="font-family:monospace;font-size:11px;color:var(--accent2);">\${r.runId?.slice(0,8)}...</td>
      <td style="color:var(--muted);">\${new Date(r.startedAt||Date.now()).toLocaleString('zh-CN')}</td>
      <td>\${r.total||0}</td>
      <td style="color:var(--success);">\${r.passed||0}</td>
      <td style="color:var(--danger);">\${r.failed||0}</td>
      <td><span class="badge \${(r.passRate||0)>=80?'pass':'fail'}">\${r.passRate||0}%</span></td>
      <td><span class="badge \${(r.coverage||0)>=80?'pass':'warn'}">\${r.coverage||0}%</span></td>
      <td><a href="/reports/report-\${r.runId}.html" target="_blank">HTML</a> | <a href="/reports/report-\${r.runId}.md" target="_blank">MD</a></td>
    </tr>
  \`).join('');
}

async function loadReports() {
  const reports = await fetchJSON('/api/reports');
  if (!reports?.length) {
    document.getElementById('reports-list').innerHTML = '<div class="empty">No reports generated yet.</div>';
    return;
  }
  document.getElementById('reports-list').innerHTML = \`
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px;">
      \${reports.map(r => \`
        <a href="\${r.path}" target="_blank" style="display:block;background:var(--surface2);border-radius:8px;padding:14px;text-decoration:none;transition:opacity .2s;" onmouseover="this.style.opacity=.8" onmouseout="this.style.opacity=1">
          <div style="color:var(--accent2);font-size:12px;font-family:monospace;">\${r.name}</div>
          <div style="color:var(--muted);font-size:11px;margin-top:4px;">\${Math.round(r.size/1024)}KB</div>
        </a>
      \`).join('')}
    </div>
  \`;
}

async function loadAll() {
  await Promise.all([loadStats(), loadRuns(), loadReports()]);
}

loadAll();
setInterval(loadAll, 15000); // Auto-refresh every 15s
</script>
</body>
</html>`;
}

// ─── Start server ──────────────────────────────────────────────────────────────
const PORT = config.reporting.dashboardPort;
app.listen(PORT, () => {
  log.info(`Dashboard running at http://localhost:${PORT}`);
  console.log(`\n\x1b[36m📊 Dashboard: http://localhost:${PORT}\x1b[0m\n`);
});

export default app;
