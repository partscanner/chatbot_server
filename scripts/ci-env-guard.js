#!/usr/bin/env node
/**
 * CI Environment Guard
 *
 * Safety guard for CI/CD pipelines to ensure:
 * 1. APP_ENV is set and valid
 * 2. No cross-environment secrets are present (dev secrets in prod, or vice versa)
 * 3. Required secrets for the active provider are present
 *
 * Exit codes:
 *   0 = All checks passed
 *   1 = Environment mismatch or missing required configuration
 *
 * Usage:
 *   APP_ENV=development node scripts/ci-env-guard.js
 *   APP_ENV=production node scripts/ci-env-guard.js
 */

import 'dotenv/config';

const LOG_PREFIX = '[CI-GUARD]';

// ─────────────────────────────────────────────────────────────────────────────
// Configuration
// ─────────────────────────────────────────────────────────────────────────────

const VALID_APP_ENVS = ['development', 'production'];
const VALID_PROVIDERS = ['meta', 'twilio'];

// Variables that must use per-env suffixes
const PER_ENV_VARS = {
  // Database
  MONGODB_URI: ['MONGODB_URI_DEV', 'MONGODB_URI_PROD'],
  // Auth
  JWT_SECRET: ['JWT_SECRET_DEV', 'JWT_SECRET_PROD'],
  ADMIN_API_TOKEN: ['ADMIN_API_TOKEN_DEV', 'ADMIN_API_TOKEN_PROD'],
  STUDIO_WEBHOOK_SECRET: ['STUDIO_WEBHOOK_SECRET_DEV', 'STUDIO_WEBHOOK_SECRET_PROD'],
  // Meta WhatsApp
  WHATSAPP_PHONE_NUMBER_ID: ['WHATSAPP_PHONE_NUMBER_ID_DEV', 'WHATSAPP_PHONE_NUMBER_ID_PROD'],
  WHATSAPP_ACCESS_TOKEN: ['WHATSAPP_ACCESS_TOKEN_DEV', 'WHATSAPP_ACCESS_TOKEN_PROD'],
  META_VERIFY_TOKEN: ['META_VERIFY_TOKEN_DEV', 'META_VERIFY_TOKEN_PROD'],
  // Twilio
  TWILIO_ACCOUNT_SID: ['TWILIO_ACCOUNT_SID_DEV', 'TWILIO_ACCOUNT_SID_PROD'],
  TWILIO_AUTH_TOKEN: ['TWILIO_AUTH_TOKEN_DEV', 'TWILIO_AUTH_TOKEN_PROD'],
  TWILIO_WHATSAPP_NUMBER: ['TWILIO_WHATSAPP_NUMBER_DEV', 'TWILIO_WHATSAPP_NUMBER_PROD'],
  // CORS
  ALLOWED_ORIGINS: ['ALLOWED_ORIGINS_DEV', 'ALLOWED_ORIGINS_PROD'],
  // Reporting
  REPORT_EMAIL_TO: ['REPORT_EMAIL_TO_DEV', 'REPORT_EMAIL_TO_PROD'],
  GOOGLE_API_KEY: ['GOOGLE_API_KEY_DEV', 'GOOGLE_API_KEY_PROD'],
};

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function getDbNameFromUri(uri) {
  if (!uri) return '(unknown)';
  try {
    const url = new URL(uri);
    const pathname = url.pathname;
    const dbName = pathname.replace(/^\//, '').split('?')[0];
    return dbName || '(default)';
  } catch {
    const match = uri.match(/\/([^/?]+)(\?|$)/);
    return match ? match[1] : '(unknown)';
  }
}

function printBanner(title) {
  console.log('\n╔══════════════════════════════════════════════════════════════════╗');
  console.log(`║  ${title.padEnd(64)}║`);
  console.log('╚══════════════════════════════════════════════════════════════════╝\n');
}

function printError(message) {
  console.error(`${LOG_PREFIX} ❌ ${message}`);
}

function printSuccess(message) {
  console.log(`${LOG_PREFIX} ✅ ${message}`);
}

function printWarning(message) {
  console.warn(`${LOG_PREFIX} ⚠️  ${message}`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Validation Functions
// ─────────────────────────────────────────────────────────────────────────────

function validateAppEnv() {
  const appEnv = process.env.APP_ENV;

  if (!appEnv) {
    printError('APP_ENV environment variable is not set');
    console.error('');
    console.error('  Set APP_ENV to one of: development, production');
    console.error('');
    return null;
  }

  if (!VALID_APP_ENVS.includes(appEnv)) {
    printError(`APP_ENV="${appEnv}" is invalid`);
    console.error('');
    console.error('  Valid values: development, production');
    console.error('');
    return null;
  }

  printSuccess(`APP_ENV=${appEnv}`);
  return appEnv;
}

function validateNoMixedSecrets(appEnv) {
  const errors = [];
  const isDev = appEnv === 'development';
  const wrongSuffix = isDev ? '_PROD' : '_DEV';
  const correctSuffix = isDev ? '_DEV' : '_PROD';

  // Check for wrong-environment secrets
  for (const [baseName, [devVar, prodVar]] of Object.entries(PER_ENV_VARS)) {
    const wrongVar = isDev ? prodVar : devVar;
    const correctVar = isDev ? devVar : prodVar;

    if (process.env[wrongVar]) {
      errors.push({
        wrongVar,
        correctVar,
        message: `Found ${wrongVar} but APP_ENV=${appEnv}. Should use ${correctVar} instead.`,
      });
    }
  }

  if (errors.length > 0) {
    printError(`Found ${errors.length} cross-environment secret(s):`);
    console.error('');
    for (const err of errors) {
      console.error(`  ✗ ${err.wrongVar} is set but APP_ENV=${appEnv}`);
      console.error(`    → Use ${err.correctVar} for ${appEnv} environment`);
    }
    console.error('');
    console.error('  This could cause dev to write to prod database or vice versa!');
    console.error('');
    return false;
  }

  printSuccess(`No cross-environment secrets detected for APP_ENV=${appEnv}`);
  return true;
}

function validateProviderSecrets(appEnv) {
  const provider = process.env.MESSAGING_PROVIDER || 'meta';
  const suffix = appEnv === 'development' ? '_DEV' : '_PROD';

  if (!VALID_PROVIDERS.includes(provider)) {
    printError(`MESSAGING_PROVIDER="${provider}" is invalid`);
    console.error('');
    console.error('  Valid values: meta, twilio');
    console.error('');
    return false;
  }

  printSuccess(`MESSAGING_PROVIDER=${provider}`);

  const missing = [];

  if (provider === 'meta') {
    const required = [
      `WHATSAPP_PHONE_NUMBER_ID${suffix}`,
      `WHATSAPP_ACCESS_TOKEN${suffix}`,
    ];
    for (const varName of required) {
      if (!process.env[varName]) {
        missing.push(varName);
      }
    }
  } else if (provider === 'twilio') {
    const required = [
      `TWILIO_ACCOUNT_SID${suffix}`,
      `TWILIO_AUTH_TOKEN${suffix}`,
      `TWILIO_WHATSAPP_NUMBER${suffix}`,
    ];
    for (const varName of required) {
      if (!process.env[varName]) {
        missing.push(varName);
      }
    }
  }

  if (missing.length > 0) {
    printError(`Missing required secrets for ${provider} provider (APP_ENV=${appEnv}):`);
    console.error('');
    for (const varName of missing) {
      console.error(`  ✗ ${varName}`);
    }
    console.error('');
    return false;
  }

  printSuccess(`All required ${provider} secrets present for APP_ENV=${appEnv}`);
  return true;
}

function validateCoreSecrets(appEnv) {
  const suffix = appEnv === 'development' ? '_DEV' : '_PROD';
  const missing = [];

  // Database is always required
  const mongoVar = `MONGODB_URI${suffix}`;
  if (!process.env[mongoVar]) {
    missing.push(mongoVar);
  }

  // JWT is always required
  const jwtVar = `JWT_SECRET${suffix}`;
  if (!process.env[jwtVar]) {
    missing.push(jwtVar);
  }

  if (missing.length > 0) {
    printError(`Missing required core secrets for APP_ENV=${appEnv}:`);
    console.error('');
    for (const varName of missing) {
      console.error(`  ✗ ${varName}`);
    }
    console.error('');
    return false;
  }

  printSuccess(`All required core secrets present for APP_ENV=${appEnv}`);
  return true;
}

function printRedactedSummary(appEnv) {
  const suffix = appEnv === 'development' ? '_DEV' : '_PROD';
  const provider = process.env.MESSAGING_PROVIDER || 'meta';
  const mongoUri = process.env[`MONGODB_URI${suffix}`] || '';
  const dbName = getDbNameFromUri(mongoUri);

  const corsVar = `ALLOWED_ORIGINS${suffix}`;
  const corsRaw = process.env[corsVar] || '';
  const corsCount = corsRaw ? corsRaw.split(',').filter(Boolean).length : 0;

  console.log('');
  console.log('╔══════════════════════════════════════════════════════════════════╗');
  console.log('║                    Environment Summary (Redacted)                 ║');
  console.log('╟──────────────────────────────────────────────────────────────────╢');
  console.log(`║  APP_ENV:            ${appEnv.padEnd(44)}║`);
  console.log(`║  NODE_ENV:           ${(process.env.NODE_ENV || 'not set').padEnd(44)}║`);
  console.log(`║  Database:           ${dbName.padEnd(44)}║`);
  console.log(`║  Messaging Provider: ${provider.padEnd(44)}║`);
  console.log(`║  CORS Origins:       ${String(corsCount).padEnd(44)}║`);
  console.log('╚══════════════════════════════════════════════════════════════════╝');
  console.log('');
}

// ─────────────────────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────────────────────

function main() {
  printBanner('CI Environment Guard');

  let hasErrors = false;

  // 1. Validate APP_ENV
  const appEnv = validateAppEnv();
  if (!appEnv) {
    process.exit(1);
  }

  // 2. Check for cross-environment secrets
  if (!validateNoMixedSecrets(appEnv)) {
    hasErrors = true;
  }

  // 3. Validate core secrets (DB, JWT)
  if (!validateCoreSecrets(appEnv)) {
    hasErrors = true;
  }

  // 4. Validate provider-specific secrets
  if (!validateProviderSecrets(appEnv)) {
    hasErrors = true;
  }

  // Print summary
  printRedactedSummary(appEnv);

  if (hasErrors) {
    console.error('╔══════════════════════════════════════════════════════════════════╗');
    console.error('║  ❌ CI Environment Guard FAILED                                   ║');
    console.error('║                                                                  ║');
    console.error('║  Fix the issues above before proceeding.                         ║');
    console.error('╚══════════════════════════════════════════════════════════════════╝');
    process.exit(1);
  }

  console.log('╔══════════════════════════════════════════════════════════════════╗');
  console.log('║  ✅ CI Environment Guard PASSED                                   ║');
  console.log('╚══════════════════════════════════════════════════════════════════╝');
  process.exit(0);
}

main();

