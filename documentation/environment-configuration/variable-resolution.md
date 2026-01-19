# Environment Configuration — Variable Resolution

**Last Updated:** January 5, 2026

---

## Per-Environment Variable Pattern

**Code Path:** Lines 173-196 in `runtimeEnv.js`

**Code Comment (line 174):**
"Per-Environment Variable Resolution"

### Resolution Function

**Code:**
```javascript
function getEnvVar(devVar, prodVar) {
  return isDev ? process.env[devVar] : process.env[prodVar];
}
```

**Current Behavior:**
- If `APP_ENV=development` → returns value of `devVar`
- If `APP_ENV=production` → returns value of `prodVar`

**Example:**
```javascript
const mongodbUri = getEnvVar('MONGODB_URI_DEV', 'MONGODB_URI_PROD');
// APP_ENV=development → process.env.MONGODB_URI_DEV
// APP_ENV=production → process.env.MONGODB_URI_PROD
```

---

## Naming Convention

### Required Variables

**Pattern:** `VARIABLE_NAME_DEV` and `VARIABLE_NAME_PROD`

**Examples from code:**
- `MONGODB_URI_DEV` / `MONGODB_URI_PROD`
- `JWT_SECRET_DEV` / `JWT_SECRET_PROD`
- `WHATSAPP_ACCESS_TOKEN_DEV` / `WHATSAPP_ACCESS_TOKEN_PROD`
- `TWILIO_ACCOUNT_SID_DEV` / `TWILIO_ACCOUNT_SID_PROD`
- `REDIS_URL_DEV` / `REDIS_URL_PROD`
- `N8N_WEBHOOK_URL_DEV` / `N8N_WEBHOOK_URL_PROD`
- `ALLOWED_ORIGINS_DEV` / `ALLOWED_ORIGINS_PROD`

### Optional Variables with Defaults

**Function:** `optionalEnvVar(devVar, prodVar, defaultValue)`

**Code:**
```javascript
function optionalEnvVar(devVar, prodVar, defaultValue = null) {
  return getEnvVar(devVar, prodVar) || defaultValue;
}
```

**Current Behavior:** Returns environment value or default if not set.

**Examples from code:**
```javascript
const adminApiToken = optionalEnvVar(
  'ADMIN_API_TOKEN_DEV',
  'ADMIN_API_TOKEN_PROD',
  null
);

const panelBaseUrl = optionalEnvVar(
  'PANEL_BASE_URL_DEV',
  'PANEL_BASE_URL_PROD',
  null  // No default - must be explicitly configured
);
```

---

## Shared Variables (No Per-Environment Split)

**Code Path:** Lines 469-521

**Pattern:** Single variable name, no `_DEV`/`_PROD` suffix

**Examples from code:**
- `PORT` - Server port (default: `3000`)
- `MESSAGING_PROVIDER` - `meta` or `twilio` (default: `meta`)
- `GOV_API_BASE_URL` - Government API endpoint (has default)
- `GOV_API_ENABLED` - Enable/disable flag (default: `true` unless set to `'false'`)
- `SMTP_HOST`, `SMTP_PORT` - Email server config
- `SESSION_IDLE_MINUTES` - Session timeout (default: `60`)
- `NO_ANSWER_HOURS` - No-answer job threshold (default: `24`)
- `LOG_LEVEL` - `debug`, `info`, `warn`, `error` (default: `debug` in dev, `info` in prod)

**Current Behavior:** These variables work across both environments without duplication.

---

## Variable Types

### 1. Required Secrets (Provider-Specific)

**Validation:** `validateRequired()` function

**Meta Provider:**
- `WHATSAPP_PHONE_NUMBER_ID_DEV` / `WHATSAPP_PHONE_NUMBER_ID_PROD`
- `WHATSAPP_ACCESS_TOKEN_DEV` / `WHATSAPP_ACCESS_TOKEN_PROD`

**Twilio Provider:**
- `TWILIO_ACCOUNT_SID_DEV` / `TWILIO_ACCOUNT_SID_PROD`
- `TWILIO_AUTH_TOKEN_DEV` / `TWILIO_AUTH_TOKEN_PROD`
- `TWILIO_WHATSAPP_NUMBER_DEV` / `TWILIO_WHATSAPP_NUMBER_PROD`

**Both Providers:**
- `MONGODB_URI_DEV` / `MONGODB_URI_PROD`
- `JWT_SECRET_DEV` / `JWT_SECRET_PROD`

### 2. Optional Secrets

**No validation, default to null or empty:**
- `ADMIN_API_TOKEN_DEV` / `ADMIN_API_TOKEN_PROD`
- `STUDIO_WEBHOOK_SECRET_DEV` / `STUDIO_WEBHOOK_SECRET_PROD`
- `META_VERIFY_TOKEN_DEV` / `META_VERIFY_TOKEN_PROD`
- `N8N_AUTH_TOKEN_DEV` / `N8N_AUTH_TOKEN_PROD`

### 3. Feature Flag Variables

**Pattern:** Boolean-ish values, environment-specific defaults

**Code:**
```javascript
// AUTO_LINKS_ASYNC - defaults to ON in dev, OFF in prod
const autoLinksAsyncEnabledRaw = getEnvVar(
  'AUTO_LINKS_ASYNC_ENABLED_DEV',
  'AUTO_LINKS_ASYNC_ENABLED_PROD'
);

const autoLinksAsyncEnabled = autoLinksAsyncEnabledRaw !== undefined
  ? autoLinksAsyncEnabledRaw === 'true'
  : isDev; // Default: true in dev, false in prod
```

**Other feature flags:**
- `N8N_ENABLED_DEV` / `N8N_ENABLED_PROD` (default: `false` both)
- `SAFE_SEND` (default: `true` in dev, `false` in prod)

### 4. CORS Variables

**Pattern:** Comma-separated list

**Code:**
```javascript
const allowedOriginsRaw = optionalEnvVar(
  'ALLOWED_ORIGINS_DEV',
  'ALLOWED_ORIGINS_PROD',
  ''
);
const allowedOrigins = allowedOriginsRaw
  ? allowedOriginsRaw.split(',').map((o) => o.trim()).filter(Boolean)
  : [];
```

**Current Behavior:** Parses comma-separated origins into array.

**Example:**
```
ALLOWED_ORIGINS_DEV=http://localhost:3000,http://localhost:3001
```

### 5. Numeric Variables

**Pattern:** Parse with `parseInt()`, provide default

**Examples from code:**
```javascript
const port = parseInt(process.env.PORT || '3000', 10);
const govApiTimeoutMs = parseInt(process.env.GOV_API_TIMEOUT_MS || '10000', 10);
const redisMaxRetriesPerRequest = parseInt(
  process.env.REDIS_MAX_RETRIES_PER_REQUEST || '3',
  10
);
```

**Current Behavior:** Defaults used if variable not set or not a number.

---

## Special Resolution Cases

### SAFE_SEND Default

**Code:**
```javascript
const safeSendRaw = process.env.SAFE_SEND;
const safeSendEnabled = safeSendRaw !== undefined
  ? safeSendRaw === 'true'
  : isDev; // Default: true in dev, false in prod
```

**Current Behavior:**
- If `SAFE_SEND` explicitly set → use that value (`'true'` → true, anything else → false)
- If `SAFE_SEND` not set → default to `true` in dev, `false` in prod

### LOG_LEVEL Default

**Code:**
```javascript
const logLevelRaw = process.env.LOG_LEVEL || (isDev ? 'debug' : 'info');
const logLevel = VALID_LOG_LEVELS.includes(logLevelRaw) ? logLevelRaw : 'info';
```

**Current Behavior:**
- If `LOG_LEVEL` set and valid → use that
- If `LOG_LEVEL` set but invalid → fallback to `'info'`
- If `LOG_LEVEL` not set → `'debug'` in dev, `'info'` in prod

### API_BASE_PATH Normalization

**Code:**
```javascript
const apiBasePath = process.env.API_BASE_PATH || '';
const normalizedApiBasePath = apiBasePath
  ? (apiBasePath.startsWith('/') ? apiBasePath : '/' + apiBasePath).replace(/\/$/, '')
  : '';
```

**Current Behavior:**
- Ensures starts with `/` if set
- Removes trailing `/`
- Empty string if not set

**Examples:**
- `API_BASE_PATH=dev` → `/dev`
- `API_BASE_PATH=/dev/` → `/dev`
- `API_BASE_PATH=/dev` → `/dev`
- Not set → `''`

---

## Recipent Allowlist Resolution

**Code Path:** Lines 436-449

**Code:**
```javascript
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
```

**Current Behavior:**
- Parses `WHATSAPP_RECIPIENT_ALLOWLIST` as comma-separated phone numbers
- Normalizes each to digits only
- Automatically adds `TEST_WHATSAPP_TO` to allowlist if set

**Example:**
```
WHATSAPP_RECIPIENT_ALLOWLIST=+1234567890,972501234567
TEST_WHATSAPP_TO=+972509999999
```
Results in allowlist: `['1234567890', '972501234567', '972509999999']`

---

## Configuration Object Structure

**Code Path:** Lines 657-802

**Exported Object:**
```javascript
const config = {
  // Environment
  appEnv,           // 'development' | 'production'
  nodeEnv,
  isDev,
  isProd,
  
  // Provider selection
  messagingProvider, // 'meta' | 'twilio'
  
  // Secrets grouped by purpose
  mongodb: { uri: mongodbUri },
  whatsapp: { accessToken, phoneNumberId, verifyToken },
  twilio: { accountSid, authToken, whatsappNumber },
  jwt: { secret: jwtSecret, expiresIn: jwtExpiresIn },
  
  // Feature flags
  safeSend: { enabled, allowlist, testRecipient },
  autoLinks: { asyncEnabled },
  n8n: n8nConfig,
  govApi: { enabled, ... },
  
  // Configuration groups
  cors: { allowedOrigins },
  redis: { url, maxRetriesPerRequest, connectTimeout },
  panel: { baseUrl: panelBaseUrl },
  // ...
};
```

**Current Behavior:** Single object with grouped configuration. All per-environment resolution complete.

---

## Variable Precedence

**No override hierarchy exists.** Single source per environment:
- `APP_ENV=development` → `*_DEV` variables
- `APP_ENV=production` → `*_PROD` variables

**No fallback from PROD to DEV or vice versa.**

**Example:**
```
MONGODB_URI_DEV=mongodb://localhost/db_dev
MONGODB_URI_PROD=mongodb://prod-server/db_prod

APP_ENV=development → uses MONGODB_URI_DEV only
APP_ENV=production → uses MONGODB_URI_PROD only
```

If `MONGODB_URI_PROD` not set and `APP_ENV=production`, validation fails and exits.

