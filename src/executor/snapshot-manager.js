// src/executor/snapshot-manager.js
// Page state snapshots for rollback support

import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config/index.js';
import { createLogger } from '../utils/logger.js';

const log = createLogger('Snapshot');
mkdirSync(config.paths.snapshots, { recursive: true });

/**
 * Take a page snapshot (URL + DOM + local storage) for rollback.
 */
export async function takeSnapshot(page, testId) {
  const id = uuidv4();
  const snapshotPath = resolve(config.paths.snapshots, `${testId}-${id}.json`);

  try {
    const snapshot = {
      id,
      testId,
      timestamp: new Date().toISOString(),
      url: page.url(),
      localStorage: await page.evaluate(() => {
        try { return JSON.parse(JSON.stringify(localStorage)); } catch { return {}; }
      }),
      cookies: await page.context().cookies(),
    };

    writeFileSync(snapshotPath, JSON.stringify(snapshot, null, 2));
    log.debug('Snapshot taken', { id, testId });
    return id;

  } catch (err) {
    log.warn('Failed to take snapshot', { error: err.message });
    return null;
  }
}

/**
 * Restore page state from snapshot.
 */
export async function restoreSnapshot(page, snapshotId, testId) {
  const snapshotPath = resolve(config.paths.snapshots, `${testId}-${snapshotId}.json`);
  if (!existsSync(snapshotPath)) {
    log.warn('Snapshot not found', { snapshotId });
    return false;
  }

  try {
    const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));

    // Restore cookies
    if (snapshot.cookies?.length) {
      await page.context().addCookies(snapshot.cookies);
    }

    // Navigate back to original URL
    await page.goto(snapshot.url, { waitUntil: 'networkidle' });

    // Restore localStorage
    if (snapshot.localStorage && Object.keys(snapshot.localStorage).length > 0) {
      await page.evaluate((storage) => {
        for (const [key, value] of Object.entries(storage)) {
          localStorage.setItem(key, value);
        }
      }, snapshot.localStorage);
    }

    log.info('Snapshot restored', { snapshotId, url: snapshot.url });
    return true;

  } catch (err) {
    log.error('Failed to restore snapshot', { error: err.message });
    return false;
  }
}

export default { takeSnapshot, restoreSnapshot };
