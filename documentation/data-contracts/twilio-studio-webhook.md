# Data Contracts & Formats — Twilio Studio Webhook

---

## Endpoint

**Path:** `/studio/bot-webhook`

**Method:** POST

**Content-Type:** `text/plain` or `application/json`

**Body Parser:** `express.text()` (custom)

Location: `src/routes/studio.routes.js` (line 42), `src/controllers/studio.controller.js`

---

## Why `express.text()`

Studio sometimes sends invalid JSON with raw newlines in `body` field.

**Example malformed JSON:**
```json
{
  "from": "whatsapp:+972545908505",
  "body": "9693967
מכסה (פקק) למיכל דלק"
}
```

Standard `express.json()` throws `SyntaxError: Bad control character in string literal`.

**Solution:** Parse as text, handle manually with fallback regex extraction.

Location: `src/routes/studio.routes.js` (lines 11-42), `src/controllers/studio.controller.js` (lines 57-156)

---

## Request Payload

**Standard format:**
```json
{
  "From": "whatsapp:+972557700847",
  "Body": "message text",
  "WaId": "972557700847",
  "ConversationSid": "CHxxxx",
  "FlowSid": "FWxxxx",
  "ExecutionSid": "FNxxxx"
}
```

**Field casing:** Supports both PascalCase and lowercase

| Field (PascalCase) | Field (lowercase) | Required | Notes |
|--------------------|-------------------|----------|-------|
| `From` | `from` | Yes | Phone with `whatsapp:` prefix |
| `Body` | `body` | Yes | Message text |
| `WaId` | `wa_id` | No | WhatsApp ID |
| `ConversationSid` | `conversation_sid` | No | Twilio conversation ID |
| `FlowSid` | `studio_flow_sid` | No | Studio flow ID |
| `ExecutionSid` | `studio_execution_sid` | No | Studio execution ID |

**Normalization function:** `normalizeStudioPayload(body)`

Location: `src/controllers/studio.controller.js` (lines 166-175)

---

## Parsing Strategy

**Step 1:** Try `JSON.parse()` on trimmed body

**Step 2:** If fails, try URL-encoded parsing (`URLSearchParams`)

**Step 3:** If fails, regex extraction of key fields

**Regex extraction:**
- Finds `"from"` or `"From"` field
- Finds `"body"` or `"Body"` field (handles raw newlines)
- Preserves newlines as-is (user-typed content)

**Code:** `parseStudioJsonSafely(rawBody)`

Location: `src/controllers/studio.controller.js` (lines 57-156)

---

## Response Contract

**Structure:**
```json
{
  "success": true,
  "handoff": false,
  "reply": "bot reply text",
  "handoff_message": null
}
```

**Fields:**

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `success` | boolean | Yes | Always `true` if processed |
| `handoff` | boolean | Yes | Whether to transfer to human |
| `reply` | string | Yes | Text Studio should send |
| `handoff_message` | string | No | Message for agent (if handoff) |

**Required:** Studio MUST send `reply` even when `handoff=true`

**Code:** `buildStudioResponse({ handoff, reply, handoffMessage })`

Location: `src/controllers/studio.controller.js` (lines 206-212)

---

## Headers

**Request:**
- `X-Studio-Secret` — Optional shared secret for authentication
- `Content-Type` — `text/plain` or `application/json`

**Response:**
- `Content-Type: application/json`

**Authentication:** Validated by `studioAuth` middleware if `STUDIO_WEBHOOK_SECRET` configured

Location: `src/middleware/studioAuth.js`, `src/routes/studio.routes.js` (line 120)

---

## Phone Number Normalization

**Input:** `"whatsapp:+972557700847"`

**Normalization:**
```javascript
from.replace('whatsapp:', '').replace('+', '').trim()
```

**Output:** `"972557700847"`

Location: `src/controllers/studio.controller.js` (line 246)

---

## Error Handling

**Parse failure:** Returns 500 with safe fallback response

**Fallback response:**
```json
{
  "success": true,
  "handoff": false,
  "reply": "Sorry, something went wrong. Please try again.",
  "handoff_message": null
}
```

**Rate limiting:** 60 requests/minute per IP (429 if exceeded)

Location: `src/routes/studio.routes.js` (lines 53-76), `src/controllers/studio.controller.js` (lines 303-360)

---

## Fields Not Validated

**Passed through but not used:**
- `ConversationSid` / `conversation_sid`
- `FlowSid` / `studio_flow_sid`
- `ExecutionSid` / `studio_execution_sid`
- `WaId` / `wa_id`

**Only extracted for logging, not persisted or validated.**

