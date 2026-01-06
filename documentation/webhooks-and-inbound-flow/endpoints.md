# Webhooks & Inbound Flow — Endpoints

**Last Updated:** January 5, 2026

---

## Provider Webhook Endpoint

### Primary Endpoint

**Path:** `/whatsapp/webhook`

**Route Definition:** `src/routes/whatsapp.routes.js`

**Code:**
```javascript
router.get('/webhook', verifyWebhook);
router.post('/webhook', handleWebhook);
```

**Controller:** `src/controllers/whatsapp.controller.js`

### GET /whatsapp/webhook

**Purpose:** Webhook verification during provider setup

**HTTP Method:** GET

**Query Parameters:**
- Meta: `hub.mode`, `hub.verify_token`, `hub.challenge`
- Twilio: None (returns 200 with endpoint description)

**Response:**
- **Meta:** 200 with challenge string (if token valid), 403 (if token invalid)
- **Twilio:** 200 with text "Twilio webhook endpoint"

**Current Behavior:** Delegates to `messagingProvider.verifyWebhook(req, res)`

### POST /whatsapp/webhook

**Purpose:** Receive incoming WhatsApp messages

**HTTP Method:** POST

**Content-Type:** `application/json`

**Body Parser:** `express.json()` (global)

**Request Body Structure:**
- **Meta:** Nested (see `provider-parsing.md`)
- **Twilio:** Flat (see `provider-parsing.md`)

**Response:** 200 OK with `{ status: 'received' }` (immediate)

**Processing:** Asynchronous after response sent

---

## Provider Webhook Alias

### Alias Endpoint

**Path:** `/webhooks/twilio/whatsapp`

**Code (app.js lines 194-198):**
```javascript
// Alias for Twilio webhook (for backward compatibility)
// Twilio console expects: POST /webhooks/twilio/whatsapp
// But our main webhook is at: POST /whatsapp/webhook
// This alias redirects Twilio requests to the main webhook handler
app.use(mountPath('/webhooks/twilio/whatsapp'), whatsappRoutes);
```

**Current Behavior:** Mounts same `whatsappRoutes` router, so all methods (GET, POST) work identically to primary endpoint.

**Rationale (code comment):** Backward compatibility. Twilio console may be configured with this path.

---

## Studio Webhook Endpoint

### Endpoint

**Path:** `/studio/bot-webhook`

**Route Definition:** `src/routes/studio.routes.js`

**Code (line 120):**
```javascript
router.post('/bot-webhook', studioTextParser, studioLimiter, studioAuth, handleStudioBotWebhookSafe);
```

**Controller:** `src/controllers/studio.controller.js`

### POST /studio/bot-webhook

**Purpose:** Execute bot logic for Twilio Studio flows

**HTTP Method:** POST only

**Content-Type:** `text/plain` or `application/json`

**Body Parser:** `express.text({ type: '*/*', limit: '1mb' })` (custom, route-specific)

**Middleware Stack (in order):**
1. `studioTextParser` - Parse body as text
2. `studioLimiter` - Rate limiting (60 requests/minute per IP)
3. `studioAuth` - Validate `X-Studio-Secret` header
4. `handleStudioBotWebhookSafe` - Main handler

**Request Headers:**
- `X-Studio-Secret` - Shared secret for authentication (required if `STUDIO_WEBHOOK_SECRET` set)

**Request Body Fields:**
- `From` or `from` - User phone (e.g., `"whatsapp:+972557700847"`)
- `Body` or `body` - Message text
- `WaId` or `waId` - WhatsApp ID (optional)
- `ConversationSid` or `conversation_sid` - Twilio conversation ID (optional)
- `FlowSid` or `studio_flow_sid` - Studio flow ID (optional)
- `ExecutionSid` or `studio_execution_sid` - Studio execution ID (optional)

**Response:** 200 OK with JSON

**Response Body:**
```javascript
{
  "success": true,
  "handoff": false,        // Whether to transfer to human
  "reply": "bot reply",    // Message to send to customer
  "handoff_message": null  // Message for agent (if handoff=true)
}
```

**Error Responses:**
- 403: Invalid/missing `X-Studio-Secret`
- 429: Rate limit exceeded
- 500: Internal server error (returns safe fallback reply)

**Critical Behavior (code comment lines 189-196):**
"CRITICAL: Studio MUST send `reply` to customer BEFORE handoff. If Studio ignores `reply` when `handoff=true`, the NO_RESULTS message will not reach the customer."

---

## Endpoint Configuration

### Base Path

**Variable:** `API_BASE_PATH` (environment config)

**Code (app.js lines 35-36):**
```javascript
const basePath = config.apiBasePath || '';
const mountPath = (path) => basePath + path;
```

**Current Behavior:**
- If `API_BASE_PATH` not set → routes mounted at root (e.g., `/whatsapp/webhook`)
- If `API_BASE_PATH=/dev` → routes mounted with prefix (e.g., `/dev/whatsapp/webhook`)

**Example:**
```
API_BASE_PATH=''        → /whatsapp/webhook
API_BASE_PATH=/api      → /api/whatsapp/webhook
API_BASE_PATH=/dev      → /dev/whatsapp/webhook
```

---

## Route Mounting Order

**Code (app.js lines 58-69, 191-198):**

**Order:**
1. Studio routes (line 68) - BEFORE global body parsers
2. Global body parsers (lines 72-73)
3. WhatsApp routes (line 191)
4. WhatsApp alias (line 198)

**Note:** Studio routes mounted before `express.json()` to use custom parser.

---

## 404 Handling for Webhooks

**Code (app.js lines 229-234):**

**Enhanced Logging:**
```javascript
if (req.path.includes('studio') || req.path.includes('webhook')) {
  console.warn(`⚠️  [404] Studio/Webhook endpoint not found: ${req.method} ${req.path}`);
  // ... logs correct endpoint paths
}
```

**Current Behavior:** Provides helpful hints for Studio and webhook 404 errors.

---

## Endpoint Security

### Provider Webhook

**Current Security:**
- GET: Validates `hub.verify_token` (Meta only)
- POST: No signature validation yet (Twilio TODO)

**Rate Limiting:** None (relies on provider rate limiting)

### Studio Webhook

**Current Security:**
- Header-based authentication (`X-Studio-Secret`)
- Rate limiting: 60 requests/minute per IP
- IP extracted from `req.ip` (respects `trust proxy` setting)

**Code (studio.routes.js lines 53-76):**
```javascript
const studioLimiter = rateLimit({
  windowMs: 60 * 1000, // 60 seconds
  max: 60, // 60 requests per IP per window
  // ...
});
```

**Rate Limit Response:** 429 with `{ success: false, error: 'Too many requests', handoff: false }`

---

## Provider Detection

**Current Implementation:** Provider determined at startup, not per-request.

**Code (whatsapp.js):**
```javascript
const messagingProvider = getMessagingProvider();
```

**Current Behavior:**
- `config.messagingProvider` set from `MESSAGING_PROVIDER` env var
- Single provider active for entire runtime
- No dynamic switching per request

**Implication:** Both Meta and Twilio use same `/whatsapp/webhook` endpoint, but only one provider active at a time.

---

## Endpoint Summary

| Endpoint | Method | Purpose | Body Parser | Auth/Validation |
|----------|--------|---------|-------------|-----------------|
| `/whatsapp/webhook` | GET | Webhook verification | None | Token validation (Meta) |
| `/whatsapp/webhook` | POST | Incoming messages | `express.json()` | None (Twilio TODO) |
| `/webhooks/twilio/whatsapp` | GET/POST | Alias to above | Same | Same |
| `/studio/bot-webhook` | POST | Bot logic execution | `express.text()` | Header secret + rate limit |

---

## Full URL Examples

**Without Base Path:**
```
GET  https://backend.example.com/whatsapp/webhook
POST https://backend.example.com/whatsapp/webhook
POST https://backend.example.com/studio/bot-webhook
```

**With Base Path (`API_BASE_PATH=/api`):**
```
GET  https://backend.example.com/api/whatsapp/webhook
POST https://backend.example.com/api/whatsapp/webhook
POST https://backend.example.com/api/studio/bot-webhook
```

---

## Related Files

- **Routes:** `src/routes/whatsapp.routes.js`, `src/routes/studio.routes.js`
- **Controllers:** `src/controllers/whatsapp.controller.js`, `src/controllers/studio.controller.js`
- **Middleware:** `src/middleware/studioAuth.js`
- **Provider Abstraction:** `src/config/whatsapp.js`

