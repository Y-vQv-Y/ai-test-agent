// src/validator/param-validator.js
// Strict parameter validation layer - all tool inputs pass through here

import Ajv from 'ajv';
import { createLogger } from '../utils/logger.js';

const log = createLogger('Validator');
const ajv = new Ajv({ allErrors: true, strict: true });

// ─── Built-in schemas for common param types ───────────────────────────────────

const SCHEMAS = {
  url: {
    type: 'string',
    pattern: '^https?://.+',
    maxLength: 2048,
  },
  selector: {
    type: 'string',
    minLength: 1,
    maxLength: 500,
    // Block dangerous selectors
    not: { pattern: '(javascript:|data:|<script)' },
  },
  testCase: {
    type: 'object',
    required: ['id', 'name', 'type', 'steps'],
    properties: {
      id:          { type: 'string', pattern: '^TC-[A-Z0-9-]+$' },
      name:        { type: 'string', minLength: 3, maxLength: 200 },
      type:        { type: 'string', enum: ['functional', 'boundary', 'exception', 'regression', 'api', 'ui'] },
      priority:    { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
      steps:       { type: 'array', minItems: 1, maxItems: 50 },
      expectedResult: { type: 'string', minLength: 1 },
      tags:        { type: 'array', items: { type: 'string' } },
    },
    additionalProperties: true,
  },
  apiRequest: {
    type: 'object',
    required: ['method', 'url'],
    properties: {
      method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] },
      url:    { type: 'string', pattern: '^https?://.+', maxLength: 2048 },
      headers: { type: 'object' },
      body:   {},
      timeout: { type: 'number', minimum: 100, maximum: 120000 },
    },
    additionalProperties: false,
  },
  playwrightAction: {
    type: 'object',
    required: ['action'],
    properties: {
      action: {
        type: 'string',
        enum: [
          'navigate', 'click', 'fill', 'select', 'check', 'uncheck',
          'hover', 'screenshot', 'waitForSelector', 'waitForURL',
          'getText', 'getAttribute', 'evaluate', 'reload', 'goBack', 'goForward',
        ],
      },
      selector: { type: 'string', maxLength: 500 },
      value:    { type: 'string', maxLength: 10000 },
      url:      { type: 'string', maxLength: 2048 },
      timeout:  { type: 'number', minimum: 100, maximum: 60000 },
    },
    additionalProperties: false,
  },
};

// Pre-compile validators
const validators = {};
for (const [name, schema] of Object.entries(SCHEMAS)) {
  validators[name] = ajv.compile(schema);
}

/**
 * Validate data against a named schema.
 * Throws ValidationError if invalid.
 */
export function validate(schemaName, data) {
  const validator = validators[schemaName];
  if (!validator) {
    throw new Error(`[Validator] Unknown schema: ${schemaName}`);
  }

  const valid = validator(data);
  if (!valid) {
    const errors = validator.errors.map(e => `${e.instancePath} ${e.message}`).join('; ');
    const err = new ValidationError(`Validation failed for ${schemaName}: ${errors}`, validator.errors);
    log.warn('Validation failed', { schemaName, errors });
    throw err;
  }

  log.debug('Validation passed', { schemaName });
  return data;
}

/**
 * Validate a test case object array from AI output.
 */
export function validateTestCases(cases) {
  if (!Array.isArray(cases)) throw new ValidationError('Test cases must be an array');
  return cases.map((tc, i) => {
    try {
      return validate('testCase', tc);
    } catch (e) {
      throw new ValidationError(`Test case #${i} invalid: ${e.message}`);
    }
  });
}

/**
 * Sanitize and validate a URL - prevent SSRF to non-target hosts.
 */
export function validateTargetURL(url, allowedBase) {
  validate('url', url);
  if (allowedBase && !url.startsWith(allowedBase)) {
    throw new ValidationError(`URL ${url} is not under allowed base ${allowedBase}`);
  }
  return url;
}

export class ValidationError extends Error {
  constructor(message, ajvErrors = []) {
    super(message);
    this.name = 'ValidationError';
    this.ajvErrors = ajvErrors;
  }
}

export default { validate, validateTestCases, validateTargetURL, ValidationError };
