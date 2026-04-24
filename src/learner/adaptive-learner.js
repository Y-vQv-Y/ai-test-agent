// src/learner/adaptive-learner.js
// Step 5: Auto-evolve test strategy based on historical data and failure patterns

import { callAI } from '../utils/ai-client.js';
import {
  loadHistory,
  loadFailureHistory,
  loadStrategy,
  saveStrategy,
  getAggregateStats,
} from './history-store.js';
import { createLogger } from '../utils/logger.js';

const log = createLogger('AdaptiveLearner');

const SYSTEM_PROMPT = `You are a QA strategy optimizer. Analyze historical test data and evolve the test strategy.

Output ONLY valid JSON. No markdown, no preamble.

Output schema:
{
  "updatedStrategy": {
    "priorityWeights": { "critical": 1.0, "high": 0.8, "medium": 0.5, "low": 0.2 },
    "typeDistribution": {
      "functional": 0.30, "boundary": 0.20, "exception": 0.20,
      "regression": 0.15, "api": 0.10, "ui": 0.05
    },
    "maxCasesPerFeature": 10,
    "focusAreas": ["area1", "area2"],
    "skipPatterns": ["flaky_pattern_1"],
    "regressionThreshold": 0.1,
    "version": 2
  },
  "reasoning": "Explanation of changes made",
  "insights": [
    "Insight 1: boundary tests have 3x higher defect rate",
    "Insight 2: auth module is most fragile area"
  ],
  "recommendations": [
    "Increase boundary test coverage for user input fields",
    "Add more auth edge cases"
  ]
}`;

/**
 * Learn from historical test data and update the test strategy.
 * Called after each test run or on a schedule.
 */
export async function evolveStrategy() {
  log.info('Running adaptive learning cycle...');

  const history = await loadHistory(20);
  const failures = await loadFailureHistory(100);
  const currentStrategy = await loadStrategy();
  const stats = getAggregateStats(history);

  if (history.length < 2) {
    log.info('Insufficient history for learning (need 2+ runs)');
    return currentStrategy;
  }

  const prompt = `
## Current Test Strategy:
${JSON.stringify(currentStrategy, null, 2)}

## Aggregate Stats (${history.length} runs):
- Average Pass Rate: ${Math.round(stats.avgPassRate)}%
- Average Coverage: ${Math.round(stats.avgCoverage)}%

## Recent Trend (last 5 runs):
${JSON.stringify(stats.trend, null, 2)}

## Top Failure Hotspots:
${JSON.stringify(stats.hotspots, null, 2)}

## Failure Root Causes (last 100 failures):
${summarizeFailures(failures)}

## Learning Objectives:
1. Maximize defect detection rate (find more real bugs)
2. Minimize false positive rate (reduce noise)
3. Improve coverage in weak areas
4. Increase regression weight for historically unstable areas
5. Skip or quarantine known-flaky tests
6. Shift priority to high-risk areas

Based on this data, propose an evolved test strategy.
Explain what you changed and why based on the evidence.`;

  const result = await callAI(SYSTEM_PROMPT, prompt, { jsonMode: true });

  const newStrategy = {
    ...result.updatedStrategy,
    insights: result.insights,
    recommendations: result.recommendations,
    reasoning: result.reasoning,
    learnedAt: new Date().toISOString(),
    version: (currentStrategy.version || 1) + 1,
  };

  await saveStrategy(newStrategy);

  log.info('Strategy evolved', {
    version: newStrategy.version,
    insights: newStrategy.insights?.length,
    changes: newStrategy.reasoning?.slice(0, 100),
  });

  return newStrategy;
}

/**
 * Apply learned strategy to prioritize/filter test cases.
 */
export async function applyStrategy(testCases) {
  const strategy = await loadStrategy();
  const failureHistory = await loadFailureHistory(100);

  // Build a flaky test set
  const flakyTests = new Set(
    failureHistory
      .filter(f => f.rootCause === 'flaky')
      .map(f => f.testId)
  );

  // Build failure hotspot map
  const hotspotScore = failureHistory.reduce((acc, f) => {
    acc[f.testId] = (acc[f.testId] || 0) + 1;
    return acc;
  }, {});

  return testCases
    // Filter out quarantined patterns
    .filter(tc => !strategy.skipPatterns?.some(p => tc.name.includes(p)))
    // Score each test case
    .map(tc => ({
      ...tc,
      _score: computeScore(tc, strategy, flakyTests, hotspotScore),
      _flaky: flakyTests.has(tc.id),
      _hotspot: hotspotScore[tc.id] || 0,
    }))
    // Sort by score (highest priority first)
    .sort((a, b) => b._score - a._score);
}

/**
 * Compute test case priority score based on strategy weights.
 */
function computeScore(tc, strategy, flakyTests, hotspotScore) {
  const priorityWeight = strategy.priorityWeights[tc.priority] || 0.5;
  const typeWeight = strategy.typeDistribution[tc.type] || 0.1;
  const hotspot = Math.min((hotspotScore[tc.id] || 0) * 0.1, 0.5); // bonus for historically failing
  const flakyPenalty = flakyTests.has(tc.id) ? -0.3 : 0;
  const focusBonus = strategy.focusAreas?.some(a => tc.tags?.includes(a)) ? 0.2 : 0;

  return priorityWeight + typeWeight + hotspot + flakyPenalty + focusBonus;
}

function summarizeFailures(failures) {
  const byRootCause = failures.reduce((acc, f) => {
    const cat = f.rootCause || 'unknown';
    acc[cat] = (acc[cat] || 0) + 1;
    return acc;
  }, {});

  const byTest = failures.reduce((acc, f) => {
    acc[f.testId] = (acc[f.testId] || 0) + 1;
    return acc;
  }, {});

  return `Root Cause Distribution: ${JSON.stringify(byRootCause)}
Top Failing Tests: ${JSON.stringify(
    Object.entries(byTest).sort((a, b) => b[1] - a[1]).slice(0, 5)
  )}`;
}

export default { evolveStrategy, applyStrategy };
