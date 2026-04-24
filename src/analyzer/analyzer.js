// src/analyzer/analyzer.js
// Step 4: AI-powered failure analysis and root cause attribution

import { callAI } from '../utils/ai-client.js';
import { buildContext } from '../agent/rag.js';
import { createLogger } from '../utils/logger.js';

const log = createLogger('Analyzer');

const SYSTEM_PROMPT = `You are a senior QA engineer specializing in test failure analysis and root cause attribution.

Analyze test failures and return structured JSON. No markdown, no preamble.

Output schema:
{
  "failures": [
    {
      "testId": "TC-API-001",
      "rootCause": {
        "category": "env|code|data|flaky|spec|auth|network|timeout|selector",
        "subcategory": "specific sub-type",
        "description": "Clear explanation of why the test failed",
        "confidence": 0.95,
        "evidence": ["specific error message", "step that failed", "response code"]
      },
      "isGenuineDefect": true,
      "isFalsePositive": false,
      "falsePositiveReason": null,
      "severity": "blocker|critical|major|minor|trivial",
      "suggestedFix": "Specific actionable fix",
      "affectedAreas": ["auth", "user-management"],
      "regressionRisk": "high|medium|low",
      "recommendation": "fix|skip|retry|investigate|update-spec"
    }
  ],
  "summary": {
    "genuineDefects": 3,
    "falsePositives": 1,
    "flakyTests": 2,
    "topRootCause": "authentication",
    "defectDetectionRate": 0.87,
    "falsePositiveRate": 0.13,
    "actionItems": ["Fix auth middleware", "Update test selectors for new UI"]
  }
}

Root cause categories:
- env: Environment/infrastructure issues (DB down, wrong URL)
- code: Application bug (logic error, missing feature)
- data: Test data issue (bad data, missing fixture)
- flaky: Non-deterministic test (timing, race condition)
- spec: Test case itself is wrong (wrong expectation)
- auth: Authentication/authorization failure
- network: Network/connectivity issue
- timeout: Performance issue causing timeout
- selector: UI element not found (stale locator)`;

/**
 * Analyze test run failures with AI-powered root cause attribution.
 * @param {RunSummary} runSummary - complete test run results
 * @returns {Promise<AnalysisReport>}
 */
export async function analyzeFailures(runSummary) {
  const failures = runSummary.results?.filter(r => r.status !== 'pass') || [];

  if (failures.length === 0) {
    log.info('No failures to analyze');
    return {
      failures: [],
      summary: {
        genuineDefects: 0,
        falsePositives: 0,
        flakyTests: 0,
        defectDetectionRate: 1.0,
        falsePositiveRate: 0,
        actionItems: [],
      },
    };
  }

  log.info(`Analyzing ${failures.length} failures`);

  // Get spec context for understanding expected behavior
  const specContext = buildContext('authentication login error API endpoint', 5);

  const prompt = `
## Test Run Summary:
- Run ID: ${runSummary.runId}
- Total: ${runSummary.total}, Passed: ${runSummary.passed}, Failed: ${runSummary.failed}
- Coverage: ${runSummary.coverage?.overall}%

## Failed Tests:
${failures.map(f => formatFailure(f)).join('\n\n---\n\n')}

## Spec Context (for expected behavior reference):
${specContext}

## Analysis Guidelines:
1. Distinguish genuine defects from flaky tests (look for timeout/selector errors)
2. Identify false positives (test is wrong, app is correct)
3. Group related failures (same root cause)
4. Provide actionable fix suggestions
5. Flag high-severity issues (auth bypass, data loss, security)
6. Calculate defect detection rate vs false positive rate

Analyze ALL ${failures.length} failures and return the complete JSON analysis.`;

  const analysis = await callAI(SYSTEM_PROMPT, prompt, { jsonMode: true, maxTokens: 4096 });

  // Enrich with severity scores
  const enriched = enrichAnalysis(analysis, runSummary);
  
  log.info('Analysis complete', {
    genuineDefects: enriched.summary.genuineDefects,
    falsePositives: enriched.summary.falsePositives,
    defectDetectionRate: enriched.summary.defectDetectionRate,
  });

  return enriched;
}

/**
 * Compute KPI metrics from analysis.
 */
export function computeKPIs(runSummary, analysis) {
  const total = runSummary.total || 0;
  const passed = runSummary.passed || 0;
  const failed = runSummary.failed || 0;

  const genuineDefects = analysis.summary?.genuineDefects || 0;
  const falsePositives = analysis.summary?.falsePositives || 0;

  return {
    // Coverage: % of features/paths exercised by passing tests
    testCoverage: runSummary.coverage?.overall || 0,

    // DDR: Genuine defects found / total defects (approx by failures)
    defectDetectionRate: failed > 0
      ? Math.round((genuineDefects / failed) * 100) / 100
      : 1.0,

    // FPR: False positives / total failures
    falsePositiveRate: failed > 0
      ? Math.round((falsePositives / failed) * 100) / 100
      : 0,

    // Pass rate
    passRate: total > 0 ? Math.round((passed / total) * 100) : 0,

    // Flaky rate
    flakyRate: total > 0
      ? Math.round((runSummary.flaky / total) * 100)
      : 0,

    aboveTarget: (runSummary.coverage?.overall || 0) >= 80,
  };
}

// ─── Helpers ───────────────────────────────────────────────────────────────────

function formatFailure(failure) {
  return `Test ID: ${failure.testId}
Name: ${failure.testName}
Type: ${failure.type}
Status: ${failure.status}
Error: ${failure.error || 'No error message'}
Attempt: ${failure.attempt || 1}
Duration: ${failure.duration}ms
Flaky: ${failure.flaky || false}
Steps Failed: ${failure.steps?.filter(s => s.status === 'fail').map(s => s.description || s.action).join(', ') || 'N/A'}
Last Response: ${failure.responses?.slice(-1)[0] ? JSON.stringify(failure.responses.slice(-1)[0]).slice(0, 300) : 'N/A'}`;
}

function enrichAnalysis(analysis, runSummary) {
  const failures = analysis.failures || [];

  // Compute rates if AI didn't
  const total = runSummary.failed || failures.length;
  const genuine = failures.filter(f => f.isGenuineDefect).length;
  const fp = failures.filter(f => f.isFalsePositive).length;
  const flaky = failures.filter(f => f.rootCause?.category === 'flaky').length;

  return {
    ...analysis,
    failures,
    summary: {
      genuineDefects: genuine,
      falsePositives: fp,
      flakyTests: flaky,
      topRootCause: getMostCommon(failures.map(f => f.rootCause?.category)),
      defectDetectionRate: total > 0 ? Math.round((genuine / total) * 100) / 100 : 1,
      falsePositiveRate: total > 0 ? Math.round((fp / total) * 100) / 100 : 0,
      actionItems: analysis.summary?.actionItems || [],
    },
  };
}

function getMostCommon(arr) {
  const counts = arr.reduce((acc, v) => ({ ...acc, [v]: (acc[v] || 0) + 1 }), {});
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'unknown';
}

export default { analyzeFailures, computeKPIs };
