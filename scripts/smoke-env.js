#!/usr/bin/env node
/**
 * smoke-env.js - Environment Smoke Tests
 *
 * Phase 4: Comprehensive environment validation with HTTP probing.
 *
 * This script:
 * 1. Runs env:doctor first; if it fails, exits with actionable message
 * 2. Validates APP_ENV/NODE_ENV consistency
 * 3. Checks DB name suffix (_dev vs _prod) honoring DB_NAME_ENFORCEMENT
 * 4. Validates CORS localhost check for production
 * 5. Verifies SAFE_SEND behavior per environment
 * 6. Probes /health and ${API_BASE_PATH}/health via supertest
 *
 * Usage:
 *   APP_ENV=development node scripts/smoke-env.js
 *   APP_ENV=production node scripts/smoke-env.js
 *
 * npm scripts:
 *   npm run smoke:env:dev
 *   npm run smoke:env:prod
 */

import 'dotenv/config';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ─────────────────────────────────────────────────────────────────────────────
// Test Results
// ─────────────────────────────────────────────────────────────────────────────

const tests = [];
let hasFailures = false;

function addTest(name, passed, message = '', details = null) {
  tests.push({ name, passed, message, details });
  if (!passed) hasFailures = true;
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 1: Run env:doctor first
// ─────────────────────────────────────────────────────────────────────────────

async function runEnvDoctor() {
  return new Promise((resolve) => {
    console.log('🩺 Running env:doctor first...\n');

    const doctor = spawn('node', [join(__dirname, 'env-doctor.js')], {
      stdio: 'inherit',
      env: process.env,
    });

    doctor.on('close', (code) => {
      if (code !== 0) {
        console.error('\n❌ env:doctor failed. Fix the issues above before running smoke tests.\n');
        process.exit(1);
      }
      console.log('\n✅ env:doctor passed. Continuing with smoke tests...\n');
      resolve();
    });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 2: Import config and run checks
// ─────────────────────────────────────────────────────────────────────────────

async function runSmokeTests() {
  // Import config (will fail fast if misconfigured)
  let config, getDbNameFromUri;
  try {
    const runtimeEnv = await import('../src/config/runtimeEnv.js');
    config = runtimeEnv.default;
    getDbNameFromUri = runtimeEnv.getDbNameFromUri;
  } catch (err) {
    console.error('❌ Failed to load runtimeEnv:', err.message);
    process.exit(1);
  }

  const appEnv = config.appEnv;
  const isDev = appEnv === 'development';
  const isProd = appEnv === 'production';

  console.log('╔══════════════════════════════════════════════════════════════════╗');
  console.log('║                   ENVIRONMENT SMOKE TESTS                         ║');
  console.log(`║  APP_ENV: ${appEnv.padEnd(55)}║`);
  console.log('╚══════════════════════════════════════════════════════════════════╝\n');

  // ─── Test 1: APP_ENV/NODE_ENV Consistency ───
  const nodeEnv = config.nodeEnv;
  if (isDev && nodeEnv === 'production') {
    addTest('APP_ENV/NODE_ENV Consistency', false, 'Mismatch detected', {
      appEnv,
      nodeEnv,
      expected: 'NODE_ENV should not be production when APP_ENV=development',
    });
  } else if (isProd && nodeEnv !== 'production') {
    addTest('APP_ENV/NODE_ENV Consistency', false, 'Mismatch detected', {
      appEnv,
      nodeEnv,
      expected: 'NODE_ENV should be production when APP_ENV=production',
    });
  } else {
    addTest('APP_ENV/NODE_ENV Consistency', true, `${appEnv}/${nodeEnv}`);
  }

  // ─── Test 2: DB Name Suffix ───
  const dbName = getDbNameFromUri(config.mongodbUri);
  const dbNameEnforcement = config.dbNaming?.enforcement !== false;
  const suffixDev = config.dbNaming?.suffixDev || '_dev';
  const suffixProd = config.dbNaming?.suffixProd || '_prod';
  const expectedSuffix = isDev ? suffixDev : suffixProd;

  if (!dbNameEnforcement) {
    addTest('DB Name Suffix', true, `Enforcement disabled (${dbName})`);
  } else if (dbName === '(unknown)' || dbName === '(default)') {
    addTest('DB Name Suffix', true, `Cannot verify (${dbName})`);
  } else if (dbName.endsWith(expectedSuffix)) {
    addTest('DB Name Suffix', true, `${dbName} ends with ${expectedSuffix}`);
  } else {
    addTest('DB Name Suffix', false, `${dbName} should end with ${expectedSuffix}`);
  }

  // ─── Test 3: CORS Localhost Check (prod only) ───
  const corsEnforcement = process.env.CORS_ENFORCEMENT !== 'false';
  const allowedOrigins = config.cors?.allowedOrigins || [];

  if (isDev) {
    addTest('CORS Localhost', true, 'Skipped (development allows localhost)');
  } else if (!corsEnforcement) {
    addTest('CORS Localhost', true, 'Enforcement disabled');
  } else {
    const localhostOrigins = allowedOrigins.filter(
      (o) => o.includes('localhost') || o.includes('127.0.0.1')
    );
    if (localhostOrigins.length > 0) {
      addTest('CORS Localhost', false, 'Production has localhost origins', localhostOrigins);
    } else {
      addTest('CORS Localhost', true, `${allowedOrigins.length} origins, no localhost`);
    }
  }

  // ─── Test 4: SAFE_SEND Behavior ───
  const safeSendEnabled = config.safeSend?.enabled;
  const allowlistCount = config.safeSend?.allowlist?.length || 0;

  if (isDev) {
    // In dev, SAFE_SEND should be ON by default
    if (safeSendEnabled) {
      addTest('SAFE_SEND', true, `ON (${allowlistCount} in allowlist) - correct for dev`);
    } else {
      addTest('SAFE_SEND', true, `OFF (explicitly disabled) - warning: dev without guard`);
    }
  } else {
    // In prod, SAFE_SEND should be OFF by default
    if (!safeSendEnabled) {
      addTest('SAFE_SEND', true, 'OFF - correct for production');
    } else {
      addTest('SAFE_SEND', true, `ON (${allowlistCount} allowed) - unusual for prod`);
    }
  }

  // ─── Test 5: API_BASE_PATH Health Probing (via Supertest) ───
  const basePath = config.apiBasePath || '';

  try {
    // Dynamic import of supertest and app (no TCP bind required)
    const { default: request } = await import('supertest');
    const { default: app } = await import('../src/app.js');

    if (!app) {
      throw new Error('Express app not exported from app.js');
    }

    // Probe /health at root (always available)
    const rootHealthRes = await request(app).get('/health');
    if (rootHealthRes.status === 200 && rootHealthRes.body?.status === 'healthy') {
      addTest('/health at root', true, 'Returns healthy');
    } else {
      addTest('/health at root', false, `Status ${rootHealthRes.status}: ${JSON.stringify(rootHealthRes.body)}`);
    }

    // Probe ${API_BASE_PATH}/health if base path is set
    if (basePath) {
      const baseHealthRes = await request(app).get(`${basePath}/health`);
      if (baseHealthRes.status === 200 && baseHealthRes.body?.status === 'healthy') {
        addTest(`${basePath}/health`, true, 'Returns healthy');
      } else {
        addTest(`${basePath}/health`, false, `Status ${baseHealthRes.status}`);
      }
    } else {
      addTest('API_BASE_PATH', true, 'Not set (routes at root)');
    }

    // Probe webhook endpoint exists (GET for verification probe)
    const webhookPath = basePath ? `${basePath}/whatsapp/webhook` : '/whatsapp/webhook';
    const webhookRes = await request(app).get(webhookPath).query({
      'hub.mode': 'subscribe',
      'hub.verify_token': 'test_token',
      'hub.challenge': 'probe_challenge_123',
    });
    // 200 with challenge or 403 for wrong token both indicate endpoint exists
    if (webhookRes.status === 200 || webhookRes.status === 403) {
      addTest('Webhook endpoint', true, `${webhookPath} responds (${webhookRes.status})`);
    } else {
      addTest('Webhook endpoint', false, `${webhookPath} returned ${webhookRes.status}`);
    }
  } catch (err) {
    addTest('HTTP Probing', false, `Error: ${err.message}`);
  }

  // ─── Test 6: Google Translate Key (if provider=google) ───
  const translateProvider = config.i18n?.translateProvider;
  const googleApiKey = config.i18n?.googleApiKey;

  if (translateProvider === 'google') {
    if (googleApiKey) {
      addTest('Google API Key', true, 'Configured');
    } else if (isDev) {
      addTest('Google API Key', true, 'Not set (fallback to dictionary in dev)');
    } else {
      addTest('Google API Key', false, 'Required for TRANSLATE_PROVIDER=google in production');
    }
  } else {
    addTest('Google API Key', true, `Not required (provider=${translateProvider || 'none'})`);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Print Results Table
  // ─────────────────────────────────────────────────────────────────────────────

  console.log('──────────────────────────────────────────────────────────────────');
  console.log('RESULTS:');
  console.log('──────────────────────────────────────────────────────────────────');

  for (const test of tests) {
    const icon = test.passed ? '✅' : '❌';
    console.log(`${icon} ${test.name.padEnd(30)} ${test.message}`);
    if (test.details) {
      console.log(`   └─ ${JSON.stringify(test.details)}`);
    }
  }

  console.log('──────────────────────────────────────────────────────────────────');

  const passCount = tests.filter((t) => t.passed).length;
  const failCount = tests.filter((t) => !t.passed).length;

  if (hasFailures) {
    console.log(`\n❌ FAIL: ${passCount} passed, ${failCount} failed\n`);
    process.exit(1);
  } else {
    console.log(`\n✅ PASS: All ${passCount} tests passed\n`);
    process.exit(0);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────────────────────

async function main() {
  // Check APP_ENV is set
  if (!process.env.APP_ENV) {
    console.error('❌ APP_ENV is not set.');
    console.error('   Usage: APP_ENV=development node scripts/smoke-env.js');
    process.exit(1);
  }

  // Run env:doctor first
  await runEnvDoctor();

  // Run smoke tests
  await runSmokeTests();
}

main().catch((err) => {
  console.error('❌ Smoke test error:', err.message);
  process.exit(1);
});

