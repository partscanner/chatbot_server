# Security — Notes and Open Questions

---

## Purpose

Factual observations about security gaps, uncertainties, and unclear behaviors. No recommendations or speculation.

---

## Known Security Gaps

### 1. Twilio Webhook Signature Validation Not Implemented

**Observation:** Twilio provider does not validate `X-Twilio-Signature` header

**Code comments:**
- `src/providers/TwilioProvider.js` line 71: "TODO: Implement proper HMAC-SHA256 signature validation"
- `src/providers/TwilioProvider.js` line 88: "TODO: Implement signature validation using twilio.validateRequest()"

**Current behavior:** All POST requests to `/whatsapp/webhook` accepted when `MESSAGING_PROVIDER=twilio`

**Implication:** Any source can impersonate Twilio and inject messages

**Also documented in:** Topic 5, `webhooks-and-inbound-flow/notes.md`

---

### 2. Meta Webhook Signature Validation Not Implemented

**Observation:** Meta provider does not validate POST request signatures

**Current behavior:** Only GET verification (setup) validated with token

**Code:** `src/providers/MetaProvider.js` — `verifyWebhook()` only handles GET

**Implication:** Any source can impersonate Meta and inject messages

---

### 3. No Token Revocation Mechanism

**Observation:** JWT tokens valid until expiration regardless of:
- Agent password change
- Agent deletion
- Security incident

**Current behavior:** `isActive` flag checked on each request, but token itself remains valid

**Question:** Is lack of revocation acceptable for current implementation requirements?

**Also documented in:** Topic 8, `agent-api/notes.md`

---

### 4. No Token Refresh

**Observation:** Agents must re-login after token expiration

**Current behavior:** No refresh token mechanism

**Question:** Is periodic re-authentication intended behavior or gap?

**Uncertainty:** Frontend handling of expired tokens during active session

**Also documented in:** Topic 8, `agent-api/notes.md`

---

### 5. No Role-Based Authorization

**Observation:** Agent model has `role` field (`'agent'` or `'admin'`) but not used

**Code:** Role included in JWT payload, not checked in any middleware

**Current behavior:** All authenticated agents have identical permissions

**Question:** What is intended purpose of `role` field?

**Uncertainty:** Whether role-based permissions planned or not needed

**Also documented in:** Topic 8, `agent-api/notes.md`

---

## Configuration Uncertainties

### 6. META_VERIFY_TOKEN Optional

**Observation:** `META_VERIFY_TOKEN` marked as optional in environment config

**Code:** `src/providers/MetaProvider.js` line 84 compares token

**Question:** What happens if token not configured? Does verification fail or pass?

**Uncertainty:** Meta webhook verification behavior when token not set

**Also documented in:** Topic 5, `webhooks-and-inbound-flow/notes.md`

---

### 7. Optional Security in Development

**Observation:** Two security mechanisms allow all requests if not configured:
- Studio webhook secret
- Admin API token

**Behavior:** Logs warning but proceeds

**Question:** Is this intended only for local development or acceptable for deployed dev environment?

**Uncertainty:** Whether deployed dev environment should require these secrets

---

## Implementation Questions

### 8. No Timing-Safe Comparison

**Observation:** Studio secret comparison uses standard equality (`!==`)

**Code:** `src/middleware/studioAuth.js` line 56

**Question:** Is timing attack risk relevant for webhook secret validation?

**Uncertainty:** Whether timing-safe comparison necessary

---

### 9. Admin Token vs Agent JWT

**Observation:** Two separate authentication systems:
- Agent API: JWT with database lookup
- Admin reports: Simple token comparison

**Question:** Why different authentication methods? Could admin reports use agent JWT?

**Uncertainty:** Design rationale for separate admin authentication

---

### 10. No Password Reset

**Observation:** No password reset endpoint exists

**Current behavior:** Agents must have password changed directly in database

**Question:** How do agents reset forgotten passwords in production?

**Uncertainty:** Whether external password reset process exists or not yet implemented

**Also documented in:** Topic 8, `agent-api/notes.md`

---

### 11. No Agent Registration

**Observation:** No agent registration endpoint

**Current behavior:** Agents must be created via database script or direct DB access

**Question:** How are new agents provisioned in production?

**Uncertainty:** Whether self-registration needed or admin-only provisioning acceptable

**Also documented in:** Topic 8, `agent-api/notes.md`

---

## Rate Limiting Questions

### 12. No Rate Limiting on Login

**Observation:** `/auth/login` endpoint not rate limited

**Implication:** Brute force attacks not prevented at application level

**Question:** Is infrastructure-level rate limiting provided?

**Uncertainty:** Whether login rate limiting needed at application layer

---

### 13. No Rate Limiting on Agent API

**Observation:** All `/agent/*` routes not rate limited

**Implication:** Authenticated users can make unlimited requests

**Question:** Is rate limiting needed for authenticated endpoints?

**Uncertainty:** Whether this is acceptable or oversight

---

### 14. Rate Limit Storage Not Shared

**Observation:** Both rate limiters use in-memory storage

**Implication:** Multiple server instances have independent limits

**Question:** Is per-instance rate limiting sufficient?

**Uncertainty:** Whether Redis-backed rate limiting needed for scaling

---

## Security Headers Questions

### 15. Security Headers Only on Admin Routes

**Observation:** `X-Content-Type-Options` and `Cache-Control` only set for admin reports

**Code:** `src/routes/admin.reports.routes.js` lines 24-28

**Question:** Should security headers be applied globally?

**Uncertainty:** Whether selective application intentional or oversight

---

### 16. No HSTS Header

**Observation:** No Strict-Transport-Security header set

**Question:** Is HTTPS enforcement provided at infrastructure level?

**Uncertainty:** Whether application should set HSTS

---

## Webhook Questions

### 17. Webhook Replay Protection

**Observation:** No timestamp validation or nonce tracking for webhooks

**Implication:** Same webhook payload can be submitted multiple times

**Question:** Is replay protection needed for webhook endpoints?

**Uncertainty:** Whether idempotency at business logic level sufficient

---

### 18. No IP Whitelisting

**Observation:** Webhook endpoints accept requests from any IP

**Question:** Should webhooks be restricted to known provider IPs?

**Uncertainty:** Whether IP whitelisting provided at infrastructure level or not needed

---

## CORS Questions

### 19. Credentials False with Authorization Header

**Observation:** CORS configured with `credentials: false` but Authorization header allowed

**Code:** `src/config/cors.js`

**Question:** Is this configuration intentional? Does it provide security benefit?

**Uncertainty:** Whether `credentials: false` effective when `Authorization` in `allowedHeaders`

**Note:** This may be standard CORS pattern for token-based auth (cookies disabled, headers allowed)

---

## JWT Questions

### 20. No JWT Refresh on isActive Change

**Observation:** `isActive` flag checked on every request, but existing JWT remains valid

**Scenario:** Agent deactivated, JWT not expired yet

**Behavior:** Database check catches deactivated agent, request rejected

**Question:** Is this database check on every request acceptable performance-wise?

**Uncertainty:** Whether JWT should be invalidated proactively when agent deactivated

---

### 21. JWT Expiration Configuration

**Observation:** JWT expiration configurable but no documented guidance

**Code:** `JWT_EXPIRES_IN` environment variable (e.g. `'7d'`, `'24h'`)

**Question:** What is recommended expiration time for production?

**Uncertainty:** Security vs convenience tradeoff for token lifetime

---

## Open Questions Summary

Total: 21 documented uncertainties

**Categories:**
- Known gaps without implementation (6)
- Configuration uncertainties (2)
- Implementation questions (5)
- Rate limiting questions (3)
- Security headers questions (2)
- Webhook questions (2)
- CORS questions (1)

---

## Not Security Issues

**Clarifications on what is NOT documented as security issue:**

**Public health checks:** By design for monitoring, not a gap

**SAFE_SEND default (send messages):** Fail-open design choice, documented behavior

**No HTTPS enforcement in app:** Expected at infrastructure level (standard deployment pattern)

**Socket.IO no per-event auth:** Connection-level auth standard for WebSocket patterns

---

## Cross-References

Documentation of these gaps also appears in:
- Topic 5, `webhooks-and-inbound-flow/notes.md` — Webhook validation gaps
- Topic 8, `agent-api/notes.md` — Authentication and authorization gaps

