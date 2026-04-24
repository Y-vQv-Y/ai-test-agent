// src/executor/api-executor.js
// API test execution via axios with auth, validation, and response analysis

import axios from 'axios';
import { createLogger } from '../utils/logger.js';
import { config, isToolAllowed } from '../config/index.js';
import { validate, validateTargetURL } from '../validator/param-validator.js';

const log = createLogger('APIExecutor');

export class APIExecutor {
  constructor() {
    if (!isToolAllowed('axios')) {
      throw new Error('axios is not in the allowed tool whitelist');
    }
    this.authToken = null;
    this.sessionCookies = null;
    this.client = axios.create({
      baseURL: config.target.apiBase,
      timeout: config.agent.testTimeoutMs,
      validateStatus: () => true, // Don't throw on 4xx/5xx - we want to capture all responses
    });
  }

  /**
   * Authenticate and store credentials for subsequent requests.
   */
  async authenticate() {
    if (!config.target.username) return;

    log.info('Authenticating API client...');

    // Try common auth endpoints
    const authEndpoints = ['/auth/login', '/login', '/api/login', '/users/login', '/v1/auth/login'];
    
    for (const endpoint of authEndpoints) {
      try {
        const resp = await axios.post(`${config.target.apiBase}${endpoint}`, {
          username: config.target.username,
          email: config.target.username,
          password: config.target.password,
        }, { timeout: 5000, validateStatus: () => true });

        if (resp.status === 200 && (resp.data?.token || resp.data?.access_token)) {
          this.authToken = resp.data.token || resp.data.access_token;
          this.client.defaults.headers.common['Authorization'] = `Bearer ${this.authToken}`;
          log.info('API auth via token', { endpoint });
          return;
        }

        // Session cookie auth
        if (resp.status === 200 && resp.headers['set-cookie']) {
          this.sessionCookies = resp.headers['set-cookie'].join('; ');
          this.client.defaults.headers.common['Cookie'] = this.sessionCookies;
          log.info('API auth via cookie', { endpoint });
          return;
        }
      } catch {}
    }

    // Try Basic auth fallback
    this.client.defaults.auth = {
      username: config.target.username,
      password: config.target.password,
    };
    log.info('Using Basic auth');
  }

  /**
   * Execute a single API test step.
   */
  async executeRequest(reqConfig) {
    validate('apiRequest', reqConfig);
    validateTargetURL(reqConfig.url, config.target.apiBase);

    const startTime = Date.now();

    try {
      const response = await this.client.request({
        method: reqConfig.method,
        url: reqConfig.url,
        headers: reqConfig.headers || {},
        data: reqConfig.body,
        params: reqConfig.params,
        timeout: reqConfig.timeout || config.agent.testTimeoutMs,
      });

      return {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
        data: response.data,
        duration: Date.now() - startTime,
        success: true,
      };

    } catch (err) {
      return {
        status: err.response?.status || 0,
        error: err.message,
        duration: Date.now() - startTime,
        success: false,
      };
    }
  }

  /**
   * Execute a full API test case with assertion.
   */
  async executeTestCase(testCase) {
    const result = {
      testId: testCase.id,
      testName: testCase.name,
      type: 'api',
      startTime: Date.now(),
      steps: [],
      status: 'running',
      error: null,
      responses: [],
    };

    log.info(`Executing API test: ${testCase.name}`);

    try {
      for (let i = 0; i < testCase.steps.length; i++) {
        const step = testCase.steps[i];
        const stepResult = await this.executeAPIStep(step, testCase, i);
        result.steps.push(stepResult);
        result.responses.push(stepResult.response);

        if (stepResult.status === 'fail') {
          result.status = 'fail';
          result.error = stepResult.error;
          break;
        }
      }

      if (result.status === 'running') result.status = 'pass';

    } catch (err) {
      result.status = 'fail';
      result.error = err.message;

      if (testCase.isDestructive && config.safety.autoRollback && testCase.rollbackSteps?.length) {
        await this.rollback(testCase);
      }
    } finally {
      result.endTime = Date.now();
      result.duration = result.endTime - result.startTime;
    }

    return result;
  }

  async executeAPIStep(step, testCase, index) {
    const stepResult = {
      index,
      action: step.action,
      description: step.description,
      status: 'pass',
      error: null,
      response: null,
      startTime: Date.now(),
    };

    try {
      if (step.action === 'apiCall') {
        const url = this.buildURL(step.target, testCase.testData);
        const response = await this.executeRequest({
          method: step.value?.method || 'GET',
          url,
          body: step.value?.body,
          headers: step.value?.headers,
        });
        stepResult.response = response;

        // Assert expected status
        if (step.value?.expectedStatus) {
          const expected = Array.isArray(step.value.expectedStatus)
            ? step.value.expectedStatus
            : [step.value.expectedStatus];
          if (!expected.includes(response.status)) {
            throw new Error(`Expected status ${expected.join('|')}, got ${response.status}. Body: ${JSON.stringify(response.data).slice(0, 200)}`);
          }
        }

        // Assert response schema
        if (step.value?.expectedFields) {
          for (const field of step.value.expectedFields) {
            if (!hasField(response.data, field)) {
              throw new Error(`Response missing expected field: ${field}`);
            }
          }
        }

      } else if (step.action === 'assert') {
        this.performAssertion(step.target, step.value, stepResult.response);
      }

    } catch (err) {
      stepResult.status = 'fail';
      stepResult.error = err.message;
    }

    stepResult.duration = Date.now() - stepResult.startTime;
    return stepResult;
  }

  buildURL(path, testData = {}) {
    let url = path;
    // Replace template variables: /api/users/{id} -> /api/users/123
    for (const [key, value] of Object.entries(testData)) {
      url = url.replace(`{${key}}`, encodeURIComponent(value));
    }
    if (!url.startsWith('http')) {
      url = `${config.target.apiBase}${url}`;
    }
    return url;
  }

  performAssertion(assertion, expected, response) {
    if (!response) throw new Error('No response to assert against');
    if (assertion === 'status') {
      if (response.status !== Number(expected)) {
        throw new Error(`Status assertion failed: expected ${expected}, got ${response.status}`);
      }
    } else if (assertion === 'body.contains') {
      const body = JSON.stringify(response.data);
      if (!body.includes(expected)) {
        throw new Error(`Response body does not contain: ${expected}`);
      }
    } else if (assertion === 'response.time') {
      if (response.duration > Number(expected)) {
        throw new Error(`Response time ${response.duration}ms exceeded ${expected}ms`);
      }
    }
  }

  async rollback(testCase) {
    log.warn(`Rolling back API test: ${testCase.name}`);
    for (const step of testCase.rollbackSteps || []) {
      try { await this.executeAPIStep(step, testCase, -1); } catch (e) {
        log.error('Rollback step failed', { error: e.message });
      }
    }
  }
}

function hasField(obj, path) {
  const parts = path.split('.');
  let current = obj;
  for (const part of parts) {
    if (current === null || current === undefined || !Object.hasOwn(current, part)) return false;
    current = current[part];
  }
  return true;
}

export default APIExecutor;
