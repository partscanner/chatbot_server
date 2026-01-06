# Security — Summary

---

## Topic Overview

Complete documentation of security mechanisms present (and absent) in the backend. Describes what protections exist, where they apply, and what gaps are documented.

This is a factual security surface documentation, not a security audit or threat model.

---

## Files

**Overview:**
- `overview.md` — Security mechanisms summary and navigation

**Authentication:**
- `authentication-and-jwt.md` — JWT generation, verification, lifecycle, and limitations

**Authorization:**
- `authorization-and-protected-routes.md` — Protected vs public routes, authorization model

**Webhook Protection:**
- `webhook-security.md` — Webhook validation (Meta, Twilio, Studio)

**Rate Limiting:**
- `rate-limiting.md` — Studio and admin rate limiting configuration

**Environment Safety:**
- `environment-safety.md` — SAFE_SEND, APP_ENV guards, CORS (references Topic 4)

**Open Questions:**
- `notes.md` — 21 documented security gaps and uncertainties

---

## Security Mechanisms Present

### Authentication

**JWT (Agent API and Socket.IO):**
- HS256 signed tokens
- Environment-specific secrets
- Expiration-based lifecycle
- Database lookup on every request
- `isActive` flag enforcement

**Admin Token:**
- Simple token comparison
- Optional (dev-only warning if not set)
- Used for report generation endpoints

**Studio Secret:**
- Shared secret validation
- Optional (dev-only warning if not set)
- Header-based (`X-Studio-Secret`)

### Authorization

**Model:** Authentication-based only (authenticated or not)

**No role-based authorization:** `role` field exists but not used

**Protected routes:**
- All `/agent/*` routes (JWT required)
- `GET /auth/me` (JWT required)
- Socket.IO connections (JWT required)
- `/admin/reports/*` (admin token required if configured)

**Public routes:**
- Webhook endpoints
- `/auth/login`
- Health checks

### Webhook Validation

**Meta:**
- GET verification: Token validation (optional config)
- POST validation: Not implemented

**Twilio:**
- GET verification: No validation (returns 200)
- POST validation: Not implemented (documented gap)

**Studio:**
- Shared secret validation (optional)
- Rate limiting (60/min per IP)

### Rate Limiting

**Studio webhook:** 60 requests/minute per IP

**Admin reports:** 60 requests/hour per token or IP

**Other endpoints:** No rate limiting

### Environment Safety

**SAFE_SEND:** Prevents message sending in dev/test

**APP_ENV:** Required explicit environment declaration

**CORS:** Environment-specific origin restrictions

**Fail-fast:** Required secrets validated at startup

---

## Security Mechanisms Not Present

### Not Implemented (Documented)

**Webhook security:**
- Twilio signature validation (POST requests)
- Meta signature validation (POST requests)
- Webhook replay protection
- IP whitelisting

**Token management:**
- Token revocation
- Token refresh
- Token blacklist

**Authorization:**
- Role-based permissions
- Per-resource permissions
- Audit logging

**Rate limiting:**
- Login endpoint rate limiting
- Agent API rate limiting
- Redis-backed shared rate limiting

**Account management:**
- Password reset endpoint
- Agent self-registration

---

## Security By Endpoint Type

### Webhook Endpoints (Public)

**Security mechanisms:**
- Studio webhook: Optional secret + rate limiting
- Meta webhook GET: Token validation
- Meta webhook POST: None
- Twilio webhook: None

**Protection status:**
- Studio: Protected if secret configured
- Meta POST: No validation (any source can POST)
- Twilio: No validation (any source can POST)

### Agent API (Protected)

**Security mechanisms:**
- JWT authentication required
- No authorization beyond authentication
- No rate limiting

**Limitations:**
- No token revocation
- No per-operation permissions
- All authenticated agents have same access

### Admin API (Protected)

**Security mechanisms:**
- Simple token authentication (optional)
- Rate limiting (60/hour per token/IP)
- Security headers (`X-Content-Type-Options`, `Cache-Control`)

**Limitations:**
- Token-based only (no user identity)
- Optional (unprotected if not configured)

### Socket.IO (Protected)

**Security mechanisms:**
- JWT authentication at connection
- Same auth as REST API
- No per-event authorization

**Limitations:**
- Connection-level auth only
- No re-authentication during long sessions

---

## Configuration-Dependent Security

**Optional protections (only active when configured):**

| Protection | Environment Variable | Behavior if Not Set |
|------------|---------------------|---------------------|
| Studio secret | `STUDIO_WEBHOOK_SECRET` | Allow all (log warning) |
| Admin token | `ADMIN_API_TOKEN` | Allow all (log warning) |
| Meta verify token | `META_VERIFY_TOKEN` | Behavior not verified in code |

**Required protections (fail-fast if not configured):**

| Protection | Environment Variable | Behavior if Not Set |
|------------|---------------------|---------------------|
| JWT secret | `JWT_SECRET_DEV`/`JWT_SECRET_PROD` | Startup failure |
| Database | `MONGO_URI_DEV`/`MONGO_URI_PROD` | Startup failure |
| Environment | `APP_ENV` | Startup failure |

---

## Security Surface by Flow

### Customer → Backend (Webhooks)

**Entry points:**
- `/whatsapp/webhook` (Meta or Twilio)
- `/studio/bot-webhook` (Studio)

**Protection:**
- Meta/Twilio: None (signature validation not implemented)
- Studio: Optional secret + rate limiting

**Consequence if validation missing:** Any source can POST to webhook endpoint

### Agent → Backend (Dashboard)

**Entry points:**
- `/auth/login` (public)
- `/agent/*` (protected)
- `/auth/me` (protected)
- Socket.IO (protected)

**Protection:**
- JWT authentication
- Database lookup per request
- `isActive` enforcement

**Unimplemented:** Token revocation, role-based permissions, rate limiting

### Backend → Customer (Outbound)

**Protection:**
- SAFE_SEND mode (prevents accidental send)
- Environment-specific provider credentials

**Unimplemented:** Request signing

### Admin → Backend (Reports)

**Entry points:**
- `/admin/reports/*`

**Protection:**
- Optional simple token
- Rate limiting

**Unimplemented:** Required authentication, user identity tracking

---

## Documented Unimplemented Features

**21 documented uncertainties and unimplemented features in `notes.md`:**

**Not implemented:**
- Twilio webhook signature validation
- Meta webhook signature validation
- Token revocation

**Missing features:**
- Token refresh
- Role-based authorization
- Password reset
- Agent registration

**Unclear behaviors:**
- Meta verify token optional behavior
- Timing-safe comparison necessity
- Rate limiting sufficiency

---

## Security Validation at Startup

**Validated and fail-fast:**
- `APP_ENV` presence and value
- JWT secret presence and length (≥32 chars)
- MongoDB connection
- Redis connection (worker only)

**Validated with warning:**
- Studio webhook secret (optional)
- Admin API token (optional)

**Not validated:**
- CORS origins (used as-is)
- Rate limit values (hardcoded)
- Provider credentials (used at runtime, fail on send)

---

## Cross-Topic Security Documentation

**Topic 3 (Runtime & Entry Points):**
- Startup validation
- Fail-fast behavior
- Graceful shutdown

**Topic 4 (Environment Configuration):**
- Complete environment variable documentation
- CORS configuration details
- SAFE_SEND mode details
- APP_ENV guards

**Topic 5 (Webhooks & Inbound Flow):**
- Webhook processing flow
- Malformed JSON handling
- Provider-specific parsing
- Documents Twilio signature gap

**Topic 8 (Agent API):**
- Complete authentication flow
- Protected endpoints
- JWT token lifecycle
- Documents token revocation gap

**Topic 9 (Socket.IO):**
- Socket authentication
- Connection-level security
- Real-time event security

---

## Security Documentation Scope

**Documented in this topic:**
- What security mechanisms exist
- Where they apply
- What is not implemented
- Configuration requirements

**Not in this topic:**
- Security recommendations
- Threat modeling
- Mitigation strategies
- Implementation roadmap

---

## Usage

For developers needing to understand:
- How to authenticate as agent
- Which routes require authentication
- What webhook validations exist
- Where unimplemented features are documented
- How environment safety works

For security review:
- Complete list of authenticated vs public endpoints
- Documented unimplemented features and missing validations
- Configuration-dependent security mechanisms
- Cross-references to detailed topic documentation

