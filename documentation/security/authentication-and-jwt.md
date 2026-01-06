# Security — Authentication and JWT

---

## JWT Authentication

Backend uses JSON Web Tokens (JWT) for agent authentication on REST API and Socket.IO connections.

---

## Token Generation

**Where:** `src/controllers/auth.controller.js` (login endpoint)

**When:** Successful agent login

**Payload:**
```javascript
{
  agentId: agent._id,
  email: agent.email,
  role: agent.role,
  iat: <issued_at_timestamp>,
  exp: <expiration_timestamp>
}
```

**Signing:**
- **Secret:** Environment-specific (`JWT_SECRET_DEV` or `JWT_SECRET_PROD`)
- **Algorithm:** HS256 (HMAC SHA-256)
- **Expiration:** Configured via `JWT_EXPIRES_IN` (e.g. `'7d'`, `'24h'`)

**Code:** `src/utils/jwt.js`, `generateToken()` function

**Validation at startup:** JWT secret required, minimum 32 characters. Application exits if not configured.

---

## Token Verification

**Where:** 
- `src/middleware/agentAuth.js` — HTTP routes
- `src/services/socket.service.js` — Socket.IO connections

**Process:**
1. Extract token from `Authorization` header (HTTP) or `socket.handshake.auth.token` (Socket.IO)
2. Verify signature and expiration using `verifyToken()`
3. Load agent from database using `decoded.agentId`
4. Check agent exists
5. Check `agent.isActive === true`
6. Attach agent to `req.agent` (HTTP) or `socket.data` (Socket.IO)

**Result:**
- Valid → returns decoded payload
- Invalid/expired → returns `null`

**Code:** `src/utils/jwt.js`, `verifyToken()` function

---

## Token Format

**HTTP Header:**
```
Authorization: Bearer <token>
```

**Socket.IO Handshake:**
```javascript
{
  auth: {
    token: '<token>'
  }
}
```

---

## Token Lifecycle

**Creation:** Login endpoint, returned once

**Storage:** Not stored in database

**Validation:** Every request/connection

**Expiration:** Time-based only (configured via `JWT_EXPIRES_IN`)

**Revocation:** Not implemented

---

## Token Scope

**What JWT protects:**
- All `/agent/*` routes
- `GET /auth/me` route
- Socket.IO connections

**What JWT does not protect:**
- `POST /auth/login` (public endpoint)
- Webhook endpoints (`/whatsapp/webhook`, `/studio/bot-webhook`)
- Health check endpoints
- Admin report endpoints (use separate `x-admin-token` header)

---

## isActive Check

**Location:** Both `requireAgentAuth` middleware and Socket.IO authentication

**Behavior:**
- Agent exists but `isActive: false` → 403 Forbidden (HTTP) or connection rejected (Socket.IO)
- Provides soft deactivation without deleting agent record

**Limitation:** Valid JWT remains valid until expiration even after agent deactivated. Check happens on database load, not token validation.

---

## Token Limitations (Documented Gaps)

**No token revocation:**
- Tokens valid until expiration even if:
  - Agent password changed
  - Agent deactivated (but `isActive` check runs on each request)
  - Agent deleted from database
- No blacklist or database tracking of issued tokens

**No refresh tokens:**
- Agent must re-login after JWT expires
- No mechanism to extend session without re-authentication

**No token rotation:**
- Same token used for entire session duration
- No automatic rotation on long-lived sessions

---

## Secret Configuration

**Environment-specific secrets:**
- Development: `JWT_SECRET_DEV` environment variable
- Production: `JWT_SECRET_PROD` environment variable

**Runtime resolution:** `src/config/runtimeEnv.js` selects secret based on `APP_ENV`

**Validation:**
- Secret presence checked at startup
- Minimum length: 32 characters
- Application fails fast if not configured or too short

**See:** Topic 4 (Environment Configuration) for complete validation details

---

## Authentication vs Authorization

**Authentication (implemented):**
- Verify agent identity via JWT
- Confirm agent exists and active

**Authorization (not implemented):**
- Agent model has `role` field (`'agent'` or `'admin'`)
- Role included in JWT payload
- Role not used for permission checks
- All authenticated agents have same access

---

## Related Authentication Mechanisms

**Not JWT-based:**
- Studio webhook: Shared secret in `X-Studio-Secret` header (see `webhook-security.md`)
- Admin reports: Simple token in `x-admin-token` header (see `authorization-and-protected-routes.md`)

**See:**
- Topic 8 (Agent API) — Complete authentication flow documentation
- Topic 9 (Socket.IO) — Socket authentication details

