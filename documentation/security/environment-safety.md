# Security — Environment Safety

---

## Purpose

Environment-based safety mechanisms prevent misconfiguration and accidental production impacts. Most mechanisms documented in Topic 4 (Environment Configuration).

This file summarizes security-relevant aspects only.

---

## SAFE_SEND Mode

**Purpose:** Prevent messages from being sent to real customers in development/testing

**Configuration:** `SAFE_SEND` environment variable

**Values:**
- `true` — Messages logged but not sent to providers
- `false` — Messages sent normally
- Not set — Messages sent normally (fail-open design)

**Security implication:** Prevents accidental customer contact during development

**Documentation:** Complete behavior in Topic 4, `app-env-and-guards.md`

---

## APP_ENV Guard

**Purpose:** Ensure explicit environment declaration

**Values:** `development` or `production` (required)

**Validation:** Startup fails if not set or invalid

**Security relevance:**
- Forces developer awareness of environment
- Prevents accidental production deployment with dev config
- Used to select environment-specific secrets (JWT, database, etc.)

**Documentation:** Complete validation in Topic 4, `app-env-and-guards.md` and Topic 3, `startup-order-and-failures.md`

---

## CORS Configuration

**Purpose:** Control which origins can access API from browsers

**Implementation:** Environment-specific allowed origins

**Configuration:**
- Development: Multiple origins including localhost variants
- Production: Specific production frontend URLs only

**Credentials:** `credentials: false` (no cookies, but `Authorization` header allowed)

**Security implication:** Prevents unauthorized browser-based API access

**Documentation:** Complete CORS configuration in Topic 4, `cors-configuration.md`

**Code:** `src/config/cors.js`

---

## Fail-Fast Validations

**At startup, application exits if:**
- `APP_ENV` not set or invalid
- `JWT_SECRET` not configured or too short (< 32 chars)
- `MONGO_URI` not configured
- MongoDB connection fails
- Redis connection fails (worker only)

**Security relevance:**
- Prevents running with insecure configuration
- Forces explicit secret configuration
- Ensures database connectivity before accepting requests

**Documentation:** Complete fail-fast behavior in Topic 3, `startup-order-and-failures.md`

---

## Optional Security Warnings

**Logged at startup or first use if not configured:**
- `STUDIO_WEBHOOK_SECRET` not set → Studio endpoint unprotected
- `ADMIN_API_TOKEN` not set → Admin endpoints unprotected

**Behavior:** Logs warning but allows requests

**Security implication:** Permits development without secrets, requires explicit configuration for production

**Code:**
- `src/middleware/studioAuth.js` (lines 36-42)
- `src/middleware/adminAuth.js` (lines 24-29)

---

## Environment-Specific Secrets

**Pattern:** Separate secrets for dev and production

**Examples:**
- `JWT_SECRET_DEV` vs `JWT_SECRET_PROD`
- `MONGO_URI_DEV` vs `MONGO_URI_PROD`
- `REDIS_URI_DEV` vs `REDIS_URI_PROD`

**Selection:** Based on `APP_ENV` value

**Security benefit:** Production secrets never used in development

**Documentation:** Complete secret resolution in Topic 4, `variable-resolution.md`

---

## Database Isolation

**Enforced via configuration:**
- Development: Points to development MongoDB instance
- Production: Points to production MongoDB instance

**No code-level enforcement:** Isolation depends on correct environment variable configuration

**Consequence if misconfigured:** Wrong `APP_ENV` value with mismatched database URI could affect unintended environment

**Startup validation:** Fail-fast on missing configuration, explicit environment declaration required

---

## Redis Isolation

**Same pattern as MongoDB:**
- Environment-specific Redis URIs
- No code-level enforcement of isolation
- Depends on configuration correctness

**Used for:**
- BullMQ job queue
- Redis Pub/Sub events

**Security relevance:** Prevents cross-environment job or event pollution

---

## Provider Configuration

**WhatsApp providers:**
- Meta: `META_ACCESS_TOKEN_DEV` vs `META_ACCESS_TOKEN_PROD`
- Twilio: `TWILIO_ACCOUNT_SID_DEV` vs `TWILIO_ACCOUNT_SID_PROD`

**Isolation:** Separate provider accounts for dev and prod

**Security benefit:** Development cannot send messages using production provider credentials

**See:** SAFE_SEND provides additional layer for message sending

---

## Health Check Exposure

**Endpoints:**
- `GET /health` — Basic health check (public)
- `GET /healthz` — Kubernetes-style health check (public)
- `GET /health/env` — Environment configuration check (public)

**Information exposed:**
- Environment mode (dev/prod)
- Database connectivity status
- Redis connectivity status (worker)
- Configuration validation status

**Security consideration:** Public endpoints expose environment metadata

**No authentication on health checks:** By design for monitoring and orchestration

---

## Secret Logging Protection

**Observed behavior:**
- JWT secrets never logged
- Partial secret masking in some logs (last 4 characters only)

**Example (studioAuth.js lines 27-33):**
```javascript
console.log(`[StudioAuth] Expected secret ends with: ***${configuredSecret.slice(-4)}`);
```

**Not comprehensive:** Full secret protection not consistently enforced across all logging

---

## Production Guards

**SAFE_SEND default:** Messages sent (fail-open)

**No additional production-only validations:**
- No checks that prevent dev-like behavior in production
- Relies on correct environment variable configuration

**Runtime behavior:** Same code paths for dev and production, differentiated only by configuration

---

## Configuration Validation Summary

| Configuration | Required | Validated at Startup | Fail-Fast | Default Behavior |
|---------------|----------|----------------------|-----------|------------------|
| `APP_ENV` | Yes | Yes | Yes | N/A (no default) |
| `JWT_SECRET` | Yes | Yes | Yes | N/A (no default) |
| `MONGO_URI` | Yes | Yes (connection) | Yes | N/A (no default) |
| `REDIS_URI` | Worker only | Yes (connection) | Yes | N/A (no default) |
| `SAFE_SEND` | No | No | No | `false` (send messages) |
| `STUDIO_WEBHOOK_SECRET` | No | No | No | Allow all (log warning) |
| `ADMIN_API_TOKEN` | No | No | No | Allow all (log warning) |
| `CORS` origins | Yes | No | No | Configured per APP_ENV |

---

## Cross-References

**Complete documentation in other topics:**
- Topic 3 (Runtime & Entry Points) — Startup validation and fail-fast behavior
- Topic 4 (Environment Configuration) — Complete environment variable documentation, CORS, SAFE_SEND, APP_ENV guards
- Topic 4 `app-env-and-guards.md` — Runtime guards and safety mechanisms
- Topic 4 `cors-configuration.md` — Complete CORS configuration

