// src/utils/logger.js
import { createWriteStream, mkdirSync } from 'fs';
import { resolve } from 'path';
import { config } from '../config/index.js';

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const COLORS = {
  error: '\x1b[31m', warn: '\x1b[33m', info: '\x1b[36m',
  debug: '\x1b[90m', reset: '\x1b[0m',
};

mkdirSync(config.paths.logs, { recursive: true });

const logStream = createWriteStream(
  resolve(config.paths.logs, `agent-${new Date().toISOString().slice(0,10)}.log`),
  { flags: 'a' }
);

function log(level, component, message, meta = {}) {
  const configLevel = LEVELS[config.logging.level] ?? 2;
  if (LEVELS[level] > configLevel) return;

  const ts = new Date().toISOString();
  const metaStr = Object.keys(meta).length ? ' ' + JSON.stringify(meta) : '';
  const line = `[${ts}] [${level.toUpperCase()}] [${component}] ${message}${metaStr}`;

  // Console with color
  const color = COLORS[level] || '';
  console.log(`${color}${line}${COLORS.reset}`);

  // File (no color)
  logStream.write(line + '\n');
}

export function createLogger(component) {
  return {
    error: (msg, meta) => log('error', component, msg, meta),
    warn:  (msg, meta) => log('warn',  component, msg, meta),
    info:  (msg, meta) => log('info',  component, msg, meta),
    debug: (msg, meta) => log('debug', component, msg, meta),
  };
}

export default createLogger;
