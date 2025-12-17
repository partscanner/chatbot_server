#!/usr/bin/env node
/**
 * env:doctor - Comprehensive Environment Health Check
 *
 * Phase 3: Runtime Guards
 *
 * This script runs all integrity checks without starting the server,
 * providing actionable feedback for common misconfigurations.
 *
 * Checks performed:
 * 1. APP_ENV is set and valid
 * 2. APP_ENV/NODE_ENV consistency
 * 3. Required variables for active APP_ENV
 * 4. Database name suffix convention
 * 5. CORS localhost check for production
 * 6. SAFE_SEND configuration
 * 7. Messaging provider configuration
 *
 * Usage:
 *   npm run env:doctor
 *   APP_ENV=development npm run env:doctor
 */

import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

// ─────────────────────────────────────────────────────────────────────────────
// Load .env file
// ─────────────────────────────────────────────────────────────────────────────
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: join(__dirname, '../.env') });

// ─────────────────────────────────────────────────────────────────────────────
// Doctor Configuration
// ─────────────────────────────────────────────────────────────────────────────

const VALID_APP_ENVS = ['development', 'production'];
const VALID_MESSAGING_PROVIDERS = ['meta', 'twilio'];
const VALID_LOG_LEVELS = ['debug', 'info', 'warn', 'error'];

// ─────────────────────────────────────────────────────────────────────────────
// Check Results
// ─────────────────────────────────────────────────────────────────────────────

const checks = [];
let hasErrors = false;
let hasWarnings = false;

function addCheck(name, status, message, details = null) {
  const check = { name, status, message };
  if (details) check.details = details;
  checks.push(check);

  if (status === 'error') hasErrors = true;
  if (status === 'warning') hasWarnings = true;
}

function getEnvVar(devVar, prodVar, appEnv) {
  return appEnv === 'development' ? process.env[devVar] : process.env[prodVar];
}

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

// ─────────────────────────────────────────────────────────────────────────────
// Check 1: APP_ENV
// ─────────────────────────────────────────────────────────────────────────────

const appEnv = process.env.APP_ENV;

if (!appEnv) {
  addCheck(
    'APP_ENV',
    'error',
    'APP_ENV is not set',
    'Set APP_ENV to "development" or "production"'
  );
} else if (!VALID_APP_ENVS.includes(appEnv)) {
  addCheck(
    'APP_ENV',
    'error',
    `APP_ENV="${appEnv}" is invalid`,
    'Valid values: development, production'
  );
} else {
  addCheck('APP_ENV', 'pass', `APP_ENV=${appEnv}`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Check 2: APP_ENV / NODE_ENV Consistency
// ─────────────────────────────────────────────────────────────────────────────

const nodeEnv = process.env.NODE_ENV || 'development';
const isDev = appEnv === 'development';
const isProd = appEnv === 'production';

if (appEnv) {
  if (isProd && nodeEnv !== 'production') {
    addCheck(
      'NODE_ENV',
      'error',
      `Mismatch: APP_ENV=production but NODE_ENV=${nodeEnv}`,
      'In production, both must be "production"'
    );
  } else if (isDev && nodeEnv === 'production') {
    addCheck(
      'NODE_ENV',
      'error',
      `Mismatch: APP_ENV=development but NODE_ENV=production`,
      'In development, NODE_ENV should not be "production"'
    );
  } else {
    addCheck('NODE_ENV', 'pass', `NODE_ENV=${nodeEnv}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Check 3: Required Variables
// ─────────────────────────────────────────────────────────────────────────────

if (appEnv && VALID_APP_ENVS.includes(appEnv)) {
  const requiredVars = [
    {
      dev: 'MONGODB_URI_DEV',
      prod: 'MONGODB_URI_PROD',
      name: 'MongoDB URI',
    },
    {
      dev: 'JWT_SECRET_DEV',
      prod: 'JWT_SECRET_PROD',
      name: 'JWT Secret',
    },
  ];

  const missing = [];
  for (const v of requiredVars) {
    const value = getEnvVar(v.dev, v.prod, appEnv);
    if (!value) {
      missing.push(isDev ? v.dev : v.prod);
    }
  }

  if (missing.length > 0) {
    addCheck(
      'Required Variables',
      'error',
      `Missing ${missing.length} required variable(s)`,
      missing.join(', ')
    );
  } else {
    addCheck('Required Variables', 'pass', 'All core variables set');
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Check 4: Messaging Provider
// ─────────────────────────────────────────────────────────────────────────────

const messagingProvider = process.env.MESSAGING_PROVIDER || 'meta';

if (!VALID_MESSAGING_PROVIDERS.includes(messagingProvider)) {
  addCheck(
    'Messaging Provider',
    'error',
    `MESSAGING_PROVIDER="${messagingProvider}" is invalid`,
    'Valid values: meta, twilio'
  );
} else {
  addCheck('Messaging Provider', 'pass', `MESSAGING_PROVIDER=${messagingProvider}`);

  // Check provider-specific vars
  if (appEnv && VALID_APP_ENVS.includes(appEnv)) {
    if (messagingProvider === 'meta') {
      const phoneId = getEnvVar('WHATSAPP_PHONE_NUMBER_ID_DEV', 'WHATSAPP_PHONE_NUMBER_ID_PROD', appEnv);
      const accessToken = getEnvVar('WHATSAPP_ACCESS_TOKEN_DEV', 'WHATSAPP_ACCESS_TOKEN_PROD', appEnv);

      if (!phoneId || !accessToken) {
        const missing = [];
        if (!phoneId) missing.push(isDev ? 'WHATSAPP_PHONE_NUMBER_ID_DEV' : 'WHATSAPP_PHONE_NUMBER_ID_PROD');
        if (!accessToken) missing.push(isDev ? 'WHATSAPP_ACCESS_TOKEN_DEV' : 'WHATSAPP_ACCESS_TOKEN_PROD');
        addCheck(
          'Meta Config',
          'error',
          `Missing Meta WhatsApp variables`,
          missing.join(', ')
        );
      } else {
        addCheck('Meta Config', 'pass', 'Meta WhatsApp credentials configured');
      }
    } else if (messagingProvider === 'twilio') {
      const sid = getEnvVar('TWILIO_ACCOUNT_SID_DEV', 'TWILIO_ACCOUNT_SID_PROD', appEnv);
      const token = getEnvVar('TWILIO_AUTH_TOKEN_DEV', 'TWILIO_AUTH_TOKEN_PROD', appEnv);
      const number = getEnvVar('TWILIO_WHATSAPP_NUMBER_DEV', 'TWILIO_WHATSAPP_NUMBER_PROD', appEnv);

      if (!sid || !token || !number) {
        const missing = [];
        if (!sid) missing.push(isDev ? 'TWILIO_ACCOUNT_SID_DEV' : 'TWILIO_ACCOUNT_SID_PROD');
        if (!token) missing.push(isDev ? 'TWILIO_AUTH_TOKEN_DEV' : 'TWILIO_AUTH_TOKEN_PROD');
        if (!number) missing.push(isDev ? 'TWILIO_WHATSAPP_NUMBER_DEV' : 'TWILIO_WHATSAPP_NUMBER_PROD');
        addCheck(
          'Twilio Config',
          'error',
          `Missing Twilio variables`,
          missing.join(', ')
        );
      } else {
        addCheck('Twilio Config', 'pass', 'Twilio credentials configured');
      }
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Check 5: Database Name Suffix
// ─────────────────────────────────────────────────────────────────────────────

if (appEnv && VALID_APP_ENVS.includes(appEnv)) {
  const mongoUri = getEnvVar('MONGODB_URI_DEV', 'MONGODB_URI_PROD', appEnv);
  const dbNameEnforcement = process.env.DB_NAME_ENFORCEMENT !== 'false';
  const dbNameSuffixDev = process.env.DB_NAME_SUFFIX_DEV || '_dev';
  const dbNameSuffixProd = process.env.DB_NAME_SUFFIX_PROD || '_prod';

  if (mongoUri && dbNameEnforcement) {
    const dbName = getDbNameFromUri(mongoUri);
    const expectedSuffix = isDev ? dbNameSuffixDev : dbNameSuffixProd;
    const wrongSuffix = isDev ? dbNameSuffixProd : dbNameSuffixDev;

    if (dbName !== '(unknown)' && dbName !== '(default)') {
      if (dbName.endsWith(wrongSuffix)) {
        addCheck(
          'DB Name Convention',
          'error',
          `Database "${dbName}" has wrong environment suffix`,
          `Expected: ${expectedSuffix}, Found: ${wrongSuffix}`
        );
      } else if (!dbName.endsWith(expectedSuffix)) {
        addCheck(
          'DB Name Convention',
          'warning',
          `Database "${dbName}" does not follow naming convention`,
          `Expected suffix: ${expectedSuffix}`
        );
      } else {
        addCheck('DB Name Convention', 'pass', `Database "${dbName}" follows convention`);
      }
    } else {
      addCheck(
        'DB Name Convention',
        'warning',
        'Could not extract database name from URI',
        'Skipping naming convention check'
      );
    }
  } else if (!dbNameEnforcement) {
    addCheck(
      'DB Name Convention',
      'skip',
      'DB_NAME_ENFORCEMENT=false',
      'Naming convention check disabled'
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Check 6: CORS (Production Only)
// ─────────────────────────────────────────────────────────────────────────────

if (isProd) {
  const corsEnforcement = process.env.CORS_ENFORCEMENT !== 'false';
  const allowedOriginsRaw = getEnvVar('ALLOWED_ORIGINS_DEV', 'ALLOWED_ORIGINS_PROD', appEnv) || '';
  const allowedOrigins = allowedOriginsRaw.split(',').map((o) => o.trim()).filter(Boolean);

  if (corsEnforcement && allowedOrigins.length > 0) {
    const localhostOrigins = allowedOrigins.filter(
      (o) => o.includes('localhost') || o.includes('127.0.0.1')
    );

    if (localhostOrigins.length > 0) {
      addCheck(
        'CORS Safety',
        'error',
        'Production CORS includes localhost',
        localhostOrigins.join(', ')
      );
    } else {
      addCheck('CORS Safety', 'pass', `${allowedOrigins.length} production origin(s) configured`);
    }
  } else if (!corsEnforcement) {
    addCheck('CORS Safety', 'skip', 'CORS_ENFORCEMENT=false');
  } else if (allowedOrigins.length === 0) {
    addCheck('CORS Safety', 'warning', 'No CORS origins configured for production');
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Check 7: SAFE_SEND Configuration
// ─────────────────────────────────────────────────────────────────────────────

const safeSendRaw = process.env.SAFE_SEND;
const safeSendEnabled = safeSendRaw !== undefined ? safeSendRaw === 'true' : isDev;

const allowlistRaw = process.env.WHATSAPP_RECIPIENT_ALLOWLIST || '';
const allowlist = allowlistRaw.split(',').map((p) => p.trim()).filter(Boolean);
const testRecipient = process.env.TEST_WHATSAPP_TO;

if (safeSendEnabled) {
  if (allowlist.length === 0 && !testRecipient) {
    addCheck(
      'SAFE_SEND',
      'warning',
      'SAFE_SEND=on but no allowlist defined',
      'Set WHATSAPP_RECIPIENT_ALLOWLIST or TEST_WHATSAPP_TO'
    );
  } else {
    const count = allowlist.length + (testRecipient ? 1 : 0);
    addCheck('SAFE_SEND', 'pass', `SAFE_SEND=on, ${count} recipient(s) allowed`);
  }
} else {
  if (isDev) {
    addCheck(
      'SAFE_SEND',
      'warning',
      'SAFE_SEND=off in development',
      'Messages will be sent to all recipients'
    );
  } else {
    addCheck('SAFE_SEND', 'pass', 'SAFE_SEND=off (production)');
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Check 8: LOG_LEVEL
// ─────────────────────────────────────────────────────────────────────────────

const logLevel = process.env.LOG_LEVEL || (isDev ? 'debug' : 'info');

if (!VALID_LOG_LEVELS.includes(logLevel)) {
  addCheck(
    'LOG_LEVEL',
    'warning',
    `LOG_LEVEL="${logLevel}" is invalid`,
    `Valid values: ${VALID_LOG_LEVELS.join(', ')}`
  );
} else {
  addCheck('LOG_LEVEL', 'pass', `LOG_LEVEL=${logLevel}`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Check 9: API_BASE_PATH (Optional)
// ─────────────────────────────────────────────────────────────────────────────

const apiBasePath = process.env.API_BASE_PATH;

if (apiBasePath) {
  addCheck('API_BASE_PATH', 'pass', `Routes mounted at ${apiBasePath}/*`);
} else {
  addCheck('API_BASE_PATH', 'skip', 'Not set (routes at root)');
}

// ─────────────────────────────────────────────────────────────────────────────
// Check 10: Google Translate API Key (Phase 4)
// ─────────────────────────────────────────────────────────────────────────────

const translateProvider = process.env.TRANSLATE_PROVIDER;

if (translateProvider === 'google') {
  // Check per-environment key
  const googleKeyDev = process.env.GOOGLE_API_KEY_DEV;
  const googleKeyProd = process.env.GOOGLE_API_KEY_PROD;
  const googleKeyFallback = process.env.GOOGLE_API_KEY;

  const activeKey = appEnv === 'development'
    ? (googleKeyDev || googleKeyFallback)
    : (googleKeyProd || googleKeyFallback);

  if (activeKey) {
    addCheck('Google API Key', 'pass', `GOOGLE_API_KEY_${appEnv === 'development' ? 'DEV' : 'PROD'} configured`);
  } else if (isProd) {
    // In production, missing key is an error
    addCheck(
      'Google API Key',
      'error',
      'TRANSLATE_PROVIDER=google but key missing',
      `Set GOOGLE_API_KEY_PROD or disable with TRANSLATE_PROVIDER=none`
    );
  } else {
    // In development, missing key is a warning (fallback to dictionary)
    addCheck(
      'Google API Key',
      'warning',
      'TRANSLATE_PROVIDER=google but key missing',
      `Set GOOGLE_API_KEY_DEV for provider translations, or use dictionary fallback`
    );
  }
} else if (translateProvider) {
  addCheck('Google API Key', 'skip', `TRANSLATE_PROVIDER=${translateProvider} (not google)`);
} else {
  addCheck('Google API Key', 'skip', 'TRANSLATE_PROVIDER not set');
}

// ─────────────────────────────────────────────────────────────────────────────
// Output Results
// ─────────────────────────────────────────────────────────────────────────────

console.log('');
console.log('╔══════════════════════════════════════════════════════════════════╗');
console.log('║                     ENVIRONMENT DOCTOR                           ║');
console.log('╚══════════════════════════════════════════════════════════════════╝');
console.log('');

const statusIcon = {
  pass: '✅',
  warning: '⚠️',
  error: '❌',
  skip: '⏭️',
};

for (const check of checks) {
  const icon = statusIcon[check.status] || '❓';
  console.log(`${icon}  ${check.name}`);
  console.log(`    ${check.message}`);
  if (check.details) {
    console.log(`    💡 ${check.details}`);
  }
  console.log('');
}

// Summary
console.log('──────────────────────────────────────────────────────────────────');
const errorCount = checks.filter((c) => c.status === 'error').length;
const warningCount = checks.filter((c) => c.status === 'warning').length;
const passCount = checks.filter((c) => c.status === 'pass').length;

if (errorCount > 0) {
  console.log(`❌ ${errorCount} error(s), ${warningCount} warning(s), ${passCount} passed`);
  console.log('');
  console.log('🔧 Fix the errors above before starting the server.');
  process.exit(1);
} else if (warningCount > 0) {
  console.log(`⚠️ ${warningCount} warning(s), ${passCount} passed`);
  console.log('');
  console.log('💡 Review warnings above. Server should start normally.');
  process.exit(0);
} else {
  console.log(`✅ All ${passCount} checks passed!`);
  console.log('');
  console.log('🚀 Environment is healthy. Ready to start.');
  process.exit(0);
}

