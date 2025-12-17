#!/usr/bin/env node
/**
 * Environment Verify Script
 *
 * Validates that all required environment variables are present and valid.
 * Runs a minimal boot validation without network side-effects.
 *
 * Phase 3: Now includes SAFE_SEND, DB naming, and CORS checks.
 *
 * Exit codes:
 *   0 = All required variables present and valid
 *   1 = Missing or invalid configuration
 *
 * Usage:
 *   APP_ENV=development node scripts/env-verify.js
 *   APP_ENV=production node scripts/env-verify.js
 */

import 'dotenv/config';

console.log('\n╔══════════════════════════════════════════════════════════════════╗');
console.log('║                    Environment Verification                       ║');
console.log('╚══════════════════════════════════════════════════════════════════╝\n');

try {
  // This import will fail fast if APP_ENV is missing or any required var is missing
  // Phase 3: Also validates APP_ENV/NODE_ENV consistency, DB naming, and CORS
  const { default: config, getDbNameFromUri } = await import('../src/config/runtimeEnv.js');

  console.log(`✅ APP_ENV:            ${config.appEnv}`);
  console.log(`✅ NODE_ENV:           ${config.nodeEnv}`);
  console.log(`✅ Port:               ${config.port}`);
  console.log(`✅ Log Level:          ${config.logLevel}`);
  console.log(`✅ Database:           ${getDbNameFromUri(config.mongodbUri)}`);
  console.log(`✅ DB Naming:          ${config.dbNaming.enforcement ? 'enforced' : 'disabled'}`);
  console.log(`✅ Messaging Provider: ${config.messagingProvider}`);

  if (config.messagingProvider === 'meta') {
    console.log(`✅ WhatsApp Phone ID:  ${config.whatsapp.phoneNumberId ? '(configured)' : '(missing)'}`);
    console.log(`✅ WhatsApp Token:     ${config.whatsapp.accessToken ? '(configured)' : '(missing)'}`);
  } else if (config.messagingProvider === 'twilio') {
    console.log(`✅ Twilio Account SID: ${config.twilio.accountSid ? '(configured)' : '(missing)'}`);
    console.log(`✅ Twilio WhatsApp:    ${config.twilio.whatsappNumber || '(missing)'}`);
  }

  // Phase 3: SAFE_SEND
  const safeSendStatus = config.safeSend.enabled
    ? `ON (${config.safeSend.allowlist.length} allowed)`
    : 'OFF';
  console.log(`✅ SAFE_SEND:          ${safeSendStatus}`);

  console.log(`✅ JWT Secret:         ${config.jwt.secret ? '(configured)' : '(missing)'}`);
  console.log(`✅ Admin API Token:    ${config.admin.apiToken ? '(configured)' : '(not set - dev-only mode)'}`);
  console.log(`✅ Studio Secret:      ${config.studio.webhookSecret ? '(configured)' : '(not set - dev-only mode)'}`);
  console.log(`✅ CORS Origins:       ${config.cors.allowedOrigins.length} configured`);
  console.log(`✅ Gov API:            ${config.govApi.enabled ? 'enabled' : 'disabled'}`);

  if (config.apiBasePath) {
    console.log(`✅ API Base Path:      ${config.apiBasePath}`);
  }

  console.log('\n═══════════════════════════════════════════════════════════════════');
  console.log('✅ Environment verification PASSED');
  console.log('═══════════════════════════════════════════════════════════════════\n');

  process.exit(0);
} catch (error) {
  // If we get here, something went wrong that wasn't caught by runtimeEnv
  console.error('\n═══════════════════════════════════════════════════════════════════');
  console.error('❌ Environment verification FAILED');
  console.error(`   Error: ${error.message}`);
  console.error('═══════════════════════════════════════════════════════════════════\n');
  process.exit(1);
}

