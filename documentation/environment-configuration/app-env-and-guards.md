# Environment Configuration — APP_ENV and Guards

**Last Updated:** January 5, 2026

---

## APP_ENV Validation

**Code Path:** Lines 117-136 in `runtimeEnv.js`

### Required Value Check

**Code:**
```javascript
const rawAppEnv = process.env.APP_ENV;

if (!rawAppEnv) {
  fatalError('APP_ENV environment variable is not set', [...]);
}
```

**Current Behavior:** If `APP_ENV` not set, logs fatal error and exits with code 1.

### Valid Values Check

**Code:**
```javascript
const VALID_APP_ENVS = ['development', 'production'];

if (!VALID_APP_ENVS.includes(rawAppEnv)) {
  fatalError(`APP_ENV="${rawAppEnv}" is invalid`, [...]);
}
```

**Current Behavior:** Only `development` and `production` accepted. Any other value exits with code 1.

---

## APP_ENV / NODE_ENV Consistency Guards

**Code Path:** Lines 144-171

**Code Comment (line 144):**
"Phase 3: APP_ENV / NODE_ENV Integrity Guard"

### Production Guard

**Code:**
```javascript
const nodeEnv = process.env.NODE_ENV || 'development';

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
```

**Current Behavior:** If `APP_ENV=production` but `NODE_ENV` is anything except `production`, exits with code 1.

**Rationale in Error Message:** "This prevents production secrets with development behavior."

### Development Guard

**Code:**
```javascript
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
```

**Current Behavior:** If `APP_ENV=development` but `NODE_ENV=production`, exits with code 1.

**Rationale in Error Message:** "This prevents development secrets with production optimizations."

---

## Database Name Suffix Validation

**Code Path:** Lines 353-398

**Code Comment (line 353):**
"Phase 3: Database Name Suffix Validation"

### Suffix Defaults

**Code:**
```javascript
const dbNameSuffixDev = process.env.DB_NAME_SUFFIX_DEV || '_dev';
const dbNameSuffixProd = process.env.DB_NAME_SUFFIX_PROD || '_prod';
const dbNameEnforcement = process.env.DB_NAME_ENFORCEMENT !== 'false';
```

**Current Behavior:**
- Development databases should end with `_dev` (configurable)
- Production databases should end with `_prod` (configurable)
- Enforcement enabled by default, disable with `DB_NAME_ENFORCEMENT=false`

### Suffix Check Logic

**Code:**
```javascript
const dbName = getDbNameFromUri(mongodbUri);

if (dbNameEnforcement && dbName !== '(unknown)' && dbName !== '(default)') {
  const expectedSuffix = isDev ? dbNameSuffixDev : dbNameSuffixProd;
  const wrongSuffix = isDev ? dbNameSuffixProd : dbNameSuffixDev;

  if (!dbName.endsWith(expectedSuffix)) {
    // Check if it ends with the wrong suffix
    if (dbName.endsWith(wrongSuffix)) {
      fatalError('Database name mismatch: wrong environment suffix', [...]);
    } else {
      fatalError('Database name does not follow naming convention', [...]);
    }
  }
}
```

**Current Behavior:**
- Extracts database name from MongoDB URI
- Checks if name ends with expected suffix
- If ends with wrong environment suffix (e.g., `_prod` in dev), exits with "wrong environment suffix" error
- If doesn't end with any expected suffix, exits with "naming convention" error

**Example Errors:**
- `APP_ENV=development` with database `chatbot_prod` → exits (wrong suffix)
- `APP_ENV=production` with database `chatbot_test` → exits (no suffix)

### Bypassing Enforcement

**Code:**
```javascript
const dbNameEnforcement = process.env.DB_NAME_ENFORCEMENT !== 'false';
```

**Current Behavior:** Set `DB_NAME_ENFORCEMENT=false` to skip validation.

**Error Message:** "Or disable check: DB_NAME_ENFORCEMENT=false (not recommended)"

---

## CORS Production Safety Check

**Code Path:** Lines 400-423

**Code Comment (line 401):**
"Phase 3: CORS Production Safety Check"

### Localhost Detection

**Code:**
```javascript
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
```

**Current Behavior:**
- In production only, checks if `ALLOWED_ORIGINS_PROD` contains `localhost` or `127.0.0.1`
- If found, exits with code 1 listing the problematic origins
- Enforcement can be disabled with `CORS_ENFORCEMENT=false`

**Error Message States:** "Production should not allow localhost origins."

---

## Provider-Specific Required Variables

**Code Path:** Lines 243-287

### Meta Provider

**Code:**
```javascript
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
  // META_VERIFY_TOKEN is optional
}
```

**Current Behavior:** If `MESSAGING_PROVIDER=meta`, requires phone number ID and access token. Missing → exit code 1.

### Twilio Provider

**Code:**
```javascript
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
```

**Current Behavior:** If `MESSAGING_PROVIDER=twilio`, requires account SID, auth token, and WhatsApp number. Missing → exit code 1.

---

## Validation Error Reporting

**Code Path:** Lines 214-350

### Batch Error Collection

**Code:**
```javascript
const validationErrors = [];

function validateRequired(devVar, prodVar, description) {
  const varName = isDev ? devVar : prodVar;
  const value = getEnvVar(devVar, prodVar);
  if (!value) {
    validationErrors.push({ varName, description });
  }
  return value || '';
}
```

**Current Behavior:** Missing variables collected in array, not reported immediately.

### Batch Error Reporting

**Code:**
```javascript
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
```

**Current Behavior:** Reports all missing variables at once, then exits with code 1.

**Example Output:**
```
╔══════════════════════════════════════════════════════════════════╗
║  FATAL: Missing required environment variables                   ║
║  APP_ENV: production                                             ║
╟──────────────────────────────────────────────────────────────────╢
║  ✗ MONGODB_URI_PROD              MongoDB connection string       ║
║  ✗ JWT_SECRET_PROD               JWT signing secret (min 32 char ║
║  ✗ WHATSAPP_ACCESS_TOKEN_PROD    Meta WhatsApp access token      ║
╟──────────────────────────────────────────────────────────────────╢
║  Please add these variables to your .env file                    ║
╚══════════════════════════════════════════════════════════════════╝
```

---

## Fatal Error Helper

**Code Path:** Lines 89-102

**Function:** `fatalError(title, lines)`

**Code:**
```javascript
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
```

**Current Behavior:** Logs formatted error box and exits with code 1. Used by all validation failures.

---

## Guard Summary

| Guard | Condition | Exit Code |
|-------|-----------|-----------|
| APP_ENV missing | `!process.env.APP_ENV` | 1 |
| APP_ENV invalid | Not `development` or `production` | 1 |
| ENV mismatch (prod) | `APP_ENV=production` but `NODE_ENV≠production` | 1 |
| ENV mismatch (dev) | `APP_ENV=development` but `NODE_ENV=production` | 1 |
| Required var missing | Any required variable empty | 1 |
| DB name wrong suffix | Database name doesn't match environment | 1 |
| CORS localhost in prod | `ALLOWED_ORIGINS_PROD` contains localhost | 1 |
| Redis missing | `AUTO_LINKS_ASYNC_ENABLED=true` but no Redis URL | 1 |
| n8n URL missing | `N8N_ENABLED=true` but no webhook URL | 1 |
| Panel URL missing | Async enabled in prod but no panel URL | 1 |

**Pattern:** All guards exit with code 1. No partial startup allowed.

