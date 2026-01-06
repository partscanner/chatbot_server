# Environment Configuration — Overview

**Last Updated:** January 5, 2026

---

## What Environment Configuration Does

**File:** `src/config/runtimeEnv.js`  
**Loaded:** Module scope (before any other code runs)

**Current Behavior:**
- Validates `APP_ENV` value (development | production)
- Enforces `APP_ENV`/`NODE_ENV` consistency
- Resolves per-environment variables (`*_DEV` vs `*_PROD`)
- Validates required secrets exist
- Enforces database naming conventions
- Validates CORS for production
- Configures SAFE_SEND messaging guards
- Exits with code 1 if configuration invalid

**Code Comment (runtimeEnv.js lines 1-27):**
"Centralized configuration module that: Validates APP_ENV, Validates APP_ENV/NODE_ENV consistency, Resolves per-environment variables, Enforces database naming conventions, Validates CORS for production safety, Configures SAFE_SEND messaging guards, Fails fast with clear errors if required vars are missing, Never exposes secrets in logs or error messages."

---

## Configuration Loading Sequence

### 1. Load `.env` File
**Code Path:** `dotenv.config()` (line 38)

```
project-root/
└── .env  ← loaded from here
```

### 2. Validate APP_ENV
**Code Path:** Lines 120-136

**Required:** `APP_ENV` must be set to `development` or `production`

**On Missing:** Logs fatal error box, exits with code 1

**On Invalid:** Logs fatal error box, exits with code 1

### 3. Validate APP_ENV/NODE_ENV Consistency
**Code Path:** Lines 144-171

**Guards:**
- If `APP_ENV=production` → `NODE_ENV` must be `production`
- If `APP_ENV=development` → `NODE_ENV` must NOT be `production`

**On Mismatch:** Logs fatal error box, exits with code 1

### 4. Resolve Per-Environment Variables
**Code Path:** Lines 183-196 (`getEnvVar()` function)

**Pattern:** Based on `APP_ENV`:
- `development` → uses `*_DEV` variables
- `production` → uses `*_PROD` variables

### 5. Validate Required Variables
**Code Path:** Lines 214-350

**Current Behavior:** Collects all missing required variables, reports all at once, exits with code 1

### 6. Validate Database Name
**Code Path:** Lines 353-398

**Current Behavior:** Checks database name ends with correct suffix (`_dev` or `_prod`)

**On Mismatch:** Logs fatal error box, exits with code 1

### 7. Validate CORS
**Code Path:** Lines 400-423

**Current Behavior:** Blocks localhost origins in production

**On Localhost in PROD:** Logs fatal error box, exits with code 1

### 8. Export Configuration
**Code Path:** Lines 657-802

**Current Behavior:** Exports single `config` object with all resolved values

---

## Configuration Categories

### Required Secrets (Provider-Specific)
- **Both providers:** MongoDB URI, JWT secret
- **Meta provider:** Phone number ID, access token
- **Twilio provider:** Account SID, auth token, WhatsApp number

### Optional Secrets
- Admin API token
- Studio webhook secret
- SMTP credentials
- Google API key

### Feature Flags
- `SAFE_SEND` - Messaging guard (default: ON in dev, OFF in prod)
- `AUTO_LINKS_ASYNC_ENABLED_*` - Async job processing (default: ON in dev, OFF in prod)
- `N8N_ENABLED_*` - n8n integration (default: OFF both envs)
- `GOV_API_ENABLED` - Government API (default: ON)

### Validation Guards
- `DB_NAME_ENFORCEMENT` - Database name suffix check (default: ON)
- `CORS_ENFORCEMENT` - CORS localhost check (default: ON)

---

## Fail-Fast Philosophy

**Code Comment (runtimeEnv.js line 11):**
"Fails fast with clear errors if required vars are missing"

**Current Behavior:**
- Missing required variable → exit code 1
- Invalid `APP_ENV` → exit code 1
- `APP_ENV`/`NODE_ENV` mismatch → exit code 1
- Wrong database name suffix → exit code 1
- Localhost in production CORS → exit code 1
- n8n enabled but URL missing → exit code 1
- Auto-links enabled but Redis missing → exit code 1

**Pattern:** Process refuses to start rather than run with invalid configuration.

---

## Backward Compatibility Layer

**File:** `src/config/env.js`

**Code Comment (env.js lines 1-16):**
"Re-exports configuration from runtimeEnv.js for backward compatibility. All new code should import directly from './runtimeEnv.js'."

**Current Behavior:** Both import paths work identically:
```javascript
import config from './config/env.js';        // Old
import config from './config/runtimeEnv.js'; // New
```

---

## Secret Redaction

**Functions:** `redact()` (line 49), `redactPhone()` (line 60)

**Current Behavior:**
- Boot banner redacts all secrets
- Health endpoints redact all secrets
- Logs redact phone numbers and tokens

**Pattern:**
- Short values (<= 4 chars): `***`
- Longer values: First 2 chars + `***` + last 2 chars

---

## Files in This Topic

- **`app-env-and-guards.md`** — APP_ENV validation, NODE_ENV consistency, database name guards
- **`variable-resolution.md`** — How `*_DEV`/`*_PROD` variable selection works
- **`safe-send-mode.md`** — SAFE_SEND configuration and recipient blocking
- **`feature-flags.md`** — Feature flags, their defaults, and validation
- **`cors-configuration.md`** — CORS setup and production guards
- **`notes.md`** — Open questions

---

## What This Topic Does NOT Cover

**Deferred to other topics:**
- Messaging provider implementation → Topic 2 (Architecture)
- Provider selection usage → Topic 5 (Webhooks)
- Database schemas → Topic 12 (Data Models)
- Security mechanisms broadly → Topic 13 (Security)
- Deployment procedures → Topic 15 (Operations)

This topic covers **only environment configuration loading and validation**, not how configuration is used.

---

## Related Topics

- **Topic 3 (Runtime & Entry Points)** — When config loads during startup
- **Topic 13 (Security)** — How secrets are protected
- **Topic 15 (Operations)** — How to set environment variables in deployment

