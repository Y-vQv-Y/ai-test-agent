// src/executor/playwright-executor.js
// UI test execution via Playwright with smart wait, locator fallback, and safe mode

import { chromium, firefox, webkit } from 'playwright';
import { createLogger } from '../utils/logger.js';
import { config, isToolAllowed } from '../config/index.js';
import { validate } from '../validator/param-validator.js';
import { takeSnapshot } from './snapshot-manager.js';
import { mkdirSync } from 'fs';
import { resolve } from 'path';

const log = createLogger('PlaywrightExecutor');

// ─── Locator fallback strategy ─────────────────────────────────────────────────
// Try selectors in order until one resolves
const LOCATOR_STRATEGIES = [
  (ctx) => ctx.target.startsWith('data-testid=') ? ctx.target : null,
  (ctx) => ctx.target.startsWith('[') ? ctx.target : null,
  (ctx) => ({ role: inferRole(ctx.target), name: ctx.label }),
  (ctx) => `[name="${ctx.target}"]`,
  (ctx) => `[placeholder="${ctx.target}"]`,
  (ctx) => `[aria-label="${ctx.target}"]`,
  (ctx) => ctx.target,  // raw selector as last resort
];

function inferRole(target) {
  const t = target.toLowerCase();
  if (t.includes('button') || t.includes('submit') || t.includes('btn')) return 'button';
  if (t.includes('link') || t.includes('href')) return 'link';
  if (t.includes('input') || t.includes('field') || t.includes('text')) return 'textbox';
  if (t.includes('check')) return 'checkbox';
  if (t.includes('select') || t.includes('dropdown')) return 'combobox';
  return 'button';
}

export class PlaywrightExecutor {
  constructor() {
    if (!isToolAllowed('playwright')) {
      throw new Error('Playwright is not in the allowed tool whitelist');
    }
    this.browser = null;
    this.context = null;
    this.page = null;
    this.screenshotDir = resolve(config.paths.reports, 'screenshots');
    mkdirSync(this.screenshotDir, { recursive: true });
  }

  async init(browserType = 'chromium') {
    log.info('Launching browser', { browserType });
    const browsers = { chromium, firefox, webkit };
    this.browser = await (browsers[browserType] || chromium).launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    this.context = await this.browser.newContext({
      viewport: { width: 1280, height: 720 },
      ignoreHTTPSErrors: true,
      recordVideo: { dir: resolve(config.paths.reports, 'videos') },
    });
    this.page = await this.context.newPage();

    // Auto-wait settings
    this.page.setDefaultTimeout(config.agent.testTimeoutMs);
    this.page.setDefaultNavigationTimeout(config.agent.testTimeoutMs);

    // Network request logging
    this.page.on('requestfailed', req => {
      log.debug('Network request failed', { url: req.url(), failure: req.failure()?.errorText });
    });

    log.info('Browser ready');
  }

  /**
   * Execute a UI test case. Returns execution result.
   */
  async executeTestCase(testCase) {
    const result = {
      testId: testCase.id,
      testName: testCase.name,
      type: 'ui',
      startTime: Date.now(),
      steps: [],
      status: 'running',
      error: null,
      screenshot: null,
      networkLogs: [],
    };

    log.info(`Executing UI test: ${testCase.name}`);

    // Capture snapshot before (for rollback)
    const snapshotId = await takeSnapshot(this.page, testCase.id);

    try {
      // Run preconditions
      if (testCase.preconditions?.includes('authenticated') ||
          testCase.preconditions?.some(p => p.toLowerCase().includes('log'))) {
        await this.ensureAuthenticated();
      }

      // Execute each step
      for (let i = 0; i < testCase.steps.length; i++) {
        const step = testCase.steps[i];
        const stepResult = await this.executeStep(step, i);
        result.steps.push(stepResult);

        if (stepResult.status === 'fail') {
          result.status = 'fail';
          result.error = stepResult.error;
          break;
        }
      }

      if (result.status === 'running') {
        result.status = 'pass';
      }

    } catch (err) {
      result.status = 'fail';
      result.error = err.message;
      log.warn(`Test failed: ${testCase.name}`, { error: err.message });

      // Auto-rollback if destructive
      if (testCase.isDestructive && config.safety.autoRollback) {
        await this.rollback(testCase, snapshotId);
      }
    } finally {
      // Screenshot on failure
      if (result.status === 'fail') {
        const ssPath = resolve(this.screenshotDir, `${testCase.id}-fail-${Date.now()}.png`);
        try {
          await this.page.screenshot({ path: ssPath, fullPage: true });
          result.screenshot = ssPath;
        } catch {}
      }
      result.endTime = Date.now();
      result.duration = result.endTime - result.startTime;
    }

    return result;
  }

  async executeStep(step, index) {
    const stepResult = {
      index,
      action: step.action,
      target: step.target,
      description: step.description,
      status: 'pass',
      error: null,
      startTime: Date.now(),
    };

    try {
      validate('playwrightAction', {
        action: step.action,
        selector: step.target,
        value: step.value,
        url: step.action === 'navigate' ? (step.value || step.target) : undefined,
        timeout: config.agent.testTimeoutMs,
      });

      await this.dispatchAction(step);
      stepResult.status = 'pass';

    } catch (err) {
      stepResult.status = 'fail';
      stepResult.error = err.message;
    }

    stepResult.duration = Date.now() - stepResult.startTime;
    return stepResult;
  }

  async dispatchAction(step) {
    const { action, target, value } = step;
    const timeout = config.agent.testTimeoutMs;

    switch (action) {
      case 'navigate': {
        const url = value || target;
        await this.page.goto(url, { waitUntil: 'networkidle', timeout });
        break;
      }

      case 'click': {
        const locator = await this.resolveLocator(target);
        await locator.waitFor({ state: 'visible', timeout });
        await locator.click({ timeout });
        break;
      }

      case 'fill': {
        const locator = await this.resolveLocator(target);
        await locator.waitFor({ state: 'visible', timeout });
        await locator.clear();
        await locator.fill(value || '', { timeout });
        break;
      }

      case 'select': {
        const locator = await this.resolveLocator(target);
        await locator.selectOption(value, { timeout });
        break;
      }

      case 'check': {
        const locator = await this.resolveLocator(target);
        await locator.check({ timeout });
        break;
      }

      case 'uncheck': {
        const locator = await this.resolveLocator(target);
        await locator.uncheck({ timeout });
        break;
      }

      case 'hover': {
        const locator = await this.resolveLocator(target);
        await locator.hover({ timeout });
        break;
      }

      case 'waitForSelector': {
        await this.page.waitForSelector(target, { state: 'visible', timeout });
        break;
      }

      case 'waitForURL': {
        await this.page.waitForURL(target, { timeout });
        break;
      }

      case 'getText': {
        const locator = await this.resolveLocator(target);
        const text = await locator.textContent({ timeout });
        return text;
      }

      case 'getAttribute': {
        const locator = await this.resolveLocator(target);
        return await locator.getAttribute(value, { timeout });
      }

      case 'screenshot': {
        const path = resolve(this.screenshotDir, `${target || 'step'}-${Date.now()}.png`);
        await this.page.screenshot({ path, fullPage: true });
        return path;
      }

      case 'assert': {
        await this.performAssertion(target, value);
        break;
      }

      case 'evaluate': {
        return await this.page.evaluate(value);
      }

      case 'reload':
        await this.page.reload({ waitUntil: 'networkidle', timeout });
        break;

      case 'goBack':
        await this.page.goBack({ waitUntil: 'networkidle', timeout });
        break;

      case 'goForward':
        await this.page.goForward({ waitUntil: 'networkidle', timeout });
        break;

      default:
        throw new Error(`Unknown action: ${action}`);
    }
  }

  /**
   * Locator fallback: try multiple selector strategies until one works.
   */
  async resolveLocator(target) {
    const strategies = [
      // 1. data-testid (preferred)
      () => this.page.locator(`[data-testid="${target}"]`),
      () => this.page.locator(`[data-cy="${target}"]`),
      // 2. Aria role + name
      () => this.page.getByRole('button', { name: target, exact: false }),
      () => this.page.getByRole('link', { name: target, exact: false }),
      () => this.page.getByRole('textbox', { name: target, exact: false }),
      // 3. Label text
      () => this.page.getByLabel(target, { exact: false }),
      // 4. Placeholder
      () => this.page.getByPlaceholder(target, { exact: false }),
      // 5. Text content
      () => this.page.getByText(target, { exact: false }),
      // 6. Raw selector
      () => this.page.locator(target),
    ];

    for (const strategy of strategies) {
      try {
        const locator = strategy();
        const count = await locator.count();
        if (count > 0) return locator.first();
      } catch {}
    }

    // Last resort: return raw locator and let Playwright throw
    return this.page.locator(target);
  }

  async performAssertion(target, expected) {
    // Smart assertion based on expected value patterns
    if (expected?.startsWith('contains:')) {
      const text = expected.replace('contains:', '');
      const locator = await this.resolveLocator(target);
      const actual = await locator.textContent();
      if (!actual?.includes(text)) {
        throw new Error(`Assertion failed: "${actual}" does not contain "${text}"`);
      }
    } else if (expected?.startsWith('url:')) {
      const urlPattern = expected.replace('url:', '');
      const currentURL = this.page.url();
      if (!currentURL.includes(urlPattern)) {
        throw new Error(`URL assertion failed: "${currentURL}" does not match "${urlPattern}"`);
      }
    } else if (expected?.startsWith('visible:')) {
      const sel = expected.replace('visible:', '');
      const locator = await this.resolveLocator(sel);
      const visible = await locator.isVisible();
      if (!visible) throw new Error(`Element not visible: ${sel}`);
    } else if (expected === 'no-error') {
      const errors = await this.page.locator('.error, .alert-danger, [role="alert"]').count();
      if (errors > 0) throw new Error('Error element found on page');
    } else {
      // Default: check page contains expected text
      const content = await this.page.textContent('body');
      if (!content?.includes(expected)) {
        throw new Error(`Page does not contain expected text: "${expected}"`);
      }
    }
  }

  async ensureAuthenticated() {
    const currentURL = this.page.url();
    if (currentURL.includes('login') || currentURL === 'about:blank') {
      log.info('Authenticating...');
      await this.page.goto(`${config.target.url}/login`, { waitUntil: 'networkidle' });

      // Try common login form patterns
      const usernameSelectors = ['[name="username"]', '[name="email"]', '#username', '#email', '[type="email"]'];
      const passwordSelectors = ['[name="password"]', '#password', '[type="password"]'];
      const submitSelectors  = ['[type="submit"]', 'button[type="submit"]', 'button:has-text("Login")', 'button:has-text("Sign in")'];

      for (const sel of usernameSelectors) {
        try {
          await this.page.locator(sel).first().fill(config.target.username, { timeout: 3000 });
          break;
        } catch {}
      }
      for (const sel of passwordSelectors) {
        try {
          await this.page.locator(sel).first().fill(config.target.password, { timeout: 3000 });
          break;
        } catch {}
      }
      for (const sel of submitSelectors) {
        try {
          await this.page.locator(sel).first().click({ timeout: 3000 });
          await this.page.waitForURL(url => !url.includes('login'), { timeout: 10000 }).catch(() => {});
          break;
        } catch {}
      }
      log.info('Authentication completed');
    }
  }

  async rollback(testCase, snapshotId) {
    log.warn(`Rolling back test: ${testCase.name}`, { snapshotId });
    if (testCase.rollbackSteps?.length > 0) {
      for (const step of testCase.rollbackSteps) {
        try { await this.dispatchAction(step); } catch {}
      }
    }
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }
}

export default PlaywrightExecutor;
