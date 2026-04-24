// src/generator/test-generator.js
// Step 2: Auto-generate test cases from parsed requirements

import { callAI } from '../utils/ai-client.js';
import { buildContext } from '../agent/rag.js';
import { validateTestCases } from '../validator/param-validator.js';
import { loadHistory } from '../learner/history-store.js';
import { createLogger } from '../utils/logger.js';
import { config } from '../config/index.js';
import { v4 as uuidv4 } from 'uuid';

const log = createLogger('TestGenerator');

const SYSTEM_PROMPT = `You are a senior QA engineer. Generate comprehensive test cases from requirements.

Output ONLY a JSON array of test case objects. No markdown, no preamble.

Each test case MUST follow this exact schema:
{
  "id": "TC-[TYPE]-[NUMBER]",        // e.g. TC-API-001, TC-UI-002, TC-BOUND-003
  "name": "Descriptive test name",
  "type": "functional|boundary|exception|regression|api|ui",
  "priority": "critical|high|medium|low",
  "feature": "Feature ID (F-001)",
  "tags": ["login", "auth", "smoke"],
  "preconditions": ["User is logged in", "App is on /dashboard"],
  "steps": [
    {
      "action": "navigate|click|fill|select|assert|apiCall|waitFor",
      "target": "selector or URL or field name",
      "value": "input value if applicable",
      "description": "Human readable description"
    }
  ],
  "expectedResult": "What should happen",
  "testData": { "key": "value" },
  "coverageArea": "auth|crud|validation|security|performance|ux",
  "isDestructive": false,
  "rollbackSteps": []
}

Rules:
- Generate BOTH positive (happy path) and negative (error) cases
- Include boundary values (min, max, empty, null, overflow)
- Include security checks (XSS, SQL injection attempts in inputs)
- Mark destructive tests explicitly (isDestructive: true) with rollback steps
- Regression tests should reference specific past bug patterns
- For UI tests: use data-testid selectors first, then semantic HTML, then CSS
- For API tests: include all status codes (200, 400, 401, 403, 404, 422, 500)`;

/**
 * Generate test cases for parsed requirements.
 * @param {ParsedRequirements} requirements
 * @param {object} opts - { maxCases, types, includeHistory }
 * @returns {Promise<TestCase[]>}
 */
export async function generateTestCases(requirements, opts = {}) {
  const maxCases = opts.maxCases || config.agent.maxTestCasesPerRun;
  const types = opts.types || ['functional', 'boundary', 'exception', 'regression', 'api', 'ui'];

  log.info('Generating test cases', { features: requirements.features.length, maxCases });

  // Load historical failure patterns for regression focus
  const history = await loadHistory();
  const failurePatterns = history.slice(-20).filter(h => h.result === 'fail');

  const allCases = [];

  for (const feature of requirements.features) {
    const specContext = buildContext(`${feature.name} ${feature.description}`, 5);
    const cases = await generateForFeature(feature, requirements, {
      maxCases: Math.ceil(maxCases / requirements.features.length),
      types,
      specContext,
      failurePatterns,
    });
    allCases.push(...cases);
  }

  // Validate all generated test cases
  const validated = validateTestCases(allCases);

  // Deduplicate by name similarity
  const deduped = deduplicateCases(validated);

  // Sort by priority
  const sorted = sortByPriority(deduped);

  log.info('Test cases generated', {
    total: sorted.length,
    byType: countByType(sorted),
    byPriority: countByPriority(sorted),
  });

  return sorted;
}

async function generateForFeature(feature, requirements, opts) {
  const { maxCases, types, specContext, failurePatterns } = opts;

  const historyContext = failurePatterns.length > 0
    ? `\n\n## Historical Failure Patterns (focus regression coverage here):\n${
        failurePatterns.map(f => `- [${f.testId}] ${f.testName}: ${f.failureReason}`).join('\n')
      }`
    : '';

  const prompt = `
## Feature to Test:
ID: ${feature.id}
Name: ${feature.name}
Description: ${feature.description}
Priority: ${feature.priority}

## User Stories:
${feature.userStories.join('\n')}

## Acceptance Criteria:
${feature.acceptance.join('\n')}

## API Endpoints:
${JSON.stringify(feature.endpoints, null, 2)}

## UI Flows:
${JSON.stringify(feature.uiFlows, null, 2)}

## Data Constraints:
${JSON.stringify(feature.dataConstraints, null, 2)}

## Known Risks:
${feature.risks.join('\n')}

## Spec Context:
${specContext}
${historyContext}

## Configuration:
- Target URL: ${config.target.url}
- API Base: ${config.target.apiBase}
- Auth Required: ${requirements.constraints.requiresAuth}
- Allow Destructive: ${requirements.constraints.allowDestructive}

## Test Types to Generate: ${types.join(', ')}
## Max Test Cases: ${maxCases}

Generate ${maxCases} test cases covering: functional (happy paths), boundary conditions, 
exception/error handling, and regression (based on failure history above).
Include both UI and API test cases where applicable.
Safety: Mark any data-modifying tests with isDestructive:true and include rollbackSteps.
`;

  const cases = await callAI(SYSTEM_PROMPT, prompt, { jsonMode: true, maxTokens: 4096 });

  // Ensure array
  const caseArray = Array.isArray(cases) ? cases : (cases.testCases || []);

  // Assign sequential IDs if missing or malformed
  return caseArray.map((tc, i) => ({
    ...tc,
    id: tc.id || generateID(tc.type, i),
    feature: feature.id,
    generatedAt: new Date().toISOString(),
    runId: null,
    result: null,
  }));
}

// ─── Helpers ───────────────────────────────────────────────────────────────────

function generateID(type, index) {
  const prefix = {
    functional: 'TC-FUNC',
    boundary: 'TC-BOUND',
    exception: 'TC-EXC',
    regression: 'TC-REG',
    api: 'TC-API',
    ui: 'TC-UI',
  }[type] || 'TC-GEN';
  return `${prefix}-${String(index + 1).padStart(3, '0')}`;
}

function deduplicateCases(cases) {
  const seen = new Set();
  return cases.filter(tc => {
    const key = tc.name.toLowerCase().replace(/\s+/g, '');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function sortByPriority(cases) {
  const order = { critical: 0, high: 1, medium: 2, low: 3 };
  return [...cases].sort((a, b) =>
    (order[a.priority] ?? 4) - (order[b.priority] ?? 4)
  );
}

function countByType(cases) {
  return cases.reduce((acc, tc) => {
    acc[tc.type] = (acc[tc.type] || 0) + 1;
    return acc;
  }, {});
}

function countByPriority(cases) {
  return cases.reduce((acc, tc) => {
    acc[tc.priority] = (acc[tc.priority] || 0) + 1;
    return acc;
  }, {});
}

export default { generateTestCases };
