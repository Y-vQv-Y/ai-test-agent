// src/learner/history-store.js
// Persistent storage for test history, failure patterns, and learning data

import { mkdirSync, existsSync, writeFileSync, readFileSync, readdirSync } from 'fs';
import { resolve } from 'path';
import { config } from '../config/index.js';
import { createLogger } from '../utils/logger.js';

const log = createLogger('HistoryStore');

mkdirSync(config.paths.history, { recursive: true });

const HISTORY_FILE = resolve(config.paths.history, 'runs.json');
const FAILURE_FILE = resolve(config.paths.history, 'failures.json');
const STRATEGY_FILE = resolve(config.paths.history, 'strategy.json');

// ─── Run History ───────────────────────────────────────────────────────────────

export async function saveRunResult(runData) {
  const history = loadJSON(HISTORY_FILE, []);
  history.push({
    ...runData,
    savedAt: new Date().toISOString(),
  });

  // Keep last 100 runs
  const trimmed = history.slice(-100);
  writeJSON(HISTORY_FILE, trimmed);
  log.info('Run saved to history', { runId: runData.runId });

  // Also save individual failures for learning
  if (runData.results) {
    await saveFailures(runData.results.filter(r => r.status !== 'pass'), runData.runId);
  }
}

export async function loadHistory(limit = 50) {
  const history = loadJSON(HISTORY_FILE, []);
  return history.slice(-limit);
}

// ─── Failure Records ───────────────────────────────────────────────────────────

export async function saveFailures(failures, runId) {
  const existing = loadJSON(FAILURE_FILE, []);
  const newRecords = failures.map(f => ({
    runId,
    testId: f.testId,
    testName: f.testName,
    result: f.status,
    failureReason: f.error,
    rootCause: f.rootCause?.category,
    timestamp: new Date().toISOString(),
  }));

  const updated = [...existing, ...newRecords].slice(-500);
  writeJSON(FAILURE_FILE, updated);
}

export async function loadFailureHistory(limit = 100) {
  return loadJSON(FAILURE_FILE, []).slice(-limit);
}

// ─── Strategy Store ────────────────────────────────────────────────────────────

export async function saveStrategy(strategy) {
  writeJSON(STRATEGY_FILE, {
    ...strategy,
    updatedAt: new Date().toISOString(),
  });
  log.info('Strategy saved');
}

export async function loadStrategy() {
  return loadJSON(STRATEGY_FILE, defaultStrategy());
}

function defaultStrategy() {
  return {
    priorityWeights: { critical: 1.0, high: 0.8, medium: 0.5, low: 0.2 },
    typeDistribution: {
      functional: 0.30,
      boundary: 0.20,
      exception: 0.20,
      regression: 0.15,
      api: 0.10,
      ui: 0.05,
    },
    maxCasesPerFeature: 10,
    focusAreas: [],
    skipPatterns: [],
    regressionThreshold: 0.1,
    updatedAt: new Date().toISOString(),
    version: 1,
  };
}

// ─── Aggregated Stats ──────────────────────────────────────────────────────────

export function getAggregateStats(history) {
  if (!history.length) return {};

  const totalRuns = history.length;
  const avgPassRate = history.reduce((s, r) => s + (r.passRate || 0), 0) / totalRuns;
  const avgCoverage = history.reduce((s, r) => s + (r.coverage?.overall || 0), 0) / totalRuns;

  // Failure hotspots
  const allFailures = history.flatMap(r => r.results || [])
    .filter(r => r.status !== 'pass');

  const failuresByTest = allFailures.reduce((acc, f) => {
    acc[f.testId] = (acc[f.testId] || 0) + 1;
    return acc;
  }, {});

  const hotspots = Object.entries(failuresByTest)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([testId, count]) => ({ testId, failureCount: count }));

  // Trend (last 5 runs)
  const trend = history.slice(-5).map(r => ({
    runId: r.runId,
    passRate: r.passRate,
    coverage: r.coverage?.overall,
    date: r.startedAt,
  }));

  return { totalRuns, avgPassRate, avgCoverage, hotspots, trend };
}

// ─── Utils ─────────────────────────────────────────────────────────────────────

function loadJSON(path, fallback) {
  try {
    if (!existsSync(path)) return fallback;
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch { return fallback; }
}

function writeJSON(path, data) {
  writeFileSync(path, JSON.stringify(data, null, 2));
}

export default { saveRunResult, loadHistory, loadFailureHistory, saveStrategy, loadStrategy, getAggregateStats };
