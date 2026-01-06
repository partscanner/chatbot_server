# Topic 4: Environment Configuration — Summary

**Documentation Created:** January 5, 2026  
**Code Version:** Current as of documentation date

---

## Files Created

**Folder:** `documentation/environment-configuration/`

**8 documentation files:**

1. **`overview.md`** — High-level what config does, loading sequence, configuration categories, fail-fast philosophy
2. **`app-env-and-guards.md`** — APP_ENV validation, APP_ENV/NODE_ENV consistency, database name guards, CORS production guard, provider-specific validation, batch error reporting
3. **`variable-resolution.md`** — Per-environment variable pattern, naming conventions, variable types, special resolution cases, configuration object structure
4. **`safe-send-mode.md`** — SAFE_SEND configuration, recipient allowlist, enforcement function, message logging
5. **`feature-flags.md`** — AUTO_LINKS_ASYNC_ENABLED, N8N_ENABLED, GOV_API_ENABLED, SAFE_SEND, enforcement flags, boolean parsing patterns
6. **`cors-configuration.md`** — CORS loading, Express CORS, Socket.IO CORS, production localhost guard, origin format
7. **`notes.md`** — 23 open questions about config patterns
8. **`SUMMARY.md`** — Documentation overview and key findings

---

## What Was Documented

### Configuration Loading (overview.md)

**Covered:**
- `.env` file loading at module scope
- 8-step validation sequence (APP_ENV → NODE_ENV consistency → variable resolution → required vars → DB name → CORS → export)
- Fail-fast philosophy (exit code 1 on any validation failure)
- Configuration categories (required secrets, optional secrets, feature flags, validation guards)
- Secret redaction patterns
- Backward compatibility layer (`env.js` vs `runtimeEnv.js`)

### Environment Guards (app-env-and-guards.md)

**Covered:**
- `APP_ENV` required validation (must be `development` or `production`)
- `APP_ENV`/`NODE_ENV` consistency enforcement (production requires production, dev blocks production)
- Database name suffix validation (`_dev` vs `_prod`)
- CORS localhost detection in production
- Provider-specific required variable validation (Meta vs Twilio)
- Batch error reporting (all missing vars at once)
- Fatal error helper function
- 10 guard conditions that cause exit code 1

### Variable Resolution (variable-resolution.md)

**Covered:**
- `getEnvVar()` function (selects `*_DEV` or `*_PROD` based on `APP_ENV`)
- Naming convention (`VARIABLE_NAME_DEV` / `VARIABLE_NAME_PROD`)
- Optional variables with defaults (`optionalEnvVar()`)
- Shared variables (no per-environment split)
- 5 variable types (required secrets, optional secrets, feature flags, CORS, numeric)
- Special resolution cases (SAFE_SEND default, LOG_LEVEL default, API_BASE_PATH normalization)
- Recipient allowlist resolution (comma-separated parsing, digit normalization, TEST_WHATSAPP_TO auto-add)
- Configuration object structure (grouped by purpose)
- No override hierarchy (single source per environment, no fallback)

### SAFE_SEND Mode (safe-send-mode.md)

**Covered:**
- SAFE_SEND enable/disable logic (default ON in dev, OFF in prod)
- Recipient allowlist parsing (comma-separated, digit normalization)
- Automatic test recipient addition (`TEST_WHATSAPP_TO`)
- Enforcement function `checkRecipientAllowed()`
- Message logging function `logMessagingSend()`
- Boot banner display
- Use cases (development testing, production, production testing)
- Phone number normalization pattern

### Feature Flags (feature-flags.md)

**Covered:**
- `AUTO_LINKS_ASYNC_ENABLED` (default ON in dev, OFF in prod, requires Redis URL)
- `N8N_ENABLED` (default OFF both envs, requires webhook URL)
- `GOV_API_ENABLED` (default ON both envs)
- `SAFE_SEND` (default ON in dev, OFF in prod)
- `DB_NAME_ENFORCEMENT` (default ON both envs)
- `CORS_ENFORCEMENT` (default ON both envs)
- `MESSAGING_PROVIDER` (default `'meta'`, selects implementation)
- 3 boolean parsing patterns (explicit true required, enabled unless false, environment-specific default)
- Conditional configuration loading (only validates secrets for enabled features)
- n8n test webhook guard (blocks `/webhook-test/` URLs unless explicitly allowed)

### CORS Configuration (cors-configuration.md)

**Covered:**
- CORS loading from `runtimeEnv.js` via `cors.js`
- Environment variable parsing (comma-separated origins)
- Express CORS configuration (origin validation, allowed methods/headers, credentials)
- Socket.IO CORS configuration (uses same allowlist)
- Production localhost guard (exit if localhost in PROD allowlist)
- Empty allowlist behavior (Express allows non-browser, Socket.IO blocks all)
- Origin format requirements (full origin with protocol and port)
- CORS logging (startup and per-request)
- Common CORS issues (dashboard can't connect, Postman works but browser doesn't)
- Socket.IO specific behavior (doesn't allow missing origin header)

---

## Key Findings

### 1. Fail-Fast Configuration Philosophy

**Every validation failure exits with code 1.** No partial startup, no runtime errors from missing config.

**Validated at boot:**
- `APP_ENV` set and valid
- `APP_ENV`/`NODE_ENV` consistency
- Required variables present
- Database name matches environment
- CORS no localhost in production
- Redis URL present if async enabled
- n8n webhook URL present if enabled
- Panel URL present if async in production

### 2. Per-Environment Variable Pattern

**Core Pattern:** `*_DEV` and `*_PROD` suffixes selected by `APP_ENV`

**Implementation:** `getEnvVar()` function returns correct variable based on environment

**Coverage:** 17 variable pairs use this pattern (MongoDB URI, JWT secret, provider secrets, Redis URL, n8n config, allowed origins, etc.)

**Exceptions:** Shared variables like `PORT`, `GOV_API_ENABLED`, `SMTP_*` don't use pattern

### 3. Environment-Specific Feature Flag Defaults

**Two flags have environment-specific defaults:**
- `SAFE_SEND` — ON in dev, OFF in prod
- `AUTO_LINKS_ASYNC_ENABLED` — ON in dev, OFF in prod

**Rationale:** Development needs safety guards, production needs performance

**Override:** Both can be explicitly set to `'true'` or `'false'`

### 4. SAFE_SEND Design

**Purpose:** Block messages to non-allowlisted recipients

**Default Behavior:**
- Development: Enabled (prevents accidental customer messages)
- Production: Disabled (allows all customers)

**Enforcement:** `checkRecipientAllowed()` function returns `{allowed, reason}` object

**Logging:** `logMessagingSend()` logs all send attempts with redacted phone numbers

**Allowlist:** Comma-separated phone numbers, normalized to digits only, includes `TEST_WHATSAPP_TO`

### 5. CORS Production Guard

**Purpose:** Prevent localhost origins in production

**Implementation:** At boot, scans `ALLOWED_ORIGINS_PROD` for `'localhost'` or `'127.0.0.1'`

**Action:** Exits with code 1 if found

**Bypass:** `CORS_ENFORCEMENT=false` (not recommended)

**Socket.IO Behavior:** If allowlist empty, blocks all Socket.IO connections (unlike Express)

### 6. Two Config Files

**Files:**
- `src/config/env.js` — Backward compatibility layer
- `src/config/runtimeEnv.js` — Actual implementation

**Relationship:** `env.js` re-exports everything from `runtimeEnv.js`

**Status:** Migration in progress (per comment: "All new code should import directly from './runtimeEnv.js'")

### 7. Provider-Specific Validation

**Code Pattern:** Only validates secrets for selected provider

**Meta Provider:**
- Requires: `WHATSAPP_PHONE_NUMBER_ID_*`, `WHATSAPP_ACCESS_TOKEN_*`
- Optional: `META_VERIFY_TOKEN_*`

**Twilio Provider:**
- Requires: `TWILIO_ACCOUNT_SID_*`, `TWILIO_AUTH_TOKEN_*`, `TWILIO_WHATSAPP_NUMBER_*`

**Selection:** `MESSAGING_PROVIDER` (default `'meta'`)

### 8. Batch Error Reporting

**Pattern:** Collect all validation errors, report at once

**Implementation:** `validationErrors` array populated during validation, reported before exit

**Benefit:** Developers see all missing variables in one run, not one at a time

**Output:** Formatted error box with all missing variables and descriptions

### 9. n8n Test Webhook Guard

**Purpose:** Prevent production use of n8n test webhooks

**Detection:** Checks if URL contains `/webhook-test/`

**Action:** Exits with code 1 unless `N8N_USE_TEST_WEBHOOK=true`

**Rationale:** Test webhooks return 404 unless "Listen for test event" active in n8n UI

### 10. Redis Validation Limited to Auto-Links

**Current Behavior:** Redis URL only required if `AUTO_LINKS_ASYNC_ENABLED=true`

**Observation:** `startDomainEventSubscriber()` also uses Redis (per Topic 3)

**Question:** Whether Redis actually optional (documented in notes.md)

---

## Open Questions (23 Total)

**Documented in `notes.md`:**

**Configuration Patterns:**
1. Two config files (`env.js` vs `runtimeEnv.js`) — migration status unclear
2. `NODE_ENV` has default, `APP_ENV` doesn't — intentional difference?
3. `REPORT_EMAIL_TO` and `GOOGLE_API_KEY` have 3 name variants — legacy?
4. `SMTP_*` comment says "can be shared or split; we support both" — not implemented
5. `LOG_LEVEL` invalid value falls back instead of fail-fast — intentional?

**Variable Usage:**
6. `PANEL_BASE_URL` "omitted from messages" logic location not found
7. `TEST_WHATSAPP_TO` vs `WHATSAPP_RECIPIENT_ALLOWLIST` — why both?
8. `checkRecipientAllowed()` call sites not documented
9. `logMessagingSend()` usage coverage unclear
10. `META_VERIFY_TOKEN` optional — when required?

**Validation Logic:**
11. `getDbNameFromUri()` fallback regex — when does it execute?
12. JWT secret "min 32 chars" comment but no enforcement
13. Redis validation for auto-links only — what about event subscriber?
14. Boot banner shows Redis only if async enabled — should it always show?

**Purpose Unclear:**
15. `DB_NAME_SUFFIX_*` customization — ever used?
16. `NOTIFY_CHANNELS` valid values not validated
17. `GOV_RESOURCE_ID_INACTIVE_WITH_DATA` purpose
18. `PR_LOOKUP_CONV` meaning
19. i18n rate/call limit variables stored as strings — where parsed?
20. `NO_ANSWER_HOURS` config vs job implementation match unclear

**Code History:**
21. "Phase 0", "Phase 1", "Phase 2", "Phase 3" comments — what do they mean?
22. n8n test webhook validation at boot — necessary?

**Duplication:**
23. `TEST_WHATSAPP_TO` usage beyond allowlist unclear

---

## Intentionally NOT Documented

**Deferred to other topics:**

- **Messaging provider implementation** → Topic 2 (Architecture)
- **Provider selection usage** → Topic 5 (Webhooks & Inbound Flow)
- **Database schemas** → Topic 12 (Data Models)
- **Security mechanisms broadly** → Topic 13 (Security)
- **Deployment procedures** → Topic 15 (Operations & Troubleshooting)
- **Where config functions are called** → Topics 5, 8, 10 (service-level usage)
- **n8n workflow details** → Topic 11 (External Integrations)
- **Auto-links implementation** → Topic 10 (Async Jobs & Auto-links)

---

## Code Quality Observations

### Strengths

**1. Comprehensive Validation**
- All critical configuration validated at boot
- Fail-fast prevents runtime errors
- Clear error messages with examples

**2. Secret Safety**
- Redaction functions prevent secret leakage
- Boot banner shows config without secrets
- Health endpoints redact sensitive data

**3. Environment Isolation**
- `APP_ENV`/`NODE_ENV` consistency enforced
- Database name suffix prevents wrong-env writes
- CORS localhost guard prevents production misconfiguration

**4. Developer Experience**
- Batch error reporting (see all issues at once)
- Detailed error messages with fix suggestions
- Comment-driven documentation in code

**5. Backward Compatibility**
- `env.js` maintains old import paths
- Gradual migration supported

### Areas of Uncertainty

**1. Partial Per-Environment Pattern**
- Some variables use `*_DEV`/`*_PROD`, others don't
- No clear rule for which pattern to use
- `SMTP_*` comment suggests flexibility but not implemented

**2. Validation Consistency**
- `APP_ENV` fails fast, `LOG_LEVEL` falls back
- JWT secret has length requirement in comment, not code
- Some flags require explicit `'true'`, others default `true`

**3. Redis Usage Clarity**
- Auto-links validates Redis
- Event subscriber uses Redis (per Topic 3)
- Boot banner only shows Redis if auto-links enabled

**4. Code History Markers**
- "Phase 0" through "Phase 3" comments
- Purpose unclear (historical? priority? release versions?)

---

## Verification Methods

**All documentation based on:**

1. **Direct code reading** — `src/config/runtimeEnv.js` (981 lines)
2. **Direct code reading** — `src/config/env.js` (31 lines)
3. **Direct code reading** — `src/config/cors.js` (74 lines)
4. **No assumptions** — Every behavior verified in code
5. **No speculation** — Uncertainties documented in notes.md

**Cross-references verified against:**
- Topic 3 (Runtime & Entry Points) — When config loads, startup sequence
- Project structure — File locations and relationships

---

## Lines of Code Documented

**Configuration Files:**
- `src/config/runtimeEnv.js` — 981 lines (100% covered)
- `src/config/env.js` — 31 lines (100% covered)
- `src/config/cors.js` — 74 lines (100% covered)

**Total:** 1,086 lines of configuration code documented

---

## Documentation Complete

Topic 4: Environment Configuration is now documented.

