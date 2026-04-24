// src/executor/runner.js
// Test runner: orchestrates parallel execution, retry, coverage tracking

import { PlaywrightExecutor } from './playwright-executor.js';
import { APIExecutor } from './api-executor.js';
import { createLogger } from '../utils/logger.js';
import { config } from '../config/index.js';
import { saveRunResult } from '../learner/history-store.js';
import { v4 as uuidv4 } from 'uuid';

const log = createLogger('Runner');

export class TestRunner {
  constructor() {
    this.runId = uuidv4();
    this.results = [];
    this.coverage = new CoverageTracker();
  }

  /**
   * Execute all test cases with parallelism and retry.
   */
  async run(testCases, opts = {}) {
    const workers = opts.workers || config.agent.parallelWorkers;
    const retries = opts.retries ?? config.agent.retryCount;

    log.info(`Starting test run`, {
      runId: this.runId,
      total: testCases.length,
      workers,
      retries,
    });

    // Separate by type for resource management
    const uiTests  = testCases.filter(tc => tc.type === 'ui');
    const apiTests = testCases.filter(tc => tc.type !== 'ui');

    // Run API tests in parallel batches
    const apiResults = await this.runParallel(apiTests, workers, retries, 'api');

    // Run UI tests sequentially (browser is not parallel-safe in this config)
    // For true parallel UI: spawn multiple browser contexts
    const uiResults = await this.runSequential(uiTests, retries, 'ui');

    this.results = [...apiResults, ...uiResults];

    // Track coverage
    this.coverage.compute(testCases, this.results);

    // Persist to history
    await saveRunResult({
      runId: this.runId,
      startedAt: new Date().toISOString(),
      total: testCases.length,
      passed: this.results.filter(r => r.status === 'pass').length,
      failed: this.results.filter(r => r.status === 'fail').length,
      skipped: this.results.filter(r => r.status === 'skip').length,
      coverage: this.coverage.summary(),
      results: this.results,
    });

    return this.getSummary();
  }

  async runParallel(testCases, workers, retries, type) {
    if (testCases.length === 0) return [];

    const apiExec = new APIExecutor();
    await apiExec.authenticate();

    const results = [];
    const queue = [...testCases];

    while (queue.length > 0) {
      const batch = queue.splice(0, workers);
      const batchResults = await Promise.all(
        batch.map(tc => this.runWithRetry(tc, apiExec, retries))
      );
      results.push(...batchResults);
      log.info(`Batch complete`, { remaining: queue.length, done: results.length });
    }

    return results;
  }

  async runSequential(testCases, retries, type) {
    if (testCases.length === 0) return [];

    const uiExec = new PlaywrightExecutor();
    await uiExec.init();

    const results = [];
    for (const tc of testCases) {
      const result = await this.runWithRetry(tc, uiExec, retries);
      results.push(result);
      log.info(`UI test done: ${tc.name} → ${result.status}`);
    }

    await uiExec.close();
    return results;
  }

  async runWithRetry(testCase, executor, maxRetries) {
    let lastResult = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        if (attempt > 0) {
          log.warn(`Retrying test (attempt ${attempt + 1})`, { testId: testCase.id });
          await sleep(1000 * attempt);
        }

        lastResult = await executor.executeTestCase(testCase);
        lastResult.attempt = attempt + 1;
        lastResult.runId = this.runId;

        if (lastResult.status === 'pass') break; // Don't retry on pass

      } catch (err) {
        lastResult = {
          testId: testCase.id,
          testName: testCase.name,
          status: 'error',
          error: err.message,
          attempt: attempt + 1,
          runId: this.runId,
          duration: 0,
        };
      }
    }

    // Tag as flaky if it passed after retry
    if (lastResult?.attempt > 1 && lastResult?.status === 'pass') {
      lastResult.flaky = true;
    }

    return lastResult;
  }

  getSummary() {
    const total  = this.results.length;
    const passed = this.results.filter(r => r.status === 'pass').length;
    const failed = this.results.filter(r => r.status === 'fail').length;
    const errors = this.results.filter(r => r.status === 'error').length;
    const flaky  = this.results.filter(r => r.flaky).length;

    return {
      runId: this.runId,
      total, passed, failed, errors, flaky,
      passRate: total > 0 ? Math.round((passed / total) * 100) : 0,
      failedTests: this.results.filter(r => r.status !== 'pass'),
      coverage: this.coverage.summary(),
      results: this.results,
    };
  }
}

// ─── Coverage Tracker ──────────────────────────────────────────────────────────

class CoverageTracker {
  constructor() {
    this.featureCoverage = {};
    this.typeCoverage = {};
    this.priorityCoverage = {};
  }

  compute(testCases, results) {
    const resultMap = new Map(results.map(r => [r.testId, r]));

    for (const tc of testCases) {
      const result = resultMap.get(tc.id);
      const covered = result?.status === 'pass';

      // Feature coverage
      if (!this.featureCoverage[tc.feature]) {
        this.featureCoverage[tc.feature] = { total: 0, covered: 0 };
      }
      this.featureCoverage[tc.feature].total++;
      if (covered) this.featureCoverage[tc.feature].covered++;

      // Type coverage
      if (!this.typeCoverage[tc.type]) {
        this.typeCoverage[tc.type] = { total: 0, covered: 0 };
      }
      this.typeCoverage[tc.type].total++;
      if (covered) this.typeCoverage[tc.type].covered++;

      // Priority coverage
      if (!this.priorityCoverage[tc.priority]) {
        this.priorityCoverage[tc.priority] = { total: 0, covered: 0 };
      }
      this.priorityCoverage[tc.priority].total++;
      if (covered) this.priorityCoverage[tc.priority].covered++;
    }
  }

  summary() {
    const totalTests = Object.values(this.featureCoverage).reduce((s, f) => s + f.total, 0);
    const coveredTests = Object.values(this.featureCoverage).reduce((s, f) => s + f.covered, 0);
    const overallPct = totalTests > 0 ? Math.round((coveredTests / totalTests) * 100) : 0;

    return {
      overall: overallPct,
      byFeature: this.featureCoverage,
      byType: this.typeCoverage,
      byPriority: this.priorityCoverage,
    };
  }
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

export default TestRunner;
