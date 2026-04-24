// src/index.js
// CLI entry point for AI Test Agent

import { AgentOrchestrator } from './agent/orchestrator.js';
import { createLogger } from './utils/logger.js';
import { config } from './config/index.js';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';

const log = createLogger('Main');

// ─── Parse CLI args ────────────────────────────────────────────────────────────
function parseArgs() {
  const args = process.argv.slice(2);
  const opts = {
    requirementFile: null,
    specFile: null,
    requirementText: null,
    targetUrl: null,
    mode: 'full', // full | generate-only | execute-only | analyze-only
  };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--req':
      case '--requirement':
        opts.requirementFile = args[++i];
        break;
      case '--spec':
        opts.specFile = args[++i];
        break;
      case '--text':
        opts.requirementText = args[++i];
        break;
      case '--url':
        opts.targetUrl = args[++i];
        break;
      case '--mode':
        opts.mode = args[++i];
        break;
      case '--help':
        printHelp();
        process.exit(0);
    }
  }

  return opts;
}

function printHelp() {
  console.log(`
╔══════════════════════════════════════════════════════╗
║           AI Test Agent v1.0                         ║
║    Autonomous QA: Generate → Execute → Analyze       ║
╚══════════════════════════════════════════════════════╝

Usage: node src/index.js [options]

Options:
  --req <file>      Path to requirements file (PRD/User Story .md/.txt)
  --spec <file>     Path to OpenAPI spec (.yaml/.json)
  --text <string>   Inline requirement text
  --url <url>       Override target URL (default: TARGET_URL env var)
  --mode <mode>     full | generate-only | execute-only | analyze-only
  --help            Show this help

Environment Variables:
  TARGET_URL        Target application URL
  TARGET_USERNAME   Login username
  TARGET_PASSWORD   Login password
  TARGET_API_BASE_URL  API base URL

Examples:
  node src/index.js --req ./docs/prd.md
  node src/index.js --spec ./specs/openapi.yaml
  node src/index.js --text "Test user login and dashboard"
  node src/index.js --url http://staging.myapp.com --req ./prd.md
  node src/index.js --mode generate-only --spec ./api.yaml

Reports will be saved to: ${config.paths.reports}
`);
}

async function main() {
  const args = parseArgs();

  // Override target URL if provided
  if (args.targetUrl) {
    config.target.url = args.targetUrl;
    config.target.apiBase = args.targetUrl + '/api';
    log.info('Target URL overridden', { url: args.targetUrl });
  }

  // Load requirement text from file
  let requirementText = args.requirementText || null;
  if (args.requirementFile) {
    if (!existsSync(args.requirementFile)) {
      log.error(`Requirement file not found: ${args.requirementFile}`);
      process.exit(1);
    }
    requirementText = readFileSync(args.requirementFile, 'utf8');
    log.info('Loaded requirements from file', { file: args.requirementFile, len: requirementText.length });
  }

  // Print banner
  console.log('\n\x1b[36m' + `
 █████╗ ██╗    ████████╗███████╗███████╗████████╗
██╔══██╗██║       ██╔══╝██╔════╝██╔════╝╚══██╔══╝
███████║██║       ██║   █████╗  ███████╗   ██║
██╔══██║██║       ██║   ██╔══╝  ╚════██║   ██║
██║  ██║██║       ██║   ███████╗███████║   ██║
╚═╝  ╚═╝╚═╝       ╚═╝   ╚══════╝╚══════╝   ╚═╝
        AGENT — Autonomous QA System v1.0
` + '\x1b[0m');

  console.log(`\x1b[90mTarget: ${config.target.url}\x1b[0m`);
  console.log(`\x1b[90mMode:   ${args.mode}\x1b[0m\n`);

  try {
    const orchestrator = new AgentOrchestrator({ mode: args.mode });

    const result = await orchestrator.run({
      requirementText,
      specFile: args.specFile,
    });

    // Print summary
    console.log('\n\x1b[32m✓ Agent run complete\x1b[0m');
    console.log('\n─── KPI Summary ──────────────────────────');
    console.log(`  Coverage:              ${result.kpis?.testCoverage || 0}%`);
    console.log(`  Pass Rate:             ${result.execution?.passRate || 0}%`);
    console.log(`  Defect Detection Rate: ${Math.round((result.kpis?.defectDetectionRate || 0) * 100)}%`);
    console.log(`  False Positive Rate:   ${Math.round((result.kpis?.falsePositiveRate || 0) * 100)}%`);
    console.log(`  Genuine Defects Found: ${result.analysis?.genuineDefects || 0}`);
    console.log('─────────────────────────────────────────');
    console.log('\n📋 Reports:');
    if (result.reports?.htmlPath) console.log(`  HTML:       ${result.reports.htmlPath}`);
    if (result.reports?.mdReportPath) console.log(`  Markdown:   ${result.reports.mdReportPath}`);
    if (result.reports?.testCasesJson) console.log(`  Test Cases: ${result.reports.testCasesJson}`);
    console.log('');

    // Exit with failure code if coverage below target
    if ((result.kpis?.testCoverage || 0) < config.agent.coverageTarget) {
      log.warn(`Coverage ${result.kpis?.testCoverage}% below target ${config.agent.coverageTarget}%`);
      process.exit(2);
    }

    process.exit(0);

  } catch (err) {
    log.error('Fatal error', { error: err.message, stack: err.stack });
    console.error('\n\x1b[31m✗ Agent failed:', err.message, '\x1b[0m\n');
    process.exit(1);
  }
}

main();
