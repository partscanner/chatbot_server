# Security — Overview

---

## Purpose

This topic documents security mechanisms implemented in the backend. It describes what protections exist, where they apply, and what is not implemented.

This is factual documentation of current security implementation, not a threat model or security audit.

---

## Security Mechanisms Present

**Authentication:**
- JWT-based authentication for agent API and Socket.IO
- Shared secret authentication for Studio webhook (optional)
- Simple token authentication for admin reports (optional)

**Authorization:**
- Authentication-based access control (authenticated vs unauthenticated)
- No role-based authorization (role field exists but not used)

**Webhook Protection:**
- Meta webhook verification (token-based)
- Studio webhook secret validation (optional, shared secret)
- Twilio signature validation not implemented

**Rate Limiting:**
- Studio webhook: 60 requests/minute per IP
- Admin reports: 60 requests/hour per token or IP
- No rate limiting on other endpoints

**CORS:**
- Environment-specific configuration (documented in Topic 4)
- Dev vs production origins

**Environment Safety:**
- SAFE_SEND mode (documented in Topic 4)
- Fail-fast on misconfiguration (documented in Topic 3, Topic 4)

---

## Security Mechanisms Not Present

**Not implemented (documented gaps):**
- Twilio webhook signature validation (POST requests not validated)
- Token revocation or blacklist
- Token refresh mechanism
- Role-based access control (agent vs admin permissions)
- Request signing for outbound messages
- Password reset endpoint
- Agent registration endpoint

---

## Endpoint Categories

**Public Endpoints (no authentication):**
- `POST /whatsapp/webhook` — Provider webhooks (no signature validation for Twilio)
- `GET /whatsapp/webhook` — Provider verification (Meta token validation present)
- `POST /studio/bot-webhook` — Studio webhook (optional secret, rate limited)
- `POST /auth/login` — Agent login
- Health check endpoints

**Protected Endpoints (authentication required):**
- All `/agent/*` routes — JWT required
- `GET /auth/me` — JWT required
- Socket.IO connections — JWT required
- `/admin/reports/*` — Admin token required (optional)

---

## Documentation Organization

**Individual Security Topics:**
- `authentication-and-jwt.md` — JWT generation, verification, lifecycle
- `authorization-and-protected-routes.md` — Which routes protected, authorization model
- `webhook-security.md` — Webhook validation (what exists, what doesn't)
- `rate-limiting.md` — Where rate limiting applied and configuration
- `environment-safety.md` — Runtime guards and SAFE_SEND (references Topic 4)
- `notes.md` — Open questions and documented gaps

**Cross-references:**
- Topic 4 (Environment Configuration) — CORS, SAFE_SEND, environment guards
- Topic 5 (Webhooks) — Webhook flow and parsing
- Topic 8 (Agent API) — Protected routes and JWT usage
- Topic 9 (Socket.IO) — Socket authentication

---

## Security by Flow

**Inbound from Providers:**
- Meta: Token verification on GET (setup), no signature validation on POST
- Twilio: No signature validation (documented gap)

**Inbound from Studio:**
- Optional shared secret validation
- Rate limiting (60/min per IP)
- Malformed JSON handling (security through parsing)

**Agent Dashboard:**
- JWT authentication (REST and Socket.IO)
- Same token used for both HTTP and WebSocket
- No token refresh or revocation

**Admin Reports:**
- Optional simple token authentication
- Rate limiting (60/hour per token or IP)

---

## Configuration-Dependent Security

**Optional protections (only active if configured):**
- `STUDIO_WEBHOOK_SECRET` — Studio webhook auth (logs warning if not set)
- `ADMIN_API_TOKEN` — Admin reports auth (logs warning if not set)
- `META_VERIFY_TOKEN` — Meta webhook verification (validation behavior if not set unclear)

**Always active:**
- JWT authentication for agent routes (fails fast if JWT_SECRET not configured)
- Rate limiting on Studio webhook
- CORS enforcement

---

## Security Validation at Startup

**Fail-fast validations (Topic 3, Topic 4):**
- JWT secret presence and minimum length
- MongoDB connection
- Redis connection (for worker)
- APP_ENV value (`development` or `production`)

**Warnings logged but allowed (dev mode):**
- Studio webhook secret not configured
- Admin API token not configured

See Topic 3 (Runtime & Entry Points) and Topic 4 (Environment Configuration) for complete startup validation details.

