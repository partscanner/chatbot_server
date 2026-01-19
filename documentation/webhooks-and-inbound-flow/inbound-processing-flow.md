# Webhooks & Inbound Flow — Inbound Processing Flow

**Last Updated:** January 5, 2026

---

## Overview

**Two distinct flows:**
1. Provider Webhook Flow (Meta/Twilio → `/whatsapp/webhook`)
2. Studio Webhook Flow (Twilio Studio → `/studio/bot-webhook`)

---

## Provider Webhook Flow

### Step 1: HTTP Request Enters Express

**Entry Point:** `POST /whatsapp/webhook`

**Request Source:** Meta WhatsApp Cloud API or Twilio WhatsApp API

**Headers:**
- `Content-Type: application/json`

**Body:** Provider-specific JSON payload

**Code Path:** `src/app.js` → route matching → `whatsappRoutes`

### Step 2: Body Parsing

**Parser:** `express.json()` (global middleware)

**Code (app.js lines 72-73):**
```javascript
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
```

**Current Behavior:**
- Parses JSON body to `req.body` object
- If JSON invalid → 400 Bad Request (handled by Express)
- `req.body` is JavaScript object

### Step 3: Route to Controller

**Route:** `src/routes/whatsapp.routes.js`, line 8

**Code:**
```javascript
router.post('/webhook', handleWebhook);
```

**Controller Function:** `handleWebhook` in `src/controllers/whatsapp.controller.js`

### Step 4: Immediate Response

**Code (whatsapp.controller.js lines 38-39):**
```javascript
// Always send 200 OK response immediately (webhook best practice)
res.status(200).json({ status: 'received' });
```

**Current Behavior:**
- Sends 200 OK before processing messages
- Provider considers webhook successful
- Processing continues asynchronously

**Rationale:** Webhook best practice to avoid timeouts and retries.

### Step 5: Provider Parsing

**Code (whatsapp.controller.js line 36):**
```javascript
const messages = messagingProvider.parseWebhook(body);
```

**Current Behavior:**
- Delegates to `MetaProvider.parseWebhook()` or `TwilioProvider.parseWebhook()`
- Returns array of normalized messages
- Empty array if no actionable messages

**Output Format:**
```javascript
[
  {
    messageId: 'wamid.ABC123...',
    from: '972501234567',
    timestamp: '1609459200',
    text: 'Hello',
    type: 'text'
  }
]
```

### Step 6: Empty Check

**Code (whatsapp.controller.js lines 41-44):**
```javascript
if (messages.length === 0) {
  console.log('📭 No actionable messages in webhook');
  return;
}
```

**Current Behavior:** Logs and exits if no messages to process.

### Step 7: Mark Messages as Read

**Code (whatsapp.controller.js line 53):**
```javascript
await messagingProvider.markMessageAsRead(message.messageId);
```

**Current Behavior:**
- Meta: Sends read receipt via Graph API
- Twilio: No-op (Twilio doesn't support read receipts)

**Error Handling:** Errors logged but do not stop processing.

### Step 8: Message Type Filtering

**Code (whatsapp.controller.js lines 55-66):**
```javascript
if (message.type === 'text') {
  const result = await handleIncomingTextMessage({
    from: message.from,
    text: message.text,
    whatsappMessageId: message.messageId,
    rawPayload: message
  });
  // ...
} else {
  console.log(`⏭️  Skipping non-text message type: ${message.type}`);
}
```

**Current Behavior:** Only text messages dispatched. Others logged and skipped.

### Step 9: Dispatch to Conversation Service

**Code (whatsapp.controller.js line 56):**
```javascript
const result = await handleIncomingTextMessage({
  from: message.from,
  text: message.text,
  whatsappMessageId: message.messageId,
  rawPayload: message
});
```

**Service:** `handleIncomingTextMessage` in `src/services/conversation.service.js`

**Out of Scope:** State machine logic (documented in Topic 6)

**Return Value:**
```javascript
{
  sessionId: '...',
  state: 'AWAITING_LICENSE_PLATE',
  // ... other state machine results
}
```

### Step 10: Result Logging

**Code (whatsapp.controller.js line 63):**
```javascript
console.log(`✅ Conversation: phone=${message.from}, session=${result.sessionId}, state=${result.state}`);
```

**Current Behavior:** Logs successful processing with session and state info.

### Step 11: Error Handling (Per Message)

**Code (whatsapp.controller.js lines 68-71):**
```javascript
try {
  // ... message processing
} catch (error) {
  console.error(`❌ Error processing message ${message.messageId}:`, error.message);
}
```

**Current Behavior:**
- Errors logged but do not stop processing other messages
- Webhook already returned 200 OK
- Failed message not retried

---

## Studio Webhook Flow

### Step 1: HTTP Request Enters Express

**Entry Point:** `POST /studio/bot-webhook`

**Request Source:** Twilio Studio flow

**Headers:**
- `Content-Type: text/plain` or `application/json`
- `X-Studio-Secret: <secret>` (if configured)

**Body:** Text string (JSON or URL-encoded)

**Code Path:** `src/app.js` → Studio routes (mounted before global parsers)

### Step 2: Body Parsing

**Parser:** `express.text({ type: '*/*', limit: '1mb' })` (route-specific)

**Code (studio.routes.js line 42):**
```javascript
const studioTextParser = express.text({ type: '*/*', limit: '1mb' });
```

**Current Behavior:**
- Parses body as text string to `req.body`
- Accepts any Content-Type
- `req.body` is string, not object

**Critical Difference:** Studio routes bypass global `express.json()` parser.

### Step 3: Rate Limiting

**Middleware:** `studioLimiter` (rate limit middleware)

**Code (studio.routes.js lines 53-76):**
```javascript
const studioLimiter = rateLimit({
  windowMs: 60 * 1000, // 60 seconds
  max: 60, // 60 requests per IP per window
  // ...
});
```

**Current Behavior:**
- Limits to 60 requests per IP per 60 seconds
- Returns 429 if exceeded
- Logs rate limit key generation

**Response on Rate Limit:**
```json
{
  "success": false,
  "error": "Too many requests",
  "handoff": false
}
```

### Step 4: Authentication

**Middleware:** `studioAuth`

**Code:** `src/middleware/studioAuth.js`

**Current Behavior:**
- Validates `X-Studio-Secret` header matches `STUDIO_WEBHOOK_SECRET` env var
- If secret not configured → allows all requests
- If secret configured and header missing/invalid → 403 Forbidden

**Response on Auth Failure:** 403 (handled by middleware)

### Step 5: Route to Controller

**Route:** `src/routes/studio.routes.js`, line 120

**Code:**
```javascript
router.post('/bot-webhook', studioTextParser, studioLimiter, studioAuth, handleStudioBotWebhookSafe);
```

**Controller Function:** `handleStudioBotWebhookSafe` in `src/controllers/studio.controller.js`

### Step 6: Request ID Generation

**Code (studio.controller.js lines 305-306):**
```javascript
const requestId = getOrCreateRequestId(req);
const rid = shortId(requestId);
```

**Current Behavior:** Extracts or generates request ID for tracing. Used in all logs.

### Step 7: Safe JSON Parsing

**Code (studio.controller.js line 328):**
```javascript
const parseResult = parseStudioJsonSafely(req.body);
```

**Three-Step Fallback:**
1. Try `JSON.parse()` (lines 90-93)
2. Try URL-encoded parsing (lines 72-86)
3. Try regex extraction (lines 100-150)

**Output:**
```javascript
{
  success: true,
  payload: { From: '...', Body: '...', ... }
}
```

or

```javascript
{
  success: false,
  error: 'Could not parse...'
}
```

### Step 8: Parse Failure Handling

**Code (studio.controller.js lines 330-341):**
```javascript
if (!parseResult.success) {
  console.error(`[StudioWebhook] ❌ Failed to parse payload: ${parseResult.error}`);
  return res.status(200).json(buildStudioResponse({
    handoff: false,
    reply: "מצטער, לא הצלחתי לקרוא את ההודעה. אנא נסה שוב.",
    handoffMessage: null
  }));
}
```

**Current Behavior:** Returns 200 with safe fallback reply. Does not throw or return 4xx.

### Step 9: Payload Normalization

**Code (studio.controller.js line 344):**
```javascript
const payload = normalizeStudioPayload(parseResult.payload);
```

**Current Behavior:** Supports both PascalCase and lowercase field names.

**Output:**
```javascript
{
  from: 'whatsapp:+972557700847',
  body: 'Hello',
  waId: '972557700847',
  conversationSid: 'CHxxxx',
  flowSid: 'FWxxxx',
  executionSid: 'FNxxxx'
}
```

### Step 10: Field Validation

**Code (studio.controller.js lines 234-243):**
```javascript
if (!from || !messageBody) {
  console.error(`[StudioWebhook] ❌ Missing required fields: From or Body`);
  return res.status(200).json(buildStudioResponse({
    handoff: false,
    reply: "I'm sorry, I didn't receive your message properly. Could you please try again?",
    handoffMessage: null
  }));
}
```

**Current Behavior:** Returns 200 with safe fallback if required fields missing.

### Step 11: Phone Number Normalization

**Code (studio.controller.js line 246):**
```javascript
const normalizedPhone = from.replace('whatsapp:', '').replace('+', '').trim();
```

**Current Behavior:** `"whatsapp:+972557700847"` → `"972557700847"`

### Step 12: Dispatch to Studio Conversation Service

**Code (studio.controller.js line 255):**
```javascript
const response = await handleStudioMessage(normalizedPhone, messageBody, requestId);
```

**Service:** `handleStudioMessage` in `src/services/studio.conversation.service.js`

**Out of Scope:** State machine logic (documented in Topic 6)

**Return Value:**
```javascript
{
  handoff: false,
  reply: "bot reply message",
  handoff_message: null
}
```

### Step 13: Response Building

**Code (studio.controller.js lines 272-276):**
```javascript
return res.status(200).json(buildStudioResponse({
  handoff: response.handoff,
  reply: response.reply,
  handoffMessage: response.handoff_message
}));
```

**Response Format:**
```json
{
  "handoff": false,
  "reply": "bot reply message",
  "handoff_message": null
}
```

**Current Behavior:** Always returns 200 OK with JSON response.

### Step 14: Error Handling (Top-Level)

**Code (studio.controller.js lines 349-359):**
```javascript
try {
  // ... all processing
} catch (error) {
  console.error(`[StudioWebhook] ❌ Error processing Studio request:`, error);
  return res.status(200).json(buildStudioResponse({
    handoff: false,
    reply: "מצטער, נתקלתי בבעיה טכנית. אנא נסה שוב מאוחר יותר.",
    handoffMessage: null
  }));
}
```

**Current Behavior:** Returns 200 with safe fallback reply. Never throws or returns 5xx.

---

## Flow Comparison

| Step | Provider Webhook | Studio Webhook |
|------|------------------|----------------|
| Entry | `/whatsapp/webhook` | `/studio/bot-webhook` |
| Body Parser | `express.json()` (global) | `express.text()` (route-specific) |
| Rate Limiting | None | 60 req/min per IP |
| Authentication | Token validation (GET only) | Header secret |
| Immediate Response | 200 OK before processing | No (response after processing) |
| Parsing | Provider-specific (Meta/Twilio) | Safe JSON with fallbacks |
| Normalization | Provider abstraction | Manual normalization |
| Dispatch Target | `handleIncomingTextMessage()` | `handleStudioMessage()` |
| Response Body | `{ status: 'received' }` | `{ handoff, reply, handoff_message }` |
| Error Handling | Log and continue | Return safe fallback reply |

---

## Async Processing vs Synchronous Response

### Provider Webhook

**Pattern:** Respond first, process later

**Code (whatsapp.controller.js lines 38-39, 46-71):**
```javascript
// Always send 200 OK response immediately
res.status(200).json({ status: 'received' });

// ... then process messages asynchronously
for (const message of messages) {
  // ... processing
}
```

**Rationale:** Avoid webhook timeouts. Provider doesn't wait for processing results.

### Studio Webhook

**Pattern:** Process first, respond with results

**Code (studio.controller.js lines 255, 272-276):**
```javascript
const response = await handleStudioMessage(...);

return res.status(200).json(buildStudioResponse({
  handoff: response.handoff,
  reply: response.reply,
  handoffMessage: response.handoff_message
}));
```

**Rationale:** Studio needs bot reply to send to customer. Synchronous processing required.

---

## Logging Patterns

### Provider Webhook

**Logging:**
- Emoji-based: 📬, 📨, ✅, ⏭️, ❌
- Logs per message
- Logs final state after dispatch

**Example:**
```
📬 Processing 2 message(s)
📨 Message from 972501234567: Hello
✅ Conversation: phone=972501234567, session=abc123, state=AWAITING_LICENSE_PLATE
```

### Studio Webhook

**Logging:**
- Request ID prefix: `[StudioWebhook][rid:a1b2c3]`
- Detailed diagnostics: headers, body preview, extracted fields
- Bot processing results

**Example:**
```
[StudioWebhook][rid:a1b2] 📞 Received request from Twilio Studio
[StudioWebhook][rid:a1b2] 📨 User: 972557700847
[StudioWebhook][rid:a1b2] 💬 Message text (5 chars): "Hello"
[StudioWebhook][rid:a1b2] ✅ Bot processing complete
[StudioWebhook][rid:a1b2]    Handoff: NO
[StudioWebhook][rid:a1b2]    Reply: "שלום! אנא הכנס מספר רישוי..."
```

---

## What Happens After Dispatch

**Out of Scope for This Topic:**

- State machine transitions (Topic 6)
- Session/User creation and updates (Topic 6, 12)
- Handoff logic (Topic 7)
- Outbound message sending
- Async jobs (n8n, auto-links) (Topic 10, 11)

**Current Behavior:** Both flows dispatch to conversation services which handle state machine logic.

---

## Related Files

- **Routes:** `src/routes/whatsapp.routes.js`, `src/routes/studio.routes.js`
- **Controllers:** `src/controllers/whatsapp.controller.js`, `src/controllers/studio.controller.js`
- **Services:** `src/services/conversation.service.js`, `src/services/studio.conversation.service.js`
- **Providers:** `src/providers/MetaProvider.js`, `src/providers/TwilioProvider.js`
- **Middleware:** `src/middleware/studioAuth.js`

