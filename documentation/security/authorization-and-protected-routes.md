# Security — Authorization and Protected Routes

---

## Authorization Model

Backend uses authentication-based access control. Authorization is binary: authenticated or not authenticated.

No role-based or permission-based authorization implemented.

---

## Protected Routes (JWT Required)

**Middleware:** `requireAgentAuth` from `src/middleware/agentAuth.js`

**Applied globally to:**
- All `/agent/*` routes (via `router.use(requireAgentAuth)` in `src/routes/agent.routes.js`)

**Applied individually to:**
- `GET /auth/me` (in `src/routes/auth.routes.js`)

**List of protected agent routes:**
- `GET /agent/conversations` — List conversations
- `GET /agent/conversations/:id` — Get conversation details
- `GET /agent/conversations/:id/messages` — Get messages
- `POST /agent/conversations/:id/reply` — Send reply
- `POST /agent/conversations/:id/close` — Close conversation
- `GET /agent/agents` — List agents
- `POST /agent/conversations/:id/assign` — Assign conversation
- `PUT /agent/conversations/:id/workflow-status` — Update workflow status

**Socket.IO:**
- All Socket.IO connections require JWT authentication before connection accepted

---

## Protected Routes (Admin Token Required)

**Middleware:** `adminAuth` from `src/middleware/adminAuth.js`

**Authentication method:** Simple token comparison

**Header:** `x-admin-token`

**Configuration:**
- Token stored in `ADMIN_API_TOKEN` environment variable
- Optional (logs warning if not set, allows all requests in dev mode)

**Applied to:**
- `/admin/reports/run` — Generate report
- `/admin/reports/list` — List available reports
- `/admin/reports/latest` — Get latest report
- `/admin/reports/download/:filename` — Download report file

**Behavior when not configured:**
- First request logs warning: `"ADMIN_API_TOKEN not set, admin routes are unprotected (dev-only)"`
- All requests allowed without authentication
- Intended for development only

---

## Public Routes (No Authentication)

**Webhook endpoints:**
- `POST /whatsapp/webhook` — Provider webhook (inbound messages)
- `GET /whatsapp/webhook` — Provider verification
- `POST /studio/bot-webhook` — Studio webhook (optional secret validation)

**Authentication:**
- `POST /auth/login` — Agent login (returns JWT)

**Health checks:**
- `GET /health` — Basic health check
- `GET /healthz` — Kubernetes-style health check
- `GET /health/env` — Environment configuration check

**Debug endpoints (if enabled):**
- Routes in `src/routes/debug.routes.js` (configuration-dependent)

---

## Role Field (Not Used for Authorization)

**Observation:** Agent model has `role` field

**Values:** `'agent'` or `'admin'` (schema enum)

**JWT payload:** Role included in token

**Current behavior:** Role not checked in any middleware or route handler

**Implication:** All authenticated agents have identical permissions regardless of role

---

## Authorization Flow

### Agent API Routes

```
Request → requireAgentAuth middleware → Agent routes
          ├─ Token valid + agent active → Continue to route
          ├─ No token → 401 Unauthorized
          ├─ Invalid token → 401 Unauthorized
          ├─ Agent not found → 401 Unauthorized
          └─ Agent inactive → 403 Forbidden
```

### Admin Routes

```
Request → adminAuth middleware → Admin routes
          ├─ Token not configured → Allow (log warning)
          ├─ Token configured + header matches → Continue to route
          ├─ Token configured + no header → 401 Unauthorized
          └─ Token configured + wrong header → 401 Unauthorized
```

### Public Routes

```
Request → (no authentication) → Public routes
```

---

## Permission Granularity

**Current model:** Binary (authenticated or not)

**No differentiation for:**
- Read vs write operations
- Own conversations vs all conversations
- Agent assignment
- Workflow status updates

**Example:** Any authenticated agent can:
- View all conversations
- Reply to any conversation
- Close any conversation
- Assign any conversation to any agent
- Update workflow status of any conversation

---

## Admin vs Agent Distinction

**Admin token authentication:**
- Separate from JWT authentication
- Uses different header (`x-admin-token` vs `Authorization`)
- Only applies to `/admin/reports/*` routes
- Not related to Agent model `role` field

**Agent role field:**
- Stored in database
- Included in JWT
- Not used for permission checks
- Purpose unclear (no code uses it for authorization)

---

## Security Headers

**Applied to admin report routes:**
- `X-Content-Type-Options: nosniff`
- `Cache-Control: private, max-age=0, must-revalidate`

**Code:** `src/routes/admin.reports.routes.js`, `securityHeaders()` function

**Not applied globally:** Only on admin routes, not on agent or webhook routes

---

## Session Management

**No server-side session:**
- JWT is stateless
- No session store or database tracking
- Agent identity derived from token on every request

**Limitations:**
- Cannot force logout (token valid until expiration)
- Cannot revoke specific sessions
- No concurrent session tracking

---

## Endpoint Security Summary

| Route Pattern | Authentication | Authorization | Rate Limited |
|---------------|----------------|---------------|--------------|
| `/agent/*` | JWT (required) | None | No |
| `/auth/login` | None (public) | N/A | No |
| `/auth/me` | JWT (required) | None | No |
| `/whatsapp/webhook` | None (public) | N/A | No |
| `/studio/bot-webhook` | Optional secret | N/A | Yes (60/min) |
| `/admin/reports/*` | Optional token | None | Yes (60/hour) |
| `/health*` | None (public) | N/A | No |
| Socket.IO | JWT (required) | None | No |

---

## Authentication Bypass Scenarios

**Studio webhook:**
- If `STUDIO_WEBHOOK_SECRET` not configured → All requests allowed

**Admin reports:**
- If `ADMIN_API_TOKEN` not configured → All requests allowed

**Provider webhooks:**
- No authentication (by design for webhook receivers)
- Twilio signature validation not implemented (see `webhook-security.md`)

---

## Related Documentation

- `authentication-and-jwt.md` — JWT generation and verification details
- `webhook-security.md` — Webhook endpoint protection (or lack thereof)
- `rate-limiting.md` — Rate limiting configuration
- Topic 8 (Agent API) — Complete API endpoint documentation

