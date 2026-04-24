// src/agent/requirement-parser.js
// Step 1: Auto-understand requirements from any format

import { callAI } from '../utils/ai-client.js';
import { buildContext } from './rag.js';
import { createLogger } from '../utils/logger.js';
import { config } from '../config/index.js';

const log = createLogger('RequirementParser');

const SYSTEM_PROMPT = `You are a senior QA architect. Your job is to parse requirements (PRD, User Stories, API specs) and extract structured testing requirements.

Output ONLY valid JSON. No markdown fences, no preamble.

Output schema:
{
  "features": [
    {
      "id": "F-001",
      "name": "Feature name",
      "description": "What it does",
      "userStories": ["As a user, I can..."],
      "acceptance": ["Given/When/Then statements"],
      "endpoints": [{ "method": "GET", "path": "/api/v1/...", "description": "..." }],
      "uiFlows": [{ "name": "Login flow", "steps": ["Navigate to /login", "Fill username", "..."] }],
      "dataConstraints": [{ "field": "email", "type": "string", "format": "email", "required": true }],
      "risks": ["edge case 1", "security concern 2"],
      "priority": "critical|high|medium|low"
    }
  ],
  "testScope": {
    "includeUI": true,
    "includeAPI": true,
    "includeUnit": false,
    "browsers": ["chromium"],
    "environments": ["staging"]
  },
  "constraints": {
    "maxDuration": 300,
    "allowDestructive": false,
    "requiresAuth": true,
    "authType": "session|jwt|basic|oauth"
  }
}`;

/**
 * Parse requirements from free-form text + RAG context.
 * @param {string} requirementText - raw PRD / user story / API description
 * @param {object} opts
 * @returns {Promise<ParsedRequirements>}
 */
export async function parseRequirements(requirementText, opts = {}) {
  log.info('Parsing requirements', { textLen: requirementText.length });

  // Retrieve relevant spec context via RAG
  const specContext = buildContext(requirementText, 10);

  const userPrompt = `
## Input Requirements:
${requirementText}

## Retrieved Spec Context (from OpenAPI / PRD files):
${specContext}

## Target Application:
- URL: ${config.target.url}
- API Base: ${config.target.apiBase}
- Auth Required: ${!!config.target.username}

Parse these requirements and return the structured JSON as specified.
Focus on: testable behaviors, edge cases, security concerns, data validation rules.
`;

  const result = await callAI(SYSTEM_PROMPT, userPrompt, { jsonMode: true });

  // Validate and normalize
  const parsed = normalizeRequirements(result);
  log.info('Requirements parsed', {
    features: parsed.features.length,
    includeUI: parsed.testScope.includeUI,
    includeAPI: parsed.testScope.includeAPI,
  });

  return parsed;
}

/**
 * Parse an OpenAPI spec URL/content directly.
 */
export async function parseOpenAPISpec(specContent) {
  log.info('Parsing OpenAPI spec', { len: specContent.length });

  const prompt = `
Extract all API endpoints from this OpenAPI spec and return structured requirements JSON.

OpenAPI Spec:
${specContent.slice(0, 8000)}

Focus on: all HTTP methods and paths, required/optional parameters, request body schemas, response schemas, authentication requirements, error codes.
`;

  return parseRequirements(prompt);
}

/**
 * Discover app structure by crawling the target URL.
 */
export async function discoverAppFromURL(targetUrl) {
  log.info('Discovering app structure from URL', { targetUrl });

  const prompt = `
I need to test a web application at: ${targetUrl}
Login credentials: username="${config.target.username}", password="[REDACTED]"

Based on this URL, infer the likely features to test:
- Common web app patterns (login, dashboard, CRUD operations, forms, etc.)
- API patterns (/api/v1/, /graphql, etc.)
- Authentication flows

Generate requirements for a comprehensive test plan.
`;

  return parseRequirements(prompt);
}

// ─── Normalizer ────────────────────────────────────────────────────────────────

function normalizeRequirements(raw) {
  const features = (raw.features || []).map((f, i) => ({
    id: f.id || `F-${String(i + 1).padStart(3, '0')}`,
    name: f.name || `Feature ${i + 1}`,
    description: f.description || '',
    userStories: Array.isArray(f.userStories) ? f.userStories : [],
    acceptance: Array.isArray(f.acceptance) ? f.acceptance : [],
    endpoints: Array.isArray(f.endpoints) ? f.endpoints : [],
    uiFlows: Array.isArray(f.uiFlows) ? f.uiFlows : [],
    dataConstraints: Array.isArray(f.dataConstraints) ? f.dataConstraints : [],
    risks: Array.isArray(f.risks) ? f.risks : [],
    priority: ['critical', 'high', 'medium', 'low'].includes(f.priority) ? f.priority : 'medium',
  }));

  return {
    features,
    testScope: {
      includeUI: raw.testScope?.includeUI !== false,
      includeAPI: raw.testScope?.includeAPI !== false,
      includeUnit: raw.testScope?.includeUnit === true,
      browsers: raw.testScope?.browsers || ['chromium'],
      environments: raw.testScope?.environments || ['target'],
    },
    constraints: {
      maxDuration: raw.constraints?.maxDuration || 300,
      allowDestructive: raw.constraints?.allowDestructive === true,
      requiresAuth: raw.constraints?.requiresAuth !== false,
      authType: raw.constraints?.authType || 'session',
    },
    parsedAt: new Date().toISOString(),
  };
}

export default { parseRequirements, parseOpenAPISpec, discoverAppFromURL };
