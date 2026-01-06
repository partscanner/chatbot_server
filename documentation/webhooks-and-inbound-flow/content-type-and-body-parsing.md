# Webhooks & Inbound Flow — Content-Type and Body Parsing

**Last Updated:** January 5, 2026

---

## Why Different Parsers

**Two distinct parsing strategies:**
1. Global `express.json()` for standard webhooks
2. Route-specific `express.text()` for Studio webhook

**Reason:** Twilio Studio sometimes sends malformed JSON that crashes standard JSON parser.

---

## Studio Malformed JSON Problem

### The Issue

**Code Comment (studio.routes.js lines 11-25):**
"Twilio Studio sometimes sends JSON payloads where the 'body' field contains raw newline characters (not escaped as \n). This is invalid JSON and causes express.json() to throw: 'SyntaxError: Bad control character in string literal'"

**Example Problematic Payload:**
```json
{
  "from": "whatsapp:+972545908505",
  "body": "9693967
  מכסה (פקק) למיכל דלק"
}
```

**Problem:** The newline after `9693967` is a literal newline character (ASCII 10), not the two-character escape sequence `\n`.

**JSON Specification:** String literals cannot contain unescaped control characters (U+0000 through U+001F), including newlines.

**Result with `express.json()`:**
```
SyntaxError: Bad control character in string literal in JSON at position 78
```

### Why Twilio Sends This

**Not documented in code.** Observations:
- Occurs with multi-line user messages in WhatsApp
- Studio captures message exactly as typed
- Studio's JSON encoder does not escape newlines properly

**Frequency:** Production logs show this happens regularly with Hebrew messages containing line breaks.

---

## Studio Route Body Parsing Solution

### Step 1: Use express.text()

**Code (studio.routes.js line 42):**
```javascript
const studioTextParser = express.text({ type: '*/*', limit: '1mb' });
```

**Current Behavior:**
- Parses body as text string to `req.body`
- Accepts any Content-Type (`type: '*/*'`)
- Maximum body size: 1 MB

**Result:** `req.body` is a string, not an object.

### Step 2: Mount Studio Routes Early

**Code (app.js lines 58-68):**
```javascript
// CRITICAL: Studio routes MUST be mounted BEFORE global body parsers
app.use(mountPath('/studio'), studioRoutes);
routeGroups.studio = 1;

// Global body parsers for all OTHER routes
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
```

**Order:**
1. Studio routes mounted
2. Global parsers added
3. Other routes mounted

**Current Behavior:** Studio routes use only their own parser. Global parsers apply to all subsequent routes.

### Step 3: Safe Manual Parsing in Controller

**Code (studio.controller.js):** `parseStudioJsonSafely()` function (lines 47-156)

**Three-Step Strategy:**

**Attempt 1: Normal JSON.parse()**
```javascript
try {
  const payload = JSON.parse(trimmed);
  return { success: true, payload };
} catch (err) {
  // Continue to fallback
}
```

**Attempt 2: URL-Encoded Parsing**
```javascript
const params = new URLSearchParams(trimmed);
const payload = {};
for (const [key, value] of params) {
  payload[key] = value;
}
```

**Attempt 3: Regex Extraction**
```javascript
// Extract "from" field
const fromMatch = trimmed.match(/"(?:from|From)"\s*:\s*"([^"]+)"/);

// Extract "body" field with raw newlines
// Complex logic to find closing quote
```

**Current Behavior:** Returns `{ success: true, payload }` or `{ success: false, error }`.

---

## Provider Webhook Body Parsing

### Standard JSON Parsing

**Parser:** `express.json()` (global middleware)

**Code (app.js lines 72-73):**
```javascript
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
```

**Current Behavior:**
- Parses JSON body to `req.body` object
- Throws if JSON invalid
- Express error handler returns 400 Bad Request

### Why Global Parser Works

**Meta Payloads:** Always well-formed JSON with properly escaped strings

**Twilio Standard Webhook Payloads:** Also well-formed JSON

**Studio Payloads:** DO NOT go through provider webhook endpoint

---

## Consequences of Misconfiguration

### If Studio Routes Use express.json()

**Scenario:** Studio routes mounted after global `express.json()`

**Result:** Malformed JSON throws `SyntaxError` in body parser

**Express Behavior:** Returns 400 Bad Request to Twilio

**Studio Behavior:**
- Receives 400 error
- May retry (depending on Studio flow configuration)
- Customer sees no bot response or error

**Production Impact:** Bot appears broken for customers sending multi-line messages.

### If Provider Webhook Routes Use express.text()

**Scenario:** Provider webhook routes use `express.text()`

**Result:** `req.body` is string, not object

**Code Impact:**
```javascript
const messages = messagingProvider.parseWebhook(body);
// body is string, not object
// Provider parseWebhook() expects object
```

**Provider Parsing:** Validation fails (checks `typeof body === 'object'`), returns empty messages array

**Result:** All messages ignored, customers receive no responses.

---

## Body Parser Configuration Details

### express.json()

**Type:** `application/json` only (by default)

**Options:**
```javascript
express.json()
// Defaults: { limit: '100kb', type: 'application/json' }
```

**Current Behavior:** Parses JSON to JavaScript object. Throws on invalid JSON.

### express.text()

**Type:** Configurable (Studio uses `'*/*'`)

**Options:**
```javascript
express.text({ type: '*/*', limit: '1mb' })
```

**Current Behavior:** Parses body to string regardless of Content-Type.

### express.urlencoded()

**Type:** `application/x-www-form-urlencoded`

**Options:**
```javascript
express.urlencoded({ extended: true })
```

**Current Behavior:** Parses URL-encoded form data to object.

**Used For:** Fallback in Studio parsing (Attempt 2).

---

## Content-Type Headers

### Provider Webhook

**Expected:** `Content-Type: application/json`

**Meta:** Always sends `application/json`

**Twilio:** Always sends `application/json`

**Validation:** None (relies on Express default behavior)

### Studio Webhook

**Expected:** `text/plain` or `application/json`

**Parser Configuration:** `type: '*/*'` (accepts any)

**Current Behavior:** Parses regardless of Content-Type header.

**Rationale:** Twilio Studio inconsistent about Content-Type header. Parser accepts any to avoid failures.

---

## Parsing Order and Middleware Stack

### Full Middleware Order (app.js)

1. **Trust proxy setting** (line 40)
2. **Request logging** (lines 42-46)
3. **CORS middleware** (line 48)
4. **Studio routes** (line 68) ← Has own `express.text()` parser
5. **Global body parsers** (lines 72-73) ← `express.json()`, `express.urlencoded()`
6. **Health endpoints** (lines 77-127)
7. **Application routes** (lines 191-202) ← Use global parsers
8. **Error handlers** (lines 229-256)

**Critical:** Studio routes (step 4) mounted before global parsers (step 5).

---

## Route-Specific Parser Pattern

**Code (studio.routes.js line 120):**
```javascript
router.post('/bot-webhook', studioTextParser, studioLimiter, studioAuth, handleStudioBotWebhookSafe);
```

**Middleware Chain:**
1. `studioTextParser` - Parse body as text
2. `studioLimiter` - Rate limit
3. `studioAuth` - Authenticate
4. `handleStudioBotWebhookSafe` - Handle request

**Pattern:** Route-specific parser applied before other middleware.

---

## Body Size Limits

### Global JSON Parser

**Default:** 100 KB (Express default)

**Not explicitly configured in code.**

### Studio Text Parser

**Configured:** 1 MB

**Code (studio.routes.js line 42):**
```javascript
const studioTextParser = express.text({ type: '*/*', limit: '1mb' });
```

**Rationale:** User messages can be long (multi-line part descriptions).

---

## Error Responses

### express.json() Errors

**Error Type:** `SyntaxError` thrown by JSON.parse()

**Express Behavior:** Caught by global error handler

**Response:** 400 Bad Request with error message

**Example:**
```json
{
  "error": "Bad Request",
  "message": "Unexpected token in JSON at position 78"
}
```

### Studio Safe Parsing Errors

**Error Type:** Custom `{ success: false, error: '...' }`

**Controller Behavior:** Returns 200 with safe fallback

**Response:**
```json
{
  "handoff": false,
  "reply": "מצטער, לא הצלחתי לקרוא את ההודעה. אנא נסה שוב.",
  "handoff_message": null
}
```

**Rationale:** Never return 4xx/5xx to Studio. Always provide fallback reply.

---

## Preserving Raw Newlines

**Studio Regex Extraction (lines 110-136):**

**Critical Detail:** Raw newlines in body are preserved, not escaped.

**Code Comment (line 133):**
"Extract the body, preserving newlines (they're actually what the user typed)"

**Example:**
- User types: `"9693967\nמכסה"`
- Extracted body: `"9693967\nמכסה"` (with actual newline character)
- Passed to state machine as-is

**Current Behavior:** State machine receives multi-line text exactly as user typed it.

---

## Testing Malformed JSON

**Cannot be tested with standard HTTP clients** (Postman, curl) because they send well-formed JSON.

**Production Observation:** Documented in code comments from actual Studio webhook logs.

**Example from Production (studio.controller.js lines 17-23):**
```
{
  "from": "whatsapp:+972545908505",
  "body": "9693967
  מכסה (פקק) למיכל דלק"
}
```

---

## Summary

| Aspect | Provider Webhook | Studio Webhook |
|--------|------------------|----------------|
| Parser | `express.json()` | `express.text()` |
| Parser Scope | Global | Route-specific |
| Content-Type | `application/json` | Any (`*/*`) |
| Body Size Limit | 100 KB (default) | 1 MB |
| Parsing Strategy | Standard | Three-step fallback |
| Invalid JSON | 400 error | Safe fallback reply |
| Mount Order | After global parsers | Before global parsers |
| Rationale | Standard REST API | Handle malformed JSON |

---

## Related Files

- **App Setup:** `src/app.js`
- **Studio Routes:** `src/routes/studio.routes.js`
- **Studio Controller:** `src/controllers/studio.controller.js`
- **Provider Routes:** `src/routes/whatsapp.routes.js`

