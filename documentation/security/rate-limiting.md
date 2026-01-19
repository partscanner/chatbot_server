# Security — Rate Limiting

---

## Rate Limiting Implementation

Two rate limiting implementations exist in codebase:
1. Studio webhook rate limiter (using `express-rate-limit` package)
2. Admin reports rate limiter (custom in-memory implementation)

No rate limiting on agent API or provider webhooks.

---

## Studio Webhook Rate Limiting

### Configuration

**Endpoint:** `POST /studio/bot-webhook`

**Implementation:** `express-rate-limit` package

**Code:** `src/routes/studio.routes.js` (lines 44-57)

**Limits:**
- Window: 60 seconds (1 minute)
- Max requests: 60 per IP per window
- Key: Client IP address

**Purpose:** Prevent Studio infinite loops and abuse

### Middleware Application

**Code:**
```javascript
router.post('/bot-webhook', studioTextParser, studioLimiter, studioAuth, handleStudioBotWebhookSafe);
```

**Order:** Rate limiter runs before authentication check

**Implication:** Unauthenticated requests still consume rate limit quota

### Response on Limit Exceeded

**Status:** 429 Too Many Requests

**Response format:** Default `express-rate-limit` response

**Behavior:** Request rejected, does not reach controller

### Storage

**Method:** In-memory (default for `express-rate-limit`)

**Persistence:** Lost on server restart

**Scaling:** Per-server limits, not shared across instances

---

## Admin Reports Rate Limiting

### Configuration

**Endpoints:** All `/admin/reports/*` routes

**Implementation:** Custom in-memory store

**Code:** 
- `src/routes/admin.reports.routes.js` (lines 37-80)
- `src/middleware/rateLimit.ts` (complete file)

**Limits:**
- Window: 60 minutes (1 hour)
- Max requests: 60 per token or IP per window
- Key: `x-admin-token` header (preferred) or IP address (fallback)

### Key Selection Logic

**Code (rateLimit.ts lines 38-46):**
```typescript
function getRateLimitKey(req: Request): string {
  const token = req.headers['x-admin-token'];
  if (token && typeof token === 'string') {
    return `token:${token}`;
  }
  // Fallback to IP
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return `ip:${ip}`;
}
```

**Behavior:**
- If `x-admin-token` header present → rate limit by token
- If no token header → rate limit by IP

### Middleware Application

**Code:**
```javascript
router.post('/run', adminAuth, reportsRateLimit, async (req, res) => { ... });
```

**Order:** Rate limiter runs after authentication

**Implication:** Only authenticated requests consume rate limit quota

### Response on Limit Exceeded

**Status:** 429 Too Many Requests

**Response:**
```json
{
  "error": "Too Many Requests",
  "message": "Rate limit exceeded. Try again in N seconds.",
  "retryAfter": <seconds>
}
```

**Headers:**
- `X-RateLimit-Limit`: Maximum requests allowed
- `X-RateLimit-Remaining`: Requests remaining in window
- `X-RateLimit-Reset`: Unix timestamp when window resets

### Storage and Cleanup

**Storage:** In-memory `Map` object

**Cleanup:** Periodic (every 5 minutes)

**Code (rateLimit.ts lines 22-32):**
```typescript
function cleanupExpired(): void {
  const now = Date.now();
  for (const [key, entry] of rateLimitStore.entries()) {
    if (now >= entry.resetAt) {
      rateLimitStore.delete(key);
    }
  }
}
setInterval(cleanupExpired, 5 * 60 * 1000);
```

**Persistence:** Lost on server restart

**Scaling:** Per-server limits, not shared across instances

---

## Endpoints Without Rate Limiting

**Agent API routes:**
- All `/agent/*` routes — No rate limiting

**Webhooks:**
- `POST /whatsapp/webhook` — No rate limiting
- `GET /whatsapp/webhook` — No rate limiting

**Authentication:**
- `POST /auth/login` — No rate limiting

**Health checks:**
- All health endpoints — No rate limiting

**Socket.IO:**
- Connections — No rate limiting
- Events — No rate limiting

---

## Rate Limiting Comparison

| Endpoint | Limit | Window | Key | Storage | Applied Before Auth |
|----------|-------|--------|-----|---------|---------------------|
| Studio webhook | 60 | 1 minute | IP | In-memory (express-rate-limit) | Yes |
| Admin reports | 60 | 1 hour | Token or IP | In-memory (custom) | No |
| Agent API | None | N/A | N/A | N/A | N/A |
| Provider webhooks | None | N/A | N/A | N/A | N/A |

---

## Distributed Deployment Limitations

**Current implementation:** In-memory storage

**Implication:** Rate limits per server instance, not global

**Example:**
- 3 server instances behind load balancer
- Effective limit: 60 × 3 = 180 requests (if requests distributed evenly)
- No coordination between instances

**Potential solution not implemented:** Redis-backed rate limiting

---

## Application-Level Rate Limiting Scope

**Application-level:** Studio webhook rate limiting (60/min per IP)

**No application-level rate limiting for:**
- Agent API endpoints
- Provider webhooks
- Login endpoint

**Note:** Infrastructure-level protection (load balancer, CDN, firewall) not documented in application code

---

## Rate Limit Headers

**Admin reports:** Rate limit headers included in every response (`X-RateLimit-*`)

**Studio webhook:** No custom rate limit headers (uses `express-rate-limit` defaults)

**Other endpoints:** No rate limit headers (no rate limiting)

---

## Bypass Scenarios

**Studio webhook:**
- Rate limit based on IP only
- IP spoofing not handled at application level (implementation assumes infrastructure handling)
- No authentication bypass (rate limit runs first)

**Admin reports:**
- Rate limit per token
- Different tokens have separate limits
- Attacker with multiple tokens can exceed effective limit

---

## Configuration

**Studio webhook:**
- Hardcoded in `src/routes/studio.routes.js`
- Cannot be changed without code modification

**Admin reports:**
- Hardcoded in `src/middleware/rateLimit.ts` and `src/routes/admin.reports.routes.js`
- Cannot be changed without code modification

**No environment variable configuration for rate limits**

---

## Related Documentation

- `webhook-security.md` — Studio webhook authentication
- `authorization-and-protected-routes.md` — Admin authentication
- Topic 5 (Webhooks & Inbound Flow) — Studio webhook processing

