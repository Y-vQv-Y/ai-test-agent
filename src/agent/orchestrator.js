// src/agent/orchestrator.js
// Main AI Agent orchestrator - full 5-step pipeline with safety controls

import { ingestSpecs, ingestRaw } from './rag.js';
import { parseRequirements, parseOpenAPISpec, discoverAppFromURL } from './requirement-parser.js';
import { generateTestCases } from '../generator/test-generator.js';
import { TestRunner } from '../executor/runner.js';
import { analyzeFailures, computeKPIs } from '../analyzer/analyzer.js';
import { evolveStrategy, applyStrategy } from '../learner/adaptive-learner.js';
import { saveTestCases, generateHTMLReport, generateMarkdownReport } from '../reporter/generator.js';
import { createLogger } from '../utils/logger.js';
import { config, isToolAllowed } from '../config/index.js';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'fs';
import { resolve, extname } from 'path';
import { v4 as uuidv4 } from 'uuid';

const log = createLogger('Orchestrator');

export class AgentOrchestrator {
  constructor(opts = {}) {
    this.runId = uuidv4();
    this.opts = opts;
    this.state = {
      phase: 'idle',
      requirements: null,
      testCases: [],
      runSummary: null,
      analysis: null,
      kpis: null,
      strategy: null,
    };
    this.checkSafety();
  }

  checkSafety() {
    // Verify tool whitelist
    const required = ['playwright', 'axios', 'validator'];
    for (const tool of required) {
      if (!isToolAllowed(tool)) {
        throw new Error(`[Safety] Required tool "${tool}" is not in whitelist`);
      }
    }
    log.info('Safety checks passed', { allowedTools: [...config.safety.allowedTools] });
  }

  /**
   * Run the full agent pipeline.
   * @param {AgentInput} input - { requirementText?, specFile?, targetUrl? }
   */
  async run(input = {}) {
    log.info('=== AI Test Agent Starting ===', { runId: this.runId });

    const startTime = Date.now();

    try {
      // ── Phase 1: Ingest specs & understand requirements ──────────────────
      await this.phase('ingest', () => this.ingestPhase(input));

      // ── Phase 2: Generate test cases ─────────────────────────────────────
      await this.phase('generate', () => this.generatePhase());

      // ── Phase 3: Execute tests ────────────────────────────────────────────
      await this.phase('execute', () => this.executePhase());

      // ── Phase 4: Analyze results ──────────────────────────────────────────
      await this.phase('analyze', () => this.analyzePhase());

      // ── Phase 5: Evolve strategy ──────────────────────────────────────────
      await this.phase('evolve', () => this.evolvePhase());

      // ── Output: Generate reports ──────────────────────────────────────────
      await this.phase('report', () => this.reportPhase());

    } catch (err) {
      log.error('Agent pipeline failed', { phase: this.state.phase, error: err.message });
      // Graceful degradation: generate partial report if possible
      if (this.state.testCases.length > 0) {
        log.warn('Attempting partial report generation...');
        try { await this.reportPhase(true); } catch {}
      }
      throw err;
    }

    const totalTime = Math.round((Date.now() - startTime) / 1000);
    log.info(`=== Agent Complete in ${totalTime}s ===`, { runId: this.runId });

    return this.getSummaryOutput();
  }

  // ──────────────────────────────────────────────────────────────────────────────
  // Phase implementations
  // ──────────────────────────────────────────────────────────────────────────────

  async ingestPhase(input) {
    // Ingest spec files from directory
    await ingestSpecs(config.paths.specs);

    // Ingest additional spec if provided
    if (input.specContent) {
      ingestRaw('input-spec', input.specContent, 'openapi');
    }

    // Parse requirements
    let requirementText = input.requirementText || '';

    if (!requirementText && input.specFile) {
      if (existsSync(input.specFile)) {
        requirementText = readFileSync(input.specFile, 'utf8');
      }
    }

    if (!requirementText) {
      // Discover from target URL
      log.info('No requirements provided, discovering from target URL...');
      requirementText = `Test the web application at ${config.target.url}. 
        Cover: authentication, main dashboard, CRUD operations, form validation, 
        API endpoints, error handling, security, and edge cases.`;
    }

    this.state.requirements = await parseRequirements(requirementText);
    log.info('Phase 1 complete', { features: this.state.requirements.features.length });
  }

  async generatePhase() {
    const rawCases = await generateTestCases(this.state.requirements, {
      maxCases: config.agent.maxTestCasesPerRun,
      types: ['functional', 'boundary', 'exception', 'regression', 'api', 'ui'],
    });

    // Apply learned strategy for prioritization
    this.state.testCases = await applyStrategy(rawCases);

    log.info('Phase 2 complete', {
      generated: rawCases.length,
      afterStrategy: this.state.testCases.length,
    });
  }

  async executePhase() {
    const runner = new TestRunner();
    // Override runId for tracking
    runner.runId = this.runId;

    this.state.runSummary = await runner.run(this.state.testCases, {
      workers: config.agent.parallelWorkers,
      retries: config.agent.retryCount,
    });

    log.info('Phase 3 complete', {
      passed: this.state.runSummary.passed,
      failed: this.state.runSummary.failed,
      coverage: this.state.runSummary.coverage?.overall,
    });
  }

  async analyzePhase() {
    this.state.analysis = await analyzeFailures(this.state.runSummary);
    this.state.kpis = computeKPIs(this.state.runSummary, this.state.analysis);

    log.info('Phase 4 complete', {
      genuineDefects: this.state.analysis.summary.genuineDefects,
      falsePositives: this.state.analysis.summary.falsePositives,
      coverage: this.state.kpis.testCoverage,
      ddr: this.state.kpis.defectDetectionRate,
      fpr: this.state.kpis.falsePositiveRate,
    });
  }

  async evolvePhase() {
    this.state.strategy = await evolveStrategy();
    log.info('Phase 5 complete', { strategyVersion: this.state.strategy.version });
  }

  async reportPhase(partial = false) {
    // Save test cases
    const { jsonPath, mdPath } = saveTestCases(this.state.testCases, this.runId);

    // Generate HTML report
    const htmlPath = generateHTMLReport(
      this.state.runSummary || { runId: this.runId, total: this.state.testCases.length, passed: 0, failed: 0, results: [], coverage: {} },
      this.state.analysis || { failures: [], summary: {} },
      this.state.kpis || {},
      this.state.strategy,
    );

    // Generate Markdown report
    const mdReportPath = generateMarkdownReport(
      this.state.runSummary || { runId: this.runId, total: this.state.testCases.length, passed: 0, failed: 0, results: [], coverage: {} },
      this.state.analysis || { failures: [], summary: {} },
      this.state.kpis || {},
      this.state.strategy,
    );

    // Save machine-readable output
    const jsonReportPath = resolve(config.paths.reports, `full-report-${this.runId}.json`);
    writeFileSync(jsonReportPath, JSON.stringify(this.getSummaryOutput(), null, 2));

    log.info('Reports generated', { htmlPath, mdReportPath, jsonReportPath });

    this.state.reportPaths = { htmlPath, mdReportPath, jsonReportPath, testCasesJson: jsonPath, testCasesMd: mdPath };
  }

  async phase(name, fn) {
    this.state.phase = name;
    log.info(`--- Phase: ${name.toUpperCase()} ---`);
    const start = Date.now();
    await fn();
    log.info(`Phase ${name} done in ${Date.now() - start}ms`);
  }

  getSummaryOutput() {
    return {
      runId: this.runId,
      target: config.target.url,
      timestamp: new Date().toISOString(),
      testCases: {
        total: this.state.testCases.length,
        byType: countBy(this.state.testCases, 'type'),
        byPriority: countBy(this.state.testCases, 'priority'),
      },
      execution: {
        total: this.state.runSummary?.total,
        passed: this.state.runSummary?.passed,
        failed: this.state.runSummary?.failed,
        flaky: this.state.runSummary?.flaky,
        passRate: this.state.runSummary?.passRate,
      },
      kpis: this.state.kpis,
      analysis: {
        genuineDefects: this.state.analysis?.summary?.genuineDefects,
        falsePositives: this.state.analysis?.summary?.falsePositives,
        topRootCause: this.state.analysis?.summary?.topRootCause,
        actionItems: this.state.analysis?.summary?.actionItems,
      },
      strategy: {
        version: this.state.strategy?.version,
        insights: this.state.strategy?.insights,
      },
      reports: this.state.reportPaths,
    };
  }
}

function countBy(arr, key) {
  return arr.reduce((acc, item) => {
    acc[item[key]] = (acc[item[key]] || 0) + 1;
    return acc;
  }, {});
}

export default AgentOrchestrator;
