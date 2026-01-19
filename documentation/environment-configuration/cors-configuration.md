# Environment Configuration — CORS Configuration

**Last Updated:** January 5, 2026

---

## CORS Overview

**File:** `src/config/cors.js`

**Code Comment (lines 1-13):**
"CORS Configuration. Configures Cross-Origin Resource Sharing for: Express REST API, Socket.IO connections. Required for Agent Dashboard frontend to communicate with backend. Configuration is loaded from runtimeEnv.js based on APP_ENV."

---

## Configuration Loading

**Code Path:** Lines 15-26 in `cors.js`

**Code:**
```javascript
import config from './runtimeEnv.js';

const allowedOrigins = config.cors.allowedOrigins;

console.log(
  `[CORS] AppEnv=${config.appEnv} | Allowed origins:`,
  allowedOrigins.length > 0 ? allowedOrigins : 'NONE - will block all origins with origin header'
);
```

**Current Behavior:**
- Imports `config.cors.allowedOrigins` from `runtimeEnv.js`
- Logs allowed origins on startup
- If empty array, logs warning

---

## Environment Variable Parsing

**Code Path:** Lines 311-319 in `runtimeEnv.js`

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

**Current Behavior:**
- Reads `ALLOWED_ORIGINS_DEV` or `ALLOWED_ORIGINS_PROD` based on `APP_ENV`
- Splits by comma
- Trims whitespace from each origin
- Filters empty strings

**Example:**
```
ALLOWED_ORIGINS_DEV=http://localhost:3000, http://localhost:3001,http://127.0.0.1:3000
```
Results in: `['http://localhost:3000', 'http://localhost:3001', 'http://127.0.0.1:3000']`

---

## Express CORS Configuration

**Code Path:** Lines 29-56 in `cors.js`

### Origin Validation Function

**Code:**
```javascript
export const corsOptions = {
  origin(origin, callback) {
    // Allow tools like Postman or curl (no Origin header)
    if (!origin) {
      console.log('[CORS] No origin header, allowing request');
      return callback(null, true);
    }

    if (allowedOrigins.includes(origin)) {
      console.log('[CORS] Allowed origin:', origin);
      return callback(null, true);
    }

    console.warn('[CORS] Blocked origin:', origin);
    return callback(new Error('Not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: false,
};
```

**Current Behavior:**
1. **No origin header** (e.g., Postman, curl, server-to-server) → Allowed
2. **Origin in allowlist** → Allowed
3. **Origin not in allowlist** → Blocked with error

**Logging:**
- Allowed requests logged to console
- Blocked requests logged as warnings

### Allowed Methods

**Current Value:** `['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']`

### Allowed Headers

**Current Value:** `['Content-Type', 'Authorization']`

### Credentials

**Current Value:** `false`

**Implication:** No cookies or auth headers in cross-origin requests

---

## Express CORS Middleware

**Code Path:** Line 56 in `cors.js`

**Code:**
```javascript
export const corsMiddleware = cors(corsOptions);
```

**Usage in `app.js`:**
```javascript
import { corsMiddleware } from './config/cors.js';
app.use(corsMiddleware);
```

**Current Behavior:** Applied globally to all Express routes.

---

## Socket.IO CORS Configuration

**Code Path:** Lines 58-66 in `cors.js`

**Code:**
```javascript
export const socketCorsConfig = {
  origin: allowedOrigins.length > 0 ? allowedOrigins : false,
  methods: ['GET', 'POST'],
  credentials: false,
};
```

**Current Behavior:**
- If `allowedOrigins` not empty → use allowlist
- If `allowedOrigins` empty → `origin: false` (block all origins)

**Difference from Express:** Socket.IO does not allow requests without origin header. Express CORS allows them.

---

## Production Localhost Guard

**Code Path:** Lines 400-423 in `runtimeEnv.js`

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
- Only runs if `APP_ENV=production` and `CORS_ENFORCEMENT=true`
- Searches for `'localhost'` or `'127.0.0.1'` in origin strings
- Exits with code 1 if found
- Lists all problematic origins in error

**Bypass:** Set `CORS_ENFORCEMENT=false` (not recommended per error message)

---

## CORS Configuration Export

**Code Path:** Lines 68-73 in `cors.js`

**Code:**
```javascript
export default {
  allowedOrigins,
  corsOptions,
  corsMiddleware,
  socketCorsConfig,
};
```

**Current Usage:**
- `corsMiddleware` → imported by `app.js`
- `socketCorsConfig` → imported by `socket.service.js` for Socket.IO server

---

## Empty Allowlist Behavior

### Express CORS

**Current Behavior:** If `allowedOrigins=[]`:
- Requests **with** origin header → blocked
- Requests **without** origin header (Postman, curl) → allowed

**Code:**
```javascript
if (!origin) {
  return callback(null, true);
}
// If no origins in allowlist, all origins with header blocked
```

### Socket.IO CORS

**Current Behavior:** If `allowedOrigins=[]`:
- `origin: false` → blocks all Socket.IO connections

**Code:**
```javascript
origin: allowedOrigins.length > 0 ? allowedOrigins : false,
```

---

## CORS Variables Summary

| Variable | Environment | Default | Purpose |
|----------|-------------|---------|---------|
| `ALLOWED_ORIGINS_DEV` | Development | `''` (empty) | Comma-separated origins for dev |
| `ALLOWED_ORIGINS_PROD` | Production | `''` (empty) | Comma-separated origins for prod |
| `CORS_ENFORCEMENT` | Both | `true` | Enable localhost check in prod |

---

## Origin Format

**Required Format:** Full origin including protocol and port

**Valid Examples:**
- `http://localhost:3000`
- `https://panel.partscanner.co.il`
- `https://dashboard.example.com:8443`

**Invalid Examples:**
- `localhost:3000` (missing protocol)
- `https://panel.partscanner.co.il/` (trailing slash not part of origin)
- `*.partscanner.co.il` (wildcards not supported)

**Current Behavior:** Exact string matching only. No wildcard support.

---

## CORS Logging

### Startup Logging

**Code:**
```javascript
console.log(
  `[CORS] AppEnv=${config.appEnv} | Allowed origins:`,
  allowedOrigins.length > 0 ? allowedOrigins : 'NONE - will block all origins with origin header'
);
```

**Example Output:**
```
[CORS] AppEnv=development | Allowed origins: ['http://localhost:3000', 'http://localhost:3001']
```

or

```
[CORS] AppEnv=production | Allowed origins: NONE - will block all origins with origin header
```

### Per-Request Logging

**Code:**
```javascript
if (!origin) {
  console.log('[CORS] No origin header, allowing request');
  return callback(null, true);
}

if (allowedOrigins.includes(origin)) {
  console.log('[CORS] Allowed origin:', origin);
  return callback(null, true);
}

console.warn('[CORS] Blocked origin:', origin);
return callback(new Error('Not allowed by CORS'));
```

**Example Logs:**
```
[CORS] No origin header, allowing request
[CORS] Allowed origin: http://localhost:3000
[CORS] Blocked origin: http://malicious-site.com
```

---

## Related Configuration

### Boot Banner

**Code Path:** Line 823 in `runtimeEnv.js`

**Code:**
```javascript
console.log(`║  CORS:       ${String(config.cors.allowedOrigins.length) + ' origin(s)'.padEnd(43)}║`);
```

**Example Output:**
```
║  CORS:       2 origin(s)
```

### Health Endpoint

**Code Path:** Lines 846, 897-899 in `runtimeEnv.js`

**Code:**
```javascript
// /health/env response
corsOriginsCount: config.cors.allowedOrigins.length,

// env:print script output
cors: {
  originsCount: config.cors.allowedOrigins.length,
  origins: config.cors.allowedOrigins,
}
```

---

## Common CORS Issues

### Issue: Agent Dashboard Can't Connect

**Symptom:** Browser console shows CORS error

**Possible Causes:**
1. Origin not in `ALLOWED_ORIGINS_*` list
2. Origin format incorrect (missing `http://` or `https://`)
3. Port mismatch (e.g., allowlist has `:3000`, browser uses `:3001`)

**Debugging:** Check startup logs for `[CORS]` messages and per-request logs for blocked origins

### Issue: Postman Works, Browser Doesn't

**Current Behavior:** Expected

**Reason:** Postman doesn't send `Origin` header, so bypasses CORS check. Browser sends `Origin` header, which must be in allowlist.

### Issue: Production Refuses to Start

**Symptom:** "CORS misconfiguration: localhost in production" error

**Cause:** `ALLOWED_ORIGINS_PROD` contains `localhost` or `127.0.0.1`

**Fix:** Remove localhost origins from production allowlist

---

## Socket.IO Specific Behavior

**Key Difference:** Socket.IO CORS does not allow missing origin header

**Code:**
```javascript
origin: allowedOrigins.length > 0 ? allowedOrigins : false,
```

**Implication:**
- If `allowedOrigins=[]`, all Socket.IO connections blocked
- Express REST API still works for non-browser clients (Postman, curl)
- Browser-based Socket.IO clients always send `Origin` header

---

## CORS and Authentication

**Current Value:** `credentials: false`

**Implication:**
- Cookies and browser credentials not sent with cross-origin requests
- `Authorization` header can still be used (explicitly listed in `allowedHeaders`)

**Current Pattern:** JWT in `Authorization: Bearer <token>` header

