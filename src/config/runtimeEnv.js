/**

 * Usage:
 *   import config from './runtimeEnv.js';
 *   console.log(config.appEnv);           // 'development' | 'production'
 *   console.log(config.mongodbUri);       // Resolved for current APP_ENV
 *   console.log(config.safeSend.enabled); // SAFE_SEND mode status
 */

import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

// ─────────────────────────────────────────────────────────────────────────────
// Load .env file
// ─────────────────────────────────────────────────────────────────────────────
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: join(__dirname, '../../.env') });

// ─────────────────────────────────────────────────────────────────────────────
// Helper Utilities
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Redact a secret value for safe logging
 * @param {string|null|undefined} value
 * @returns {string}
 */
export function redact(value) {
  if (!value) return '(not set)';
  if (value.length <= 4) return '***';
  return value.slice(0, 2) + '***' + value.slice(-2);
}

/**
 * Redact a phone number for safe logging (show last 4 digits)
 * @param {string|null|undefined} phone
 * @returns {string}
 */
export function redactPhone(phone) {
  if (!phone) return '(not set)';
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return '***';
  return '***' + digits.slice(-4);
}

/**
 * Extract database name from MongoDB URI
 * @param {string} uri
 * @returns {string}
 */
export function getDbNameFromUri(uri) {
  if (!uri) return '(unknown)';
  try {
    // Handle both mongodb:// and mongodb+srv:// formats
    const url = new URL(uri);
    const pathname = url.pathname;
    // Remove leading slash and query params
    const dbName = pathname.replace(/^\//, '').split('?')[0];
    return dbName || '(default)';
  } catch {
    // Fallback: try regex extraction
    const match = uri.match(/\/([^/?]+)(\?|$)/);
    return match ? match[1] : '(unknown)';
  }
}

/**
 * Print a fatal error box and exit
 * @param {string} title
 * @param {string[]} lines
 */
function fatalError(title, lines) {
  console.error('╔══════════════════════════════════════════════════════════════════╗');
  console.error(`║  FATAL: ${title.padEnd(57)}║`);
  console.error('║                                                                  ║');
  for (const line of lines) {
    console.error(`║  ${line.padEnd(64)}║`);
  }
  console.error('╚══════════════════════════════════════════════════════════════════╝');
  process.exit(1);
}

// ─────────────────────────────────────────────────────────────────────────────
// Validation Types
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @typedef {'development' | 'production'} AppEnv
 */

const VALID_APP_ENVS = ['development', 'production'];
const VALID_MESSAGING_PROVIDERS = ['meta', 'twilio'];
const VALID_LOG_LEVELS = ['debug', 'info', 'warn', 'error'];

// ─────────────────────────────────────────────────────────────────────────────
// APP_ENV Validation (fail-fast)
// ─────────────────────────────────────────────────────────────────────────────

const rawAppEnv = process.env.APP_ENV;

if (!rawAppEnv) {
  fatalError('APP_ENV environment variable is not set', [
    'Set APP_ENV to one of: development, production',
    '',
    'Example:',
    '  APP_ENV=development node src/server.js',
    '  APP_ENV=production node src/server.js',
  ]);
}

if (!VALID_APP_ENVS.includes(rawAppEnv)) {
  fatalError(`APP_ENV="${rawAppEnv}" is invalid`, [
    'Valid values: development, production',
  ]);
}

/** @type {AppEnv} */
const appEnv = rawAppEnv;
const isDev = appEnv === 'development';
const isProd = appEnv === 'production';

const nodeEnv = process.env.NODE_ENV || 'development';

// Guard: production APP_ENV requires production NODE_ENV
if (isProd && nodeEnv !== 'production') {
  fatalError('Environment mismatch: APP_ENV vs NODE_ENV', [
    `APP_ENV=production but NODE_ENV=${nodeEnv}`,
    '',
    'In production, both must be "production":',
    '  APP_ENV=production NODE_ENV=production node src/server.js',
    '',
    'This prevents production secrets with development behavior.',
  ]);
}

// Guard: development APP_ENV should not have production NODE_ENV
if (isDev && nodeEnv === 'production') {
  fatalError('Environment mismatch: APP_ENV vs NODE_ENV', [
    `APP_ENV=development but NODE_ENV=production`,
    '',
    'In development, NODE_ENV should not be "production":',
    '  APP_ENV=development NODE_ENV=development node src/server.js',
    '',
    'This prevents development secrets with production optimizations.',
  ]);
}

// ─────────────────────────────────────────────────────────────────────────────
// Per-Environment Variable Resolution
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Get the appropriate environment variable based on APP_ENV
 * @param {string} devVar - Variable name for development
 * @param {string} prodVar - Variable name for production
 * @returns {string | undefined}
 */
function getEnvVar(devVar, prodVar) {
  return isDev ? process.env[devVar] : process.env[prodVar];
}

/**
 * Get optional environment variable
 * @param {string} devVar
 * @param {string} prodVar
 * @param {string} [defaultValue]
 * @returns {string | null}
 */
function optionalEnvVar(devVar, prodVar, defaultValue = null) {
  return getEnvVar(devVar, prodVar) || defaultValue;
}

// ─────────────────────────────────────────────────────────────────────────────
// Messaging Provider Selection
// ─────────────────────────────────────────────────────────────────────────────

const messagingProvider = process.env.MESSAGING_PROVIDER || 'meta';

if (!VALID_MESSAGING_PROVIDERS.includes(messagingProvider)) {
  fatalError(`MESSAGING_PROVIDER="${messagingProvider}" is invalid`, [
    'Valid values: meta, twilio',
  ]);
}

// ─────────────────────────────────────────────────────────────────────────────
// Configuration Object Building
// ─────────────────────────────────────────────────────────────────────────────

/** Collected validation errors for batch reporting */
const validationErrors = [];

/**
 * Validate required variable and collect errors (for batch error reporting)
 */
function validateRequired(devVar, prodVar, description) {
  const varName = isDev ? devVar : prodVar;
  const value = getEnvVar(devVar, prodVar);
  if (!value) {
    validationErrors.push({ varName, description });
  }
  return value || '';
}

// ─── Core Database ───
const mongodbUri = validateRequired(
  'MONGODB_URI_DEV',
  'MONGODB_URI_PROD',
  'MongoDB connection string'
);

// ─── Authentication Secrets ───
const jwtSecret = validateRequired(
  'JWT_SECRET_DEV',
  'JWT_SECRET_PROD',
  'JWT signing secret (min 32 chars)'
);

// ─── Meta WhatsApp (required if provider=meta) ───
let whatsappPhoneNumberId = '';
let whatsappAccessToken = '';
let metaVerifyToken = '';

if (messagingProvider === 'meta') {
  whatsappPhoneNumberId = validateRequired(
    'WHATSAPP_PHONE_NUMBER_ID_DEV',
    'WHATSAPP_PHONE_NUMBER_ID_PROD',
    'Meta WhatsApp phone number ID'
  );
  whatsappAccessToken = validateRequired(
    'WHATSAPP_ACCESS_TOKEN_DEV',
    'WHATSAPP_ACCESS_TOKEN_PROD',
    'Meta WhatsApp access token'
  );
  metaVerifyToken = optionalEnvVar(
    'META_VERIFY_TOKEN_DEV',
    'META_VERIFY_TOKEN_PROD',
    ''
  ) || '';
}

// ─── Twilio WhatsApp (required if provider=twilio) ───
let twilioAccountSid = '';
let twilioAuthToken = '';
let twilioWhatsappNumber = '';

if (messagingProvider === 'twilio') {
  twilioAccountSid = validateRequired(
    'TWILIO_ACCOUNT_SID_DEV',
    'TWILIO_ACCOUNT_SID_PROD',
    'Twilio Account SID'
  );
  twilioAuthToken = validateRequired(
    'TWILIO_AUTH_TOKEN_DEV',
    'TWILIO_AUTH_TOKEN_PROD',
    'Twilio Auth Token'
  );
  twilioWhatsappNumber = validateRequired(
    'TWILIO_WHATSAPP_NUMBER_DEV',
    'TWILIO_WHATSAPP_NUMBER_PROD',
    'Twilio WhatsApp sender number'
  );
}

// ─── Optional: Admin & Studio Secrets ───
const adminApiToken = optionalEnvVar(
  'ADMIN_API_TOKEN_DEV',
  'ADMIN_API_TOKEN_PROD',
  null
);

const studioWebhookSecret = optionalEnvVar(
  'STUDIO_WEBHOOK_SECRET_DEV',
  'STUDIO_WEBHOOK_SECRET_PROD',
  null
);

// CRITICAL: Never default to localhost - it will be sent to customers!
// If not configured, panel URLs will be omitted from messages (which is safe).
const panelBaseUrl = optionalEnvVar(
  'PANEL_BASE_URL_DEV',
  'PANEL_BASE_URL_PROD',
  null  // No default - must be explicitly configured
);

// ─── Optional: CORS ───
const allowedOriginsRaw = optionalEnvVar(
  'ALLOWED_ORIGINS_DEV',
  'ALLOWED_ORIGINS_PROD',
  ''
);
const allowedOrigins = allowedOriginsRaw
  ? allowedOriginsRaw.split(',').map((o) => o.trim()).filter(Boolean)
  : [];

// ─── Optional: Reporting / Email ───
const reportEmailTo = optionalEnvVar(
  'REPORT_EMAIL_TO_DEV',
  'REPORT_EMAIL_TO_PROD',
  process.env.REPORT_EMAIL_TO || ''
);

const googleApiKey = optionalEnvVar(
  'GOOGLE_API_KEY_DEV',
  'GOOGLE_API_KEY_PROD',
  process.env.GOOGLE_API_KEY || ''
);

// ─────────────────────────────────────────────────────────────────────────────
// Report all validation errors at once
// ─────────────────────────────────────────────────────────────────────────────

if (validationErrors.length > 0) {
  console.error('╔══════════════════════════════════════════════════════════════════╗');
  console.error('║  FATAL: Missing required environment variables                   ║');
  console.error(`║  APP_ENV: ${appEnv.padEnd(55)}║`);
  console.error('╟──────────────────────────────────────────────────────────────────╢');
  for (const err of validationErrors) {
    console.error(`║  ✗ ${err.varName.padEnd(30)} ${err.description.slice(0, 30).padEnd(30)}║`);
  }
  console.error('╟──────────────────────────────────────────────────────────────────╢');
  console.error('║  Please add these variables to your .env file                    ║');
  console.error('╚══════════════════════════════════════════════════════════════════╝');
  process.exit(1);
}

const dbNameSuffixDev = process.env.DB_NAME_SUFFIX_DEV || '_dev';
const dbNameSuffixProd = process.env.DB_NAME_SUFFIX_PROD || '_prod';
const dbNameEnforcement = process.env.DB_NAME_ENFORCEMENT !== 'false';

const dbName = getDbNameFromUri(mongodbUri);

if (dbNameEnforcement && dbName !== '(unknown)' && dbName !== '(default)') {
  const expectedSuffix = isDev ? dbNameSuffixDev : dbNameSuffixProd;
  const wrongSuffix = isDev ? dbNameSuffixProd : dbNameSuffixDev;

  if (!dbName.endsWith(expectedSuffix)) {
    // Check if it ends with the wrong suffix
    if (dbName.endsWith(wrongSuffix)) {
      fatalError('Database name mismatch: wrong environment suffix', [
        `Database: ${dbName}`,
        `APP_ENV: ${appEnv}`,
        '',
        `Expected suffix: ${expectedSuffix}`,
        `Found suffix: ${wrongSuffix}`,
        '',
        `This looks like a ${isDev ? 'production' : 'development'} database!`,
        '',
        `Fix: Use MONGODB_URI_${isDev ? 'DEV' : 'PROD'} with correct DB name`,
        '',
        'Or disable check: DB_NAME_ENFORCEMENT=false (not recommended)',
      ]);
    } else {
      fatalError('Database name does not follow naming convention', [
        `Database: ${dbName}`,
        `APP_ENV: ${appEnv}`,
        '',
        `Expected suffix: ${expectedSuffix}`,
        '',
        'Database names should follow the convention:',
        `  Development: chatbot_partscanner${dbNameSuffixDev}`,
        `  Production:  chatbot_partscanner${dbNameSuffixProd}`,
        '',
        'Or customize suffixes: DB_NAME_SUFFIX_DEV, DB_NAME_SUFFIX_PROD',
        'Or disable check: DB_NAME_ENFORCEMENT=false (not recommended)',
      ]);
    }
  }
}

const corsEnforcement = process.env.CORS_ENFORCEMENT !== 'false';

if (isProd && corsEnforcement && allowedOrigins.length > 0) {
  const localhostOrigins = allowedOrigins.filter((origin) =>
    origin.includes('localhost') || origin.includes('127.0.0.1')
  );

  if (localhostOrigins.length > 0) {
    fatalError('CORS misconfiguration: localhost in production', [
      'ALLOWED_ORIGINS_PROD contains localhost origins:',
      '',
      ...localhostOrigins.map((o) => `  ✗ ${o}`),
      '',
      'Production should not allow localhost origins.',
      'Remove localhost from ALLOWED_ORIGINS_PROD.',
      '',
      'Or disable check: CORS_ENFORCEMENT=false (not recommended)',
    ]);
  }
}

// SAFE_SEND defaults to true in development, false in production
const safeSendRaw = process.env.SAFE_SEND;
const safeSendEnabled = safeSendRaw !== undefined
  ? safeSendRaw === 'true'
  : isDev; // Default: true in dev, false in prod

// Parse allowlist (comma-separated phone numbers)
const recipientAllowlistRaw = process.env.WHATSAPP_RECIPIENT_ALLOWLIST || '';
const recipientAllowlist = recipientAllowlistRaw
  .split(',')
  .map((p) => p.trim().replace(/\D/g, '')) // Normalize to digits only
  .filter(Boolean);

// Add TEST_WHATSAPP_TO to allowlist if set
const testWhatsappTo = process.env.TEST_WHATSAPP_TO || '';
if (testWhatsappTo) {
  const normalized = testWhatsappTo.replace(/\D/g, '');
  if (normalized && !recipientAllowlist.includes(normalized)) {
    recipientAllowlist.push(normalized);
  }
}

const logLevelRaw = process.env.LOG_LEVEL || (isDev ? 'debug' : 'info');
const logLevel = VALID_LOG_LEVELS.includes(logLevelRaw) ? logLevelRaw : 'info';


const apiBasePath = process.env.API_BASE_PATH || '';
// Ensure it starts with / if set, but don't add trailing /
const normalizedApiBasePath = apiBasePath
  ? (apiBasePath.startsWith('/') ? apiBasePath : '/' + apiBasePath).replace(/\/$/, '')
  : '';

// ─────────────────────────────────────────────────────────────────────────────
// Shared/Non-Critical Variables (no per-env split required)
// ─────────────────────────────────────────────────────────────────────────────

const port = parseInt(process.env.PORT || '3000', 10);

// Government API (shared across envs - same public API)
const govApiBaseUrl = process.env.GOV_API_BASE_URL || 'https://data.gov.il/api/3/action/datastore_search';
const govResourceId = process.env.GOV_RESOURCE_ID || '';
const govResourceIdInactiveWithData = process.env.GOV_RESOURCE_ID_INACTIVE_WITH_DATA || null;
const govApiTimeoutMs = parseInt(process.env.GOV_API_TIMEOUT_MS || '10000', 10);
const govApiRetries = parseInt(process.env.GOV_API_RETRIES || '2', 10);
const govApiBaseDelayMs = parseInt(process.env.GOV_API_BASE_DELAY_MS || '1000', 10);
const govApiEnabled = process.env.GOV_API_ENABLED !== 'false';

// SMTP (environment-specific)
const smtpHost = getEnvVar('SMTP_HOST_DEV', 'SMTP_HOST_PROD') || '';
const smtpPort = parseInt(getEnvVar('SMTP_PORT_DEV', 'SMTP_PORT_PROD') || '587', 10);
const smtpSecureRaw = getEnvVar('SMTP_SECURE_DEV', 'SMTP_SECURE_PROD');
const smtpSecure = smtpSecureRaw === 'true';
const smtpUser = getEnvVar('SMTP_USER_DEV', 'SMTP_USER_PROD') || null;
const smtpPass = getEnvVar('SMTP_PASS_DEV', 'SMTP_PASS_PROD') || null;

// Notifications (environment-specific recipients)
const notifyChannels = (process.env.NOTIFY_CHANNELS || 'email')
  .split(',')
  .map((c) => c.trim())
  .filter(Boolean);
const notifyEmailTo = getEnvVar('NOTIFY_EMAIL_TO_DEV', 'NOTIFY_EMAIL_TO_PROD') || 'admin@partscanner.co.il';
const notifyEmailFrom = getEnvVar('NOTIFY_EMAIL_FROM_DEV', 'NOTIFY_EMAIL_FROM_PROD') || 'no-reply@partscanner.co.il';
const notifyWhatsappInternalNumber = process.env.NOTIFY_WHATSAPP_INTERNAL_NUMBER || null;

// SMTP Validation (if email notifications enabled)
const normalizedChannels = notifyChannels.map(ch => ch.trim().toLowerCase());

if (normalizedChannels.includes('email')) {
  const smtpIssues = [];
  const envSuffix = isProd ? 'PROD' : 'DEV';
  
  if (!smtpHost || smtpHost.trim() === '') {
    smtpIssues.push(`SMTP_HOST_${envSuffix} is required when email notifications enabled`);
  }
  
  if (!notifyEmailTo || notifyEmailTo.trim() === '') {
    smtpIssues.push(`NOTIFY_EMAIL_TO_${envSuffix} is required when email notifications enabled`);
  }
  
  // In production, enforce stricter validation
  if (isProd) {
    if (!smtpUser || smtpUser.trim() === '') {
      smtpIssues.push(`SMTP_USER_${envSuffix} is required in production`);
    }
    
    if (!smtpPass || smtpPass.trim() === '') {
      smtpIssues.push(`SMTP_PASS_${envSuffix} is required in production`);
    }
  }
  
  if (smtpIssues.length > 0) {
    const severity = isProd ? 'FATAL' : 'WARNING';
    const message = isProd 
      ? 'Email notification configuration incomplete in PRODUCTION'
      : 'Email notification configuration incomplete in DEVELOPMENT';
    
    if (isProd) {
      // Fail fast in production
      fatalError(message, [
        'NOTIFY_CHANNELS includes "email" but configuration is incomplete:',
        '',
        ...smtpIssues.map(issue => `  ✗ ${issue}`),
        '',
        'Required variables for PRODUCTION:',
        `  SMTP_HOST_${envSuffix} - SMTP server hostname`,
        `  SMTP_PORT_${envSuffix} - SMTP server port (default: 587)`,
        `  SMTP_SECURE_${envSuffix} - Use SSL (true for 465, false for 587)`,
        `  SMTP_USER_${envSuffix} - SMTP authentication username`,
        `  SMTP_PASS_${envSuffix} - SMTP authentication password`,
        `  NOTIFY_EMAIL_TO_${envSuffix} - Email recipient(s)`,
        `  NOTIFY_EMAIL_FROM_${envSuffix} - Email sender`,
        '',
        'To disable email notifications: NOTIFY_CHANNELS=',
      ]);
    } else {
      // Warn in development but allow startup
      console.warn('╔══════════════════════════════════════════════════════════════════╗');
      console.warn(`║  ${severity}: ${message.padEnd(55)}║`);
      console.warn('╟──────────────────────────────────────────────────────────────────╢');
      for (const issue of smtpIssues) {
        console.warn(`║  ✗ ${issue.slice(0, 62).padEnd(64)}║`);
      }
      console.warn('╟──────────────────────────────────────────────────────────────────╢');
      console.warn('║  Email notifications will be skipped until configured.           ║');
      console.warn('║  Server will continue to start.                                  ║');
      console.warn('╟──────────────────────────────────────────────────────────────────╢');
      console.warn('║  Required variables for DEVELOPMENT:                             ║');
      console.warn(`║    SMTP_HOST_${envSuffix}                                                   ║`);
      console.warn(`║    SMTP_USER_${envSuffix}                                                   ║`);
      console.warn(`║    SMTP_PASS_${envSuffix}                                                   ║`);
      console.warn(`║    NOTIFY_EMAIL_TO_${envSuffix}                                             ║`);
      console.warn('║  Or disable: NOTIFY_CHANNELS=                                    ║');
      console.warn('╚══════════════════════════════════════════════════════════════════╝');
    }
  }
}

// Session timing
const sessionIdleMinutes = parseInt(process.env.SESSION_IDLE_MINUTES || '60', 10);
const sessionMaxAgeHours = parseInt(process.env.SESSION_MAX_AGE_HOURS || '24', 10);

// Workflow settings
const noAnswerHours = parseInt(process.env.NO_ANSWER_HOURS || '24', 10);
const noAnswerCheckIntervalMinutes = parseInt(process.env.NO_ANSWER_CHECK_INTERVAL_MINUTES || '10', 10);

// JWT expiry (shared)
const jwtExpiresIn = process.env.JWT_EXPIRES_IN || '7d';

// Reports
const reportsDir = process.env.REPORTS_DIR || './reports';
const mailerDry = process.env.MAILER_DRY === 'true';
const prLookupConv = process.env.PR_LOOKUP_CONV === 'true';

// Translation / i18n
const translateProvider = process.env.TRANSLATE_PROVIDER || 'none';
const translateCache = process.env.TRANSLATE_CACHE !== 'false';
const i18nMinDictHitRate = process.env.I18N_MIN_DICT_HIT_RATE || '0.50';
const i18nMaxFallbackRate = process.env.I18N_MAX_FALLBACK_RATE || '0.40';
const i18nProviderMaxCalls = process.env.I18N_PROVIDER_MAX_CALLS || '200';


const redisUrl = getEnvVar('REDIS_URL_DEV', 'REDIS_URL_PROD');

// Auto-Links Async Feature Flag
// DEV: enabled by default unless explicitly set to 'false'
// PROD: disabled by default unless explicitly set to 'true'
const autoLinksAsyncEnabledRaw = getEnvVar(
  'AUTO_LINKS_ASYNC_ENABLED_DEV',
  'AUTO_LINKS_ASYNC_ENABLED_PROD'
);

const autoLinksAsyncEnabled = autoLinksAsyncEnabledRaw !== undefined
  ? autoLinksAsyncEnabledRaw === 'true'
  : isDev; // Default: true in dev, false in prod

// Validate Redis URL if auto-links async is enabled
if (autoLinksAsyncEnabled && !redisUrl) {
  fatalError('Redis configuration missing for async auto-links', [
    `AUTO_LINKS_ASYNC_ENABLED_${isProd ? 'PROD' : 'DEV'}=true requires Redis`,
    `Set REDIS_URL_${isProd ? 'PROD' : 'DEV'} in .env`,
    '',
    'Example:',
    '  Development: REDIS_URL_DEV=redis://localhost:6379',
    '  Production:  REDIS_URL_PROD=redis://your-redis-host:6379',
    '',
    'Or disable async auto-links:',
    `  AUTO_LINKS_ASYNC_ENABLED_${isProd ? 'PROD' : 'DEV'}=false`,
  ]);
}


if (autoLinksAsyncEnabled && isProd && !panelBaseUrl) {
  fatalError('Panel configuration missing for async auto-links in production', [
    'AUTO_LINKS_ASYNC_ENABLED_PROD=true requires PANEL_BASE_URL_PROD',
    'Set PANEL_BASE_URL_PROD in .env',
    '',
    'Example:',
    '  PANEL_BASE_URL_PROD=https://panel.partscanner.co.il',
    '',
    'Or disable async auto-links:',
    '  AUTO_LINKS_ASYNC_ENABLED_PROD=false',
  ]);
}

// Redis connection options
const redisMaxRetriesPerRequest = parseInt(
  process.env.REDIS_MAX_RETRIES_PER_REQUEST || '3',
  10
);
const redisConnectTimeout = parseInt(
  process.env.REDIS_CONNECT_TIMEOUT_MS || '10000',
  10
);


const n8nEnabledDev = process.env.N8N_ENABLED_DEV === 'true';
const n8nEnabledProd = process.env.N8N_ENABLED_PROD === 'true';
const n8nEnabled = isProd ? n8nEnabledProd : n8nEnabledDev;

let n8nConfig = null;

if (n8nEnabled) {
  const n8nWebhookUrl = isProd
    ? process.env.N8N_WEBHOOK_URL_PROD
    : process.env.N8N_WEBHOOK_URL_DEV;
  
  const n8nAuthToken = isProd
    ? process.env.N8N_AUTH_TOKEN_PROD
    : process.env.N8N_AUTH_TOKEN_DEV;
  
  // Validate required webhook URL
  if (!n8nWebhookUrl) {
    // Fail fast in BOTH DEV and PROD if enabled but URL missing
    // Rationale: Configuration errors should be caught immediately, not lead to silent failures
    fatalError('n8n configuration incomplete', [
      `N8N_ENABLED_${isProd ? 'PROD' : 'DEV'}=true, but webhook URL is missing`,
      `Set N8N_WEBHOOK_URL_${isProd ? 'PROD' : 'DEV'} in .env`,
      '',
      'If you want to disable n8n, set N8N_ENABLED_' + (isProd ? 'PROD' : 'DEV') + '=false'
    ]);
  }
  
  // Validate webhook URL is NOT using test mode in deployed environments
  // Test mode (/webhook-test/) requires "Listen for test event" in n8n UI and returns 404 otherwise
  const isTestWebhook = n8nWebhookUrl.includes('/webhook-test');
  const allowTestWebhook = process.env.N8N_USE_TEST_WEBHOOK === 'true';
  
  if (isTestWebhook && !allowTestWebhook) {
    fatalError('n8n test webhook not allowed in deployed environment', [
      `Webhook URL contains '/webhook-test/' (test mode): ${n8nWebhookUrl}`,
      '',
      'This will cause 404 errors: "The requested webhook is not registered" (In test mode...)',
      '',
      'SOLUTION 1 (Recommended): Use active production webhook',
      `  Set N8N_WEBHOOK_URL_${isProd ? 'PROD' : 'DEV'}=https://partscanneril.app.n8n.cloud/webhook/parts-search-dev`,
      '  (Use /webhook/, not /webhook-test/)',
      '',
      'SOLUTION 2 (Local testing only): Explicitly allow test webhook',
      '  Set N8N_USE_TEST_WEBHOOK=true in .env',
      '  WARNING: Requires "Listen for test event" to be active in n8n UI',
    ]);
  }
  
  n8nConfig = {
    webhookUrl: n8nWebhookUrl,
    authToken: n8nAuthToken || null,
    timeoutMs: parseInt(process.env.N8N_TIMEOUT_MS || '15000', 10),
    retryCount: parseInt(process.env.N8N_RETRY_COUNT || '1', 10),
    retryDelayMs: parseInt(process.env.N8N_RETRY_DELAY_MS || '2000', 10),
  };
  
  console.log(`[N8N] ✅ n8n integration ENABLED for ${appEnv}`);
  console.log(`[N8N]    Webhook URL: ${n8nWebhookUrl}`);
  console.log(`[N8N]    URL Type: ${isTestWebhook ? '⚠️  TEST MODE (requires "Listen for test event")' : '✅ ACTIVE /webhook/'}`);
  if (isTestWebhook) {
    console.log(`[N8N]    ⚠️  Test webhook explicitly allowed by N8N_USE_TEST_WEBHOOK=true`);
  }
  console.log(`[N8N]    Auth: ${n8nAuthToken ? '***configured***' : 'none'}`);
  console.log(`[N8N]    Timeout: ${n8nConfig.timeoutMs}ms`);
  console.log(`[N8N]    Retries: ${n8nConfig.retryCount}`);
} else {
  console.log(`[N8N] ⚠️  n8n integration DISABLED for ${appEnv}`);
  console.log(`[N8N]    To enable, set N8N_ENABLED_${isProd ? 'PROD' : 'DEV'}=true`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Export Configuration Object
// ─────────────────────────────────────────────────────────────────────────────

const config = {
  // Environment identification
  appEnv,
  nodeEnv,
  isDev,
  isProd,
  port,
  logLevel,
  apiBasePath: normalizedApiBasePath,

  // Messaging provider
  messagingProvider,

  // Database
  mongodbUri,
  mongodb: {
    uri: mongodbUri,
  },

  // Meta WhatsApp Cloud API
  whatsapp: {
    accessToken: whatsappAccessToken,
    phoneNumberId: whatsappPhoneNumberId,
    verifyToken: metaVerifyToken,
  },

  // Twilio WhatsApp API
  twilio: {
    accountSid: twilioAccountSid,
    authToken: twilioAuthToken,
    whatsappNumber: twilioWhatsappNumber,
  },

 
  safeSend: {
    enabled: safeSendEnabled,
    allowlist: recipientAllowlist,
    testRecipient: testWhatsappTo ? testWhatsappTo.replace(/\D/g, '') : null,
  },

  // Government API
  govApi: {
    baseUrl: govApiBaseUrl,
    resourceId: govResourceId,                      // Legacy property name
    activeResourceId: govResourceId,                // Alias for vehicle.service.js
    resourceIdInactiveWithData: govResourceIdInactiveWithData,  // Legacy property name
    inactiveResourceId: govResourceIdInactiveWithData,  // Alias for vehicle.service.js
    timeoutMs: govApiTimeoutMs,
    retries: govApiRetries,
    baseDelayMs: govApiBaseDelayMs,                 // Legacy property name
    retryDelay: govApiBaseDelayMs,                  // Alias for vehicle.service.js
    enabled: govApiEnabled,
  },

  // SMTP
  smtp: {
    host: smtpHost,
    port: smtpPort,
    secure: smtpSecure,
    user: smtpUser,
    pass: smtpPass,
  },

  // Notifications
  notifications: {
    channels: notifyChannels,
    emailTo: notifyEmailTo,
    emailFrom: notifyEmailFrom,
    whatsappInternalNumber: notifyWhatsappInternalNumber,
  },

  // Authentication
  jwt: {
    secret: jwtSecret,
    expiresIn: jwtExpiresIn,
  },

  // Admin API
  admin: {
    apiToken: adminApiToken,
  },

  // Studio webhook
  studio: {
    webhookSecret: studioWebhookSecret,
  },

  // Session
  session: {
    idleMinutes: sessionIdleMinutes,
    maxAgeHours: sessionMaxAgeHours,
  },

  // Workflow
  workflow: {
    noAnswerHours,
    noAnswerCheckIntervalMinutes,
  },

  // CORS
  cors: {
    allowedOrigins,
  },

  // Database naming
  dbNaming: {
    suffixDev: dbNameSuffixDev,
    suffixProd: dbNameSuffixProd,
    enforcement: dbNameEnforcement,
  },

  // Reports
  reports: {
    dir: reportsDir,
    emailTo: reportEmailTo,
    mailerDry,
    prLookupConv,
  },

  // Translation / i18n
  i18n: {
    translateProvider,
    googleApiKey,
    translateCache,
    minDictHitRate: i18nMinDictHitRate,
    maxFallbackRate: i18nMaxFallbackRate,
    providerMaxCalls: i18nProviderMaxCalls,
  },


  n8n: n8nConfig,


  redis: {
    url: redisUrl,
    maxRetriesPerRequest: redisMaxRetriesPerRequest,
    connectTimeout: redisConnectTimeout,
  },

  autoLinks: {
    asyncEnabled: autoLinksAsyncEnabled,
  },

  panel: {
    baseUrl: panelBaseUrl,
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// Boot Banner (call this from server.js after config is loaded)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Log boot banner with environment info (no secrets)
 */
export function logBootBanner() {
  const dbNameDisplay = getDbNameFromUri(config.mongodbUri);
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════════════╗');
  console.log('║                     CHATBOT PART SCANNER                          ║');
  console.log('╟──────────────────────────────────────────────────────────────────╢');
  console.log(`║  AppEnv:     ${config.appEnv.padEnd(52)}║`);
  console.log(`║  NodeEnv:    ${config.nodeEnv.padEnd(52)}║`);
  console.log(`║  Database:   ${dbNameDisplay.padEnd(52)}║`);
  console.log(`║  Provider:   ${config.messagingProvider.padEnd(52)}║`);
  console.log(`║  Port:       ${String(config.port).padEnd(52)}║`);
  console.log(`║  LogLevel:   ${config.logLevel.padEnd(52)}║`);
  console.log(`║  CORS:       ${String(config.cors.allowedOrigins.length) + ' origin(s)'.padEnd(43)}║`);
  console.log(`║  SafeSend:   ${(config.safeSend.enabled ? 'ON (' + config.safeSend.allowlist.length + ' allowed)' : 'OFF').padEnd(52)}║`);
  if (config.apiBasePath) {
    console.log(`║  BasePath:   ${config.apiBasePath.padEnd(52)}║`);
  }
  if (config.autoLinks.asyncEnabled) {
    console.log(`║  Redis:      ${(config.redis.url ? '✅ Connected' : '(not configured)').padEnd(52)}║`);
    console.log(`║  AsyncLinks: ${('ENABLED').padEnd(52)}║`);
  }
  // Gov API status
  const govApiStatus = config.govApi.activeResourceId ? '✅ Active' : '❌ Missing';
  const govApiInactive = config.govApi.inactiveResourceId ? ' + Inactive fallback' : '';
  console.log(`║  Gov API:    ${(govApiStatus + govApiInactive).padEnd(52)}║`);
  
  // Email/SMTP status
  const smtpConfigured = config.smtp.host && config.smtp.host.trim() !== '';
  const emailEnabled = config.notifications.channels.includes('email');
  if (emailEnabled) {
    const smtpStatus = smtpConfigured ? `✅ ${config.smtp.host}:${config.smtp.port}` : '❌ Not configured';
    console.log(`║  SMTP:       ${smtpStatus.padEnd(52)}║`);
    
    const recipientDisplay = config.notifications.emailTo 
      ? config.notifications.emailTo.split(',')[0] + (config.notifications.emailTo.split(',').length > 1 ? '...' : '')
      : '(not set)';
    console.log(`║  Email To:   ${recipientDisplay.padEnd(52)}║`);
  }
  
  console.log('╚══════════════════════════════════════════════════════════════════╝');
  console.log('');
}

/**
 * Get redacted environment summary for /health/env endpoint
 * @returns {object}
 */
export function getEnvSummary() {
  return {
    appEnv: config.appEnv,
    nodeEnv: config.nodeEnv,
    dbName: getDbNameFromUri(config.mongodbUri),
    messagingProvider: config.messagingProvider,
    corsOriginsCount: config.cors.allowedOrigins.length,
    port: config.port,
    logLevel: config.logLevel,
    safeSend: {
      enabled: config.safeSend.enabled,
      allowlistCount: config.safeSend.allowlist.length,
    },
    apiBasePath: config.apiBasePath || '(default)',
  };
}

/**
 * Get detailed redacted summary for env:print script
 * @returns {object}
 */
export function getRedactedSummary() {
  return {
    appEnv: config.appEnv,
    nodeEnv: config.nodeEnv,
    port: config.port,
    logLevel: config.logLevel,
    apiBasePath: config.apiBasePath || '(default)',
    database: {
      name: getDbNameFromUri(config.mongodbUri),
      uri: redact(config.mongodbUri),
      namingEnforcement: config.dbNaming.enforcement,
      suffixDev: config.dbNaming.suffixDev,
      suffixProd: config.dbNaming.suffixProd,
    },
    messaging: {
      provider: config.messagingProvider,
      meta: {
        phoneNumberId: config.whatsapp.phoneNumberId ? redact(config.whatsapp.phoneNumberId) : '(not configured)',
        accessToken: redact(config.whatsapp.accessToken),
      },
      twilio: {
        accountSid: config.twilio.accountSid ? redact(config.twilio.accountSid) : '(not configured)',
        whatsappNumber: config.twilio.whatsappNumber || '(not configured)',
      },
    },
    safeSend: {
      enabled: config.safeSend.enabled,
      allowlistCount: config.safeSend.allowlist.length,
      allowlist: config.safeSend.allowlist.map(redactPhone),
    },
    auth: {
      jwtSecret: redact(config.jwt.secret),
      adminApiToken: redact(config.admin.apiToken),
      studioWebhookSecret: redact(config.studio.webhookSecret),
    },
    cors: {
      originsCount: config.cors.allowedOrigins.length,
      origins: config.cors.allowedOrigins,
    },
    govApi: {
      enabled: config.govApi.enabled,
      baseUrl: config.govApi.baseUrl,
      activeResourceId: config.govApi.activeResourceId ? '✅ set' : '❌ missing',
      inactiveResourceId: config.govApi.inactiveResourceId ? '✅ set (fallback enabled)' : 'ℹ️  not set',
    },
    smtp: {
      host: config.smtp.host || '(not configured)',
      port: config.smtp.port,
    },
    reports: {
      dir: config.reports.dir,
      mailerDry: config.reports.mailerDry,
    },
    i18n: {
      translateProvider: config.i18n.translateProvider,
      translateCache: config.i18n.translateCache,
    },
  };
}

/**
 * Check if a recipient is allowed to receive messages in SAFE_SEND mode
 * @param {string} recipient - Phone number to check
 * @returns {{ allowed: boolean, reason: string }}
 */
export function checkRecipientAllowed(recipient) {
  // If SAFE_SEND is disabled, all recipients are allowed
  if (!config.safeSend.enabled) {
    return { allowed: true, reason: 'SAFE_SEND=off' };
  }

  // Normalize recipient to digits only
  const normalizedRecipient = recipient.replace(/\D/g, '');

  // Check if in allowlist
  if (config.safeSend.allowlist.includes(normalizedRecipient)) {
    return { allowed: true, reason: 'in allowlist' };
  }

  // Not allowed
  return {
    allowed: false,
    reason: `blocked by SAFE_SEND (not in allowlist of ${config.safeSend.allowlist.length} numbers)`,
  };
}

/**
 * Log a structured messaging event
 * @param {object} params
 */
export function logMessagingSend(params) {
  const {
    action = 'send',
    provider = config.messagingProvider,
    recipient,
    messageKey,
    allowed,
    reason,
    success,
    error,
  } = params;

  const logEntry = {
    ts: new Date().toISOString(),
    env: config.appEnv,
    provider,
    phoneId: provider === 'meta' ? redact(config.whatsapp.phoneNumberId) : redact(config.twilio.accountSid),
    recipient: redactPhone(recipient),
    messageKey,
    safeSend: config.safeSend.enabled ? 'on' : 'off',
    allowed,
    reason,
    success,
    error: error || undefined,
  };

  if (config.logLevel === 'debug' || !success) {
    console.log(`[MSG] ${action}:`, JSON.stringify(logEntry));
  }
}

export default config;
