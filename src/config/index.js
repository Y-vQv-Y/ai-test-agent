// src/config/index.js
// Central configuration with validation and defaults

import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');

dotenv.config({ path: resolve(ROOT, '.env') });

// ─── Schema validator for config values ───────────────────────────────────────
function requireEnv(key, fallback = null) {
  const val = process.env[key] ?? fallback;
  if (val === null || val === undefined) {
    throw new Error(`[Config] Required env var ${key} is missing`);
  }
  return val;
}

function intEnv(key, fallback) {
  const val = parseInt(process.env[key] ?? fallback, 10);
  if (isNaN(val)) throw new Error(`[Config] ${key} must be an integer`);
  return val;
}

function boolEnv(key, fallback) {
  const val = (process.env[key] ?? String(fallback)).toLowerCase();
  return val === 'true' || val === '1';
}

// ─── Allowed tool whitelist ────────────────────────────────────────────────────
const ALLOWED_TOOLS_RAW = (process.env.ALLOWED_TOOLS || 'playwright,axios,validator').split(',').map(s => s.trim());

const TOOL_WHITELIST = new Set(ALLOWED_TOOLS_RAW);

export function isToolAllowed(toolName) {
  return TOOL_WHITELIST.has(toolName);
}

// ─── Main config export ────────────────────────────────────────────────────────
export const config = {
  root: ROOT,

  target: {
    url: process.env.TARGET_URL || 'http://localhost:3000',
    username: process.env.TARGET_USERNAME || '',
    password: process.env.TARGET_PASSWORD || '',
    apiBase: process.env.TARGET_API_BASE_URL || 'http://localhost:3000/api',
  },

  ai: {
    model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
    maxTokens: 4096,
  },

  agent: {
    maxTestCasesPerRun: intEnv('MAX_TEST_CASES_PER_RUN', 50),
    parallelWorkers: intEnv('PARALLEL_WORKERS', 3),
    testTimeoutMs: intEnv('TEST_TIMEOUT_MS', 30000),
    retryCount: intEnv('RETRY_COUNT', 2),
    coverageTarget: intEnv('COVERAGE_TARGET', 80),
  },

  safety: {
    allowedTools: TOOL_WHITELIST,
    readonlyMode: boolEnv('READONLY_MODE', false),
    autoRollback: boolEnv('AUTO_ROLLBACK', true),
  },

  paths: {
    specs: resolve(ROOT, process.env.SPEC_DIR || './specs'),
    history: resolve(ROOT, process.env.HISTORY_DIR || './data/history'),
    snapshots: resolve(ROOT, process.env.SNAPSHOT_DIR || './data/snapshots'),
    reports: resolve(ROOT, process.env.REPORT_DIR || './reports'),
    logs: resolve(ROOT, process.env.LOG_DIR || './logs'),
  },

  reporting: {
    dashboardPort: intEnv('DASHBOARD_PORT', 3399),
  },

  logging: {
    level: process.env.LOG_LEVEL || 'info',
  },
};

export default config;
