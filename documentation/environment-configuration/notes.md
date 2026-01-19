# Environment Configuration — Notes and Open Questions

**Last Updated:** January 5, 2026

---

## Purpose of This File

This file lists factual uncertainties, inconsistencies, or unclear patterns found in the environment configuration code. No speculation, no recommendations, only observations.

---

## 1. Two Config Files: `env.js` vs `runtimeEnv.js`

**Observation:** Two config files exist with identical exports.

**Files:**
- `src/config/env.js` (backward compatibility layer)
- `src/config/runtimeEnv.js` (actual implementation)

**Code Comment (env.js lines 2-14):** "Re-exports configuration from runtimeEnv.js for backward compatibility. All new code should import directly from './runtimeEnv.js'. Migration path: Old: import config from './config/env.js'; New: import config from './config/runtimeEnv.js'."

**Question:** How many files still import from `env.js`? When was this migration started?

**Uncertainty:** Whether `env.js` can be removed or if it's still widely used.

---

## 2. `NODE_ENV` Default Value

**Code (runtimeEnv.js line 147):**
```javascript
const nodeEnv = process.env.NODE_ENV || 'development';
```

**Current Behavior:** If `NODE_ENV` not set, defaults to `'development'`.

**Question:** Is this default intentional or should `NODE_ENV` be required like `APP_ENV`?

**Observation:** `APP_ENV` is strictly required (exits if missing), but `NODE_ENV` has a default.

---

## 3. `PANEL_BASE_URL` Comment Says "CRITICAL"

**Code Comment (runtimeEnv.js lines 302-304):**
"CRITICAL: Never default to localhost - it will be sent to customers! If not configured, panel URLs will be omitted from messages (which is safe)."

**Current Behavior:** No default value (`null` if not set).

**Question:** Where is the "omitted from messages" logic implemented? Not found in `runtimeEnv.js`.

**Uncertainty:** How messages handle missing `panelBaseUrl`. Is this a service-level check?

---

## 4. `TEST_WHATSAPP_TO` vs `WHATSAPP_RECIPIENT_ALLOWLIST`

**Observation:** `TEST_WHATSAPP_TO` automatically added to `SAFE_SEND` allowlist.

**Code (runtimeEnv.js lines 443-449):**
```javascript
const testWhatsappTo = process.env.TEST_WHATSAPP_TO || '';
if (testWhatsappTo) {
  const normalized = testWhatsappTo.replace(/\D/g, '');
  if (normalized && !recipientAllowlist.includes(normalized)) {
    recipientAllowlist.push(normalized);
  }
}
```

**Question:** Why two separate variables for allowlist? Is `TEST_WHATSAPP_TO` legacy?

**Uncertainty:** Whether `TEST_WHATSAPP_TO` used elsewhere in codebase beyond allowlist.

---

## 5. `REPORT_EMAIL_TO` Variable Naming Inconsistency

**Code (runtimeEnv.js lines 322-326):**
```javascript
const reportEmailTo = optionalEnvVar(
  'REPORT_EMAIL_TO_DEV',
  'REPORT_EMAIL_TO_PROD',
  process.env.REPORT_EMAIL_TO || ''
);
```

**Observation:** Fallback to non-suffixed `REPORT_EMAIL_TO` variable.

**Question:** Why does this variable have three possible names? Is this legacy behavior?

**Pattern:** Only variable with `_DEV`/`_PROD` AND non-suffixed fallback.

---

## 6. `GOOGLE_API_KEY` Fallback Pattern

**Code (runtimeEnv.js lines 328-332):**
```javascript
const googleApiKey = optionalEnvVar(
  'GOOGLE_API_KEY_DEV',
  'GOOGLE_API_KEY_PROD',
  process.env.GOOGLE_API_KEY || ''
);
```

**Observation:** Same pattern as `REPORT_EMAIL_TO` — fallback to non-suffixed variable.

**Question:** Why these two variables have fallbacks but others don't?

**Uncertainty:** Whether this is intentional migration support or accidental duplication.

---

## 7. `SMTP_*` Variables Not Environment-Specific

**Code (runtimeEnv.js lines 484-488):**
```javascript
const smtpHost = process.env.SMTP_HOST || '';
const smtpPort = parseInt(process.env.SMTP_PORT || '587', 10);
const smtpSecure = process.env.SMTP_SECURE === 'true';
const smtpUser = process.env.SMTP_USER || null;
const smtpPass = process.env.SMTP_PASS || null;
```

**Code Comment (line 483):** "SMTP (can be shared or split; we support both)"

**Question:** What does "support both" mean? Can these also have `_DEV`/`_PROD` suffixes?

**Observation:** No code uses `SMTP_HOST_DEV` or `SMTP_HOST_PROD`. Comment suggests it's possible but not implemented.

---

## 8. `LOG_LEVEL` Validation with Fallback

**Code (runtimeEnv.js lines 455-456):**
```javascript
const logLevelRaw = process.env.LOG_LEVEL || (isDev ? 'debug' : 'info');
const logLevel = VALID_LOG_LEVELS.includes(logLevelRaw) ? logLevelRaw : 'info';
```

**Observation:** Double fallback:
1. If not set → `'debug'` (dev) or `'info'` (prod)
2. If invalid → `'info'`

**Question:** Should invalid `LOG_LEVEL` exit (like invalid `APP_ENV`) instead of silently falling back?

**Uncertainty:** Whether silent fallback intentional or should be fail-fast.

---

## 9. `DB_NAME_SUFFIX_*` Defaults

**Code (runtimeEnv.js lines 356-357):**
```javascript
const dbNameSuffixDev = process.env.DB_NAME_SUFFIX_DEV || '_dev';
const dbNameSuffixProd = process.env.DB_NAME_SUFFIX_PROD || '_prod';
```

**Observation:** Defaults hardcoded (`_dev`, `_prod`).

**Question:** Do any deployments actually customize these suffixes?

**Uncertainty:** Whether this configurability is used or over-engineering.

---

## 10. `getDbNameFromUri()` Fallback Regex

**Code (runtimeEnv.js lines 72-85):**
```javascript
export function getDbNameFromUri(uri) {
  if (!uri) return '(unknown)';
  try {
    const url = new URL(uri);
    const pathname = url.pathname;
    const dbName = pathname.replace(/^\//, '').split('?')[0];
    return dbName || '(default)';
  } catch {
    // Fallback: try regex extraction
    const match = uri.match(/\/([^/?]+)(\?|$)/);
    return match ? match[1] : '(unknown)';
  }
}
```

**Question:** When does `new URL()` fail but regex succeed? What URI format requires fallback?

**Observation:** Function handles both `mongodb://` and `mongodb+srv://` per comment (line 75).

**Uncertainty:** Whether fallback regex ever executes in practice.

---

## 11. `META_VERIFY_TOKEN` Optional for Meta Provider

**Code (runtimeEnv.js lines 259-263):**
```javascript
metaVerifyToken = optionalEnvVar(
  'META_VERIFY_TOKEN_DEV',
  'META_VERIFY_TOKEN_PROD',
  ''
) || '';
```

**Observation:** Meta provider selected, but verify token optional (not validated).

**Question:** When is verify token required? Is it only for webhook verification setup?

**Uncertainty:** Whether verify token optional in all cases or required for specific webhook flows.

---

## 12. Notification Channels Default

**Code (runtimeEnv.js lines 491-494):**
```javascript
const notifyChannels = (process.env.NOTIFY_CHANNELS || 'email')
  .split(',')
  .map((c) => c.trim())
  .filter(Boolean);
```

**Default:** `'email'`

**Question:** What other channels are valid? Code doesn't validate.

**Observation:** No `VALID_NOTIFY_CHANNELS` array like there is for `VALID_APP_ENVS`.

**Uncertainty:** Valid channel values and where they're enforced.

---

## 13. `GOV_RESOURCE_ID_INACTIVE_WITH_DATA` Purpose

**Code (runtimeEnv.js line 477):**
```javascript
const govResourceIdInactiveWithData = process.env.GOV_RESOURCE_ID_INACTIVE_WITH_DATA || null;
```

**Observation:** Second government resource ID, optional.

**Question:** What is "inactive with data"? When is this used instead of primary resource ID?

**Uncertainty:** Purpose and usage of secondary resource ID.

---

## 14. n8n Test Webhook Validation Timing

**Code (runtimeEnv.js lines 611-629):** Validates n8n webhook URL format at config load time.

**Observation:** Checks if URL contains `/webhook-test/` before any requests sent.

**Question:** Could this validation be done when n8n is actually called instead of at boot?

**Uncertainty:** Whether this fail-fast check over-constrains local testing.

---

## 15. Redis Validation for Auto-Links Only

**Code (runtimeEnv.js lines 541-553):** Redis URL only required if `AUTO_LINKS_ASYNC_ENABLED=true`.

**Observation:** No Redis validation if auto-links disabled.

**Question:** Are there other features that use Redis? How do they validate?

**Observation (from Topic 3):** `startDomainEventSubscriber()` uses Redis for pub/sub (line 16 in server.js).

**Uncertainty:** Whether Redis actually optional if event subscriber also needs it.

---

## 16. Phase Comments in `runtimeEnv.js`

**Observation:** Code has comments like "Phase 0", "Phase 1", "Phase 2", "Phase 3".

**Examples:**
- Line 14: "Phase 3 Additions"
- Line 144: "Phase 3: APP_ENV / NODE_ENV Integrity Guard"
- Line 302: "Phase 2: Panel Base URL"
- Line 524: "Phase 0: Redis Configuration"
- Line 580: "Phase 1: n8n Pre-Handoff Integration"

**Question:** What do these phases refer to? Development timeline? Feature releases?

**Uncertainty:** Whether phases meaningful for understanding or just historical markers.

---

## 17. `checkRecipientAllowed()` Not Used in Config

**Code (runtimeEnv.js lines 920-943):** Function exported but not called within `runtimeEnv.js`.

**Observation:** Function provided for use by services, not for validation at boot.

**Question:** Where is this function called? Which services use it?

**Uncertainty:** Coverage of SAFE_SEND enforcement across codebase.

---

## 18. `logMessagingSend()` Not Used in Config

**Code (runtimeEnv.js lines 945-978):** Function exported but not called within `runtimeEnv.js`.

**Observation:** Structured logging helper for messaging events.

**Question:** Where is this function called? Is it consistently used?

**Uncertainty:** Whether all message sends use this logger or if usage is partial.

---

## 19. JWT Secret Length Requirement

**Code Comment (runtimeEnv.js line 240):** "JWT signing secret (min 32 chars)"

**Observation:** Comment states "min 32 chars" but no validation enforces length.

**Question:** Should there be a minimum length check at boot?

**Uncertainty:** Whether short JWT secrets fail fast or are allowed.

---

## 20. Boot Banner Conditional Redis Display

**Code (runtimeEnv.js lines 828-831):**
```javascript
if (config.autoLinks.asyncEnabled) {
  console.log(`║  Redis:      ${(config.redis.url ? '✅ Connected' : '(not configured)').padEnd(52)}║`);
  console.log(`║  AsyncLinks: ${('ENABLED').padEnd(52)}║`);
}
```

**Observation:** Redis only shown in banner if async links enabled.

**Question:** If Redis used for event subscriber, should it always be shown?

**Reference:** Topic 3 documents event subscriber uses Redis (server.js line 16).

**Uncertainty:** Whether banner accurately represents all Redis usage.

---

## 21. `PR_LOOKUP_CONV` Variable Purpose

**Code (runtimeEnv.js line 513):**
```javascript
const prLookupConv = process.env.PR_LOOKUP_CONV === 'true';
```

**Observation:** Boolean flag in reports config.

**Question:** What does "PR_LOOKUP_CONV" mean? What does it control?

**Uncertainty:** Purpose and usage location.

---

## 22. i18n Configuration Variables

**Code (runtimeEnv.js lines 516-521):**
```javascript
const translateProvider = process.env.TRANSLATE_PROVIDER || 'none';
const translateCache = process.env.TRANSLATE_CACHE !== 'false';
const i18nMinDictHitRate = process.env.I18N_MIN_DICT_HIT_RATE || '0.50';
const i18nMaxFallbackRate = process.env.I18N_MAX_FALLBACK_RATE || '0.40';
const i18nProviderMaxCalls = process.env.I18N_PROVIDER_MAX_CALLS || '200';
```

**Observation:** Detailed i18n configuration with defaults.

**Question:** What values are valid for `TRANSLATE_PROVIDER` besides `'none'`?

**Observation:** Rate/call limit variables stored as strings, not parsed to numbers.

**Uncertainty:** Where these string values are parsed and used.

---

## 23. Workflow `NO_ANSWER_HOURS` Configuration

**Code (runtimeEnv.js lines 504-505):**
```javascript
const noAnswerHours = parseInt(process.env.NO_ANSWER_HOURS || '24', 10);
const noAnswerCheckIntervalMinutes = parseInt(process.env.NO_ANSWER_CHECK_INTERVAL_MINUTES || '10', 10);
```

**Observation:** Job timing configurable, defaults to 24 hours and 10-minute intervals.

**Reference:** Topic 3 documents `noAnswerJob` started in server.js (line 17).

**Question:** Is `NO_ANSWER_HOURS` respected by the actual job implementation?

**Uncertainty:** Whether job correctly uses config values or has its own logic.

---

## Deferred to Other Topics

**Not documented here:**
- Where `checkRecipientAllowed()` is called → Topic 5 (Webhooks) or Topic 8 (Agent API)
- Where `logMessagingSend()` is used → Topic 5 (Webhooks) or Topic 8 (Agent API)
- How panel URLs are omitted when missing → Topic 10 (Async Jobs)
- How notification channels are used → Topic 11 (External Integrations)
- Security implications of config choices → Topic 13 (Security)
- How to set env vars in deployment → Topic 15 (Operations)

