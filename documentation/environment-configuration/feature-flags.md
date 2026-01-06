# Environment Configuration — Feature Flags

**Last Updated:** January 5, 2026

---

## Feature Flags Overview

**Current Behavior:** Boolean configuration values that enable/disable features. Some have environment-specific defaults.

---

## AUTO_LINKS_ASYNC_ENABLED

**Code Path:** Lines 522-553

**Code Comment (line 528):**
"Auto-Links Async Feature Flag"

### Configuration

**Code:**
```javascript
const autoLinksAsyncEnabledRaw = getEnvVar(
  'AUTO_LINKS_ASYNC_ENABLED_DEV',
  'AUTO_LINKS_ASYNC_ENABLED_PROD'
);

const autoLinksAsyncEnabled = autoLinksAsyncEnabledRaw !== undefined
  ? autoLinksAsyncEnabledRaw === 'true'
  : isDev; // Default: true in dev, false in prod
```

**Current Behavior:**
- If variable not set → defaults to `true` in development, `false` in production
- If variable set → enabled only if value is string `'true'`, otherwise disabled

**Environment-Specific Variables:**
- `AUTO_LINKS_ASYNC_ENABLED_DEV`
- `AUTO_LINKS_ASYNC_ENABLED_PROD`

### Redis Validation

**Code:**
```javascript
if (autoLinksAsyncEnabled && !redisUrl) {
  fatalError('Redis configuration missing for async auto-links', [
    `AUTO_LINKS_ASYNC_ENABLED_${isProd ? 'PROD' : 'DEV'}=true requires Redis`,
    `Set REDIS_URL_${isProd ? 'PROD' : 'DEV'} in .env`,
    // ...
  ]);
}
```

**Current Behavior:** If enabled but `REDIS_URL_*` not set, exits with code 1.

**Rationale in Error Message:** "AUTO_LINKS_ASYNC_ENABLED requires Redis"

### Panel URL Validation (Production)

**Code:**
```javascript
if (autoLinksAsyncEnabled && isProd && !panelBaseUrl) {
  fatalError('Panel configuration missing for async auto-links in production', [
    'AUTO_LINKS_ASYNC_ENABLED_PROD=true requires PANEL_BASE_URL_PROD',
    // ...
  ]);
}
```

**Current Behavior:** If enabled in production but `PANEL_BASE_URL_PROD` not set, exits with code 1.

**Rationale in Error Message:** Auto-links need panel URL to generate links sent to customers.

### Export

**Code:**
```javascript
autoLinks: {
  asyncEnabled: autoLinksAsyncEnabled,
}
```

---

## N8N_ENABLED

**Code Path:** Lines 580-651

**Code Comment (line 580):**
"Phase 1: n8n Pre-Handoff Integration Configuration"

### Configuration

**Code:**
```javascript
const n8nEnabledDev = process.env.N8N_ENABLED_DEV === 'true';
const n8nEnabledProd = process.env.N8N_ENABLED_PROD === 'true';
const n8nEnabled = isProd ? n8nEnabledProd : n8nEnabledDev;
```

**Defaults:**
- Development: `false` (must explicitly set to `'true'`)
- Production: `false` (must explicitly set to `'true'`)

**Environment-Specific Variables:**
- `N8N_ENABLED_DEV`
- `N8N_ENABLED_PROD`

### Webhook URL Validation

**Code:**
```javascript
if (n8nEnabled) {
  const n8nWebhookUrl = isProd
    ? process.env.N8N_WEBHOOK_URL_PROD
    : process.env.N8N_WEBHOOK_URL_DEV;
  
  if (!n8nWebhookUrl) {
    fatalError('n8n configuration incomplete', [
      `N8N_ENABLED_${isProd ? 'PROD' : 'DEV'}=true, but webhook URL is missing`,
      `Set N8N_WEBHOOK_URL_${isProd ? 'PROD' : 'DEV'} in .env`,
      // ...
    ]);
  }
}
```

**Current Behavior:** If enabled but webhook URL not set, exits with code 1.

**Rationale in Comment (line 601):** "Fail fast in BOTH DEV and PROD if enabled but URL missing. Rationale: Configuration errors should be caught immediately, not lead to silent failures"

### Test Webhook Guard

**Code:**
```javascript
const isTestWebhook = n8nWebhookUrl.includes('/webhook-test');
const allowTestWebhook = process.env.N8N_USE_TEST_WEBHOOK === 'true';

if (isTestWebhook && !allowTestWebhook) {
  fatalError('n8n test webhook not allowed in deployed environment', [
    `Webhook URL contains '/webhook-test/' (test mode): ${n8nWebhookUrl}`,
    '',
    'This will cause 404 errors: "The requested webhook is not registered" (In test mode...)',
    // ...
  ]);
}
```

**Current Behavior:**
- Detects `/webhook-test/` in URL
- Requires explicit `N8N_USE_TEST_WEBHOOK=true` to allow
- Exits with code 1 if test webhook used without explicit permission

**Rationale in Error Message:** "This will cause 404 errors: 'The requested webhook is not registered' (In test mode...)"

### n8n Configuration Object

**Code:**
```javascript
n8nConfig = {
  webhookUrl: n8nWebhookUrl,
  authToken: n8nAuthToken || null,
  timeoutMs: parseInt(process.env.N8N_TIMEOUT_MS || '15000', 10),
  retryCount: parseInt(process.env.N8N_RETRY_COUNT || '1', 10),
  retryDelayMs: parseInt(process.env.N8N_RETRY_DELAY_MS || '2000', 10),
};
```

**Current Behavior:** If `n8nEnabled=true`, creates config object. Otherwise `n8nConfig=null`.

### Boot Logging

**Code:**
```javascript
if (n8nEnabled) {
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
```

**Current Behavior:** Logs n8n status during startup.

### Export

**Code:**
```javascript
n8n: n8nConfig,
```

**Value:** Object if enabled, `null` if disabled

---

## GOV_API_ENABLED

**Code Path:** Line 481

### Configuration

**Code:**
```javascript
const govApiEnabled = process.env.GOV_API_ENABLED !== 'false';
```

**Default:** `true` (enabled unless explicitly set to `'false'`)

**Not environment-specific:** Single variable for both dev and prod

### Export

**Code:**
```javascript
govApi: {
  baseUrl: govApiBaseUrl,
  resourceId: govResourceId,
  resourceIdInactiveWithData: govResourceIdInactiveWithData,
  timeoutMs: govApiTimeoutMs,
  retries: govApiRetries,
  baseDelayMs: govApiBaseDelayMs,
  enabled: govApiEnabled,
}
```

---

## SAFE_SEND

**See dedicated file:** `safe-send-mode.md`

**Code Path:** Lines 425-449

**Default:** `true` in dev, `false` in prod

**Not technically environment-specific variable names**, but behavior differs by environment.

---

## DB_NAME_ENFORCEMENT

**Code Path:** Line 358

### Configuration

**Code:**
```javascript
const dbNameEnforcement = process.env.DB_NAME_ENFORCEMENT !== 'false';
```

**Default:** `true` (enabled unless explicitly set to `'false'`)

**Not environment-specific:** Single variable for both dev and prod

**Current Behavior:** Enforces database name suffix validation (see `app-env-and-guards.md`).

### Export

**Code:**
```javascript
dbNaming: {
  suffixDev: dbNameSuffixDev,
  suffixProd: dbNameSuffixProd,
  enforcement: dbNameEnforcement,
}
```

---

## CORS_ENFORCEMENT

**Code Path:** Line 404

### Configuration

**Code:**
```javascript
const corsEnforcement = process.env.CORS_ENFORCEMENT !== 'false';
```

**Default:** `true` (enabled unless explicitly set to `'false'`)

**Not environment-specific:** Single variable for both dev and prod

**Current Behavior:** Enforces CORS localhost check in production (see `app-env-and-guards.md`).

**Not exported**, only used internally during validation.

---

## MESSAGING_PROVIDER

**Code Path:** Lines 200-208

**Not a boolean flag**, but selects implementation.

### Configuration

**Code:**
```javascript
const messagingProvider = process.env.MESSAGING_PROVIDER || 'meta';

if (!VALID_MESSAGING_PROVIDERS.includes(messagingProvider)) {
  fatalError(`MESSAGING_PROVIDER="${messagingProvider}" is invalid`, [
    'Valid values: meta, twilio',
  ]);
}
```

**Default:** `'meta'`

**Valid Values:** `'meta'`, `'twilio'`

**Current Behavior:** Determines which provider secrets are required.

### Export

**Code:**
```javascript
messagingProvider,
```

---

## Feature Flag Summary

| Flag | Default Dev | Default Prod | Variable Name Pattern | Validation |
|------|-------------|--------------|----------------------|------------|
| `AUTO_LINKS_ASYNC_ENABLED` | ON | OFF | `*_DEV` / `*_PROD` | Requires Redis URL |
| `N8N_ENABLED` | OFF | OFF | `*_DEV` / `*_PROD` | Requires webhook URL |
| `GOV_API_ENABLED` | ON | ON | Single `GOV_API_ENABLED` | None |
| `SAFE_SEND` | ON | OFF | Single `SAFE_SEND` | None |
| `DB_NAME_ENFORCEMENT` | ON | ON | Single `DB_NAME_ENFORCEMENT` | None |
| `CORS_ENFORCEMENT` | ON | ON | Single `CORS_ENFORCEMENT` | None |

---

## Boolean String Parsing Patterns

### Pattern 1: Explicit True Required

**Code:**
```javascript
const flag = process.env.FLAG_NAME === 'true';
```

**Current Behavior:**
- `FLAG_NAME=true` → `true`
- `FLAG_NAME=false` → `false`
- `FLAG_NAME=anything` → `false`
- Not set → `false`

**Used by:** `N8N_ENABLED_DEV`, `N8N_ENABLED_PROD`

### Pattern 2: Enabled Unless False

**Code:**
```javascript
const flag = process.env.FLAG_NAME !== 'false';
```

**Current Behavior:**
- `FLAG_NAME=false` → `false`
- `FLAG_NAME=true` → `true`
- `FLAG_NAME=anything` → `true`
- Not set → `true`

**Used by:** `GOV_API_ENABLED`, `DB_NAME_ENFORCEMENT`, `CORS_ENFORCEMENT`

### Pattern 3: Environment-Specific Default

**Code:**
```javascript
const flagRaw = process.env.FLAG_NAME;
const flag = flagRaw !== undefined
  ? flagRaw === 'true'
  : isDev; // Default: true in dev, false in prod
```

**Current Behavior:**
- `FLAG_NAME=true` → `true`
- `FLAG_NAME=false` → `false`
- Not set → depends on `APP_ENV`

**Used by:** `SAFE_SEND`, `AUTO_LINKS_ASYNC_ENABLED`

---

## Conditional Configuration Loading

**Pattern:** If flag disabled, related config not validated

**Examples:**

**n8n:**
```javascript
let n8nConfig = null;

if (n8nEnabled) {
  // Load and validate n8n config
  n8nConfig = { webhookUrl, authToken, timeoutMs, retryCount, retryDelayMs };
}

// Export
n8n: n8nConfig, // null if disabled
```

**Provider Secrets:**
```javascript
if (messagingProvider === 'meta') {
  // Validate Meta secrets
}

if (messagingProvider === 'twilio') {
  // Validate Twilio secrets
}
```

**Current Behavior:** Only validates secrets for enabled features/providers.

