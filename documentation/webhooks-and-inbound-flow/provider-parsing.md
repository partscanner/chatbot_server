# Webhooks & Inbound Flow — Provider Parsing

**Last Updated:** January 5, 2026

---

## Provider Payload Differences

**Three distinct payload structures:**
1. Meta WhatsApp Cloud API (nested)
2. Twilio WhatsApp API (flat)
3. Twilio Studio (flat, malformed JSON possible)

---

## Meta WhatsApp Cloud API

### Payload Structure

**Nested format:** `entry` → `changes` → `value` → `messages`

**Code Path:** `src/providers/MetaProvider.js`, lines 110-185

**Example Payload:**
```json
{
  "object": "whatsapp_business_account",
  "entry": [
    {
      "id": "123456789",
      "changes": [
        {
          "value": {
            "messaging_product": "whatsapp",
            "metadata": {
              "display_phone_number": "123456789",
              "phone_number_id": "987654321"
            },
            "contacts": [
              {
                "profile": {
                  "name": "John Doe"
                },
                "wa_id": "972501234567"
              }
            ],
            "messages": [
              {
                "from": "972501234567",
                "id": "wamid.ABC123...",
                "timestamp": "1609459200",
                "text": {
                  "body": "Hello"
                },
                "type": "text"
              }
            ]
          },
          "field": "messages"
        }
      ]
    }
  ]
}
```

### Validation Steps

**Code (MetaProvider.js lines 114-149):**

1. Check `body.object === 'whatsapp_business_account'`
2. Validate `body.entry` is array
3. For each entry, validate `entry.changes` is array
4. For each change, check `change.field === 'messages'`
5. Extract `change.value.messages` array
6. For each message, normalize to standard format

**Current Behavior:** Returns empty array if any validation fails. Logs warnings but does not throw.

### Message Types Supported

**Code (MetaProvider.js lines 151-172):**

**Text:** `message.type === 'text'`
- Extracts `message.text.body`

**Button:** `message.type === 'interactive' && message.interactive.type === 'button_reply'`
- Extracts `message.interactive.button_reply.id`
- Extracts `message.interactive.button_reply.title`

**List:** `message.type === 'interactive' && message.interactive.type === 'list_reply'`
- Extracts `message.interactive.list_reply.id`
- Extracts `message.interactive.list_reply.title`

**Other:** Types like `image`, `audio`, `video`, `document` logged as unsupported

### Normalized Output

**Code (MetaProvider.js lines 154-161, 165-171):**

```javascript
{
  messageId: message.id,
  from: message.from,
  timestamp: message.timestamp,
  text: message.text.body,        // or button/list title
  type: 'text'                    // or 'button' or 'list'
}
```

**Phone Number Format:** Digits only (e.g., `"972501234567"`)

---

## Twilio WhatsApp API

### Payload Structure

**Flat format:** All fields at root level

**Code Path:** `src/providers/TwilioProvider.js`, lines 97-142

**Example Payload:**
```json
{
  "MessageSid": "SMxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
  "From": "whatsapp:+972501234567",
  "To": "whatsapp:+972509999999",
  "Body": "Hello",
  "NumMedia": "0"
}
```

### Validation Steps

**Code (TwilioProvider.js lines 101-113):**

1. Check `body` is object
2. Validate `MessageSid` exists
3. Validate `From` exists
4. Check `Body` exists and `NumMedia` is '0' (text message)

**Current Behavior:** Returns empty array if validation fails. Logs warnings.

### Message Types Supported

**Text Only:** `Body` present and `NumMedia === '0'`

**Media Messages:** `NumMedia > 0` logged as TODO, returns empty array

**No Interactive Support:** Twilio WhatsApp API does not support Meta-style buttons/lists

### Normalized Output

**Code (TwilioProvider.js lines 122-128):**

```javascript
{
  messageId: MessageSid,
  from: From.replace('whatsapp:', '').replace('+', ''),
  timestamp: Date.now().toString(),  // Generated locally (Twilio doesn't provide)
  text: Body,
  type: 'text'
}
```

**Phone Number Format:** `"whatsapp:+972501234567"` → `"972501234567"`

**Timestamp:** Generated locally with `Date.now()` (Twilio webhook doesn't include timestamp)

---

## Twilio Studio

### Payload Structure

**Flat format with PascalCase or lowercase**

**Code Path:** `src/controllers/studio.controller.js`, lines 166-175

**Example Payload (PascalCase):**
```json
{
  "From": "whatsapp:+972557700847",
  "Body": "Hello",
  "WaId": "972557700847",
  "ConversationSid": "CHxxxx",
  "FlowSid": "FWxxxx",
  "ExecutionSid": "FNxxxx"
}
```

**Example Payload (lowercase - legacy):**
```json
{
  "from": "whatsapp:+972557700847",
  "body": "Hello",
  "wa_id": "972557700847",
  "conversation_sid": "CHxxxx",
  "studio_flow_sid": "FWxxxx",
  "studio_execution_sid": "FNxxxx"
}
```

### Malformed JSON Issue

**Problem:** Twilio Studio sometimes sends JSON with raw (unescaped) newlines in string fields.

**Code Comment (studio.controller.js lines 13-23):**
"PROBLEM: Twilio Studio sometimes sends JSON where the 'body' field contains raw newline characters (not escaped as \n). This is technically invalid JSON and causes express.json() to throw: 'SyntaxError: Bad control character in string literal in JSON'"

**Example Malformed Payload:**
```json
{
  "from": "whatsapp:+972545908505",
  "body": "9693967
  מכסה (פקק) למיכל דלק"
}
```

**Note:** The newline after `9693967` is a raw newline character, not `\n`.

### Safe Parsing Strategy

**Code Path:** `studio.controller.js`, lines 47-156

**Three-Step Fallback:**

**Step 1: Normal JSON.parse()**

**Code (lines 90-93):**
```javascript
try {
  const payload = JSON.parse(trimmed);
  return { success: true, payload };
} catch (err) {
  // Continue to fallback
}
```

**Step 2: URL-Encoded Parsing**

**Code (lines 72-86):**
```javascript
const params = new URLSearchParams(trimmed);
const payload = {};
for (const [key, value] of params) {
  payload[key] = value;
}
```

**Current Behavior:** Handles form-encoded data (if Content-Type mismatched)

**Step 3: Regex Extraction**

**Code (lines 100-150):**
```javascript
// Extract "from" or "From" field
const fromMatch = trimmed.match(/"(?:from|From)"\s*:\s*"([^"]+)"/);

// Extract "body" field - handles raw newlines
const bodyKeyMatch = trimmed.match(/"(?:body|Body)"\s*:\s*"/);
// ... complex logic to find closing quote
```

**Current Behavior:** Extracts key fields (`from`, `body`, `waId`) using regex. Preserves raw newlines in body text (they're what the user typed).

### Field Normalization

**Code (studio.controller.js lines 166-175):**

```javascript
function normalizeStudioPayload(body) {
  return {
    from: body.From || body.from,
    body: body.Body || body.body,
    waId: body.WaId || body.wa_id,
    conversationSid: body.ConversationSid || body.conversation_sid,
    flowSid: body.FlowSid || body.studio_flow_sid,
    executionSid: body.ExecutionSid || body.studio_execution_sid
  };
}
```

**Current Behavior:** Supports both PascalCase (Twilio standard) and lowercase (backward compatibility).

### Phone Number Normalization

**Code (studio.controller.js line 246):**

```javascript
const normalizedPhone = from.replace('whatsapp:', '').replace('+', '').trim();
```

**Current Behavior:** `"whatsapp:+972557700847"` → `"972557700847"`

---

## Normalization Summary

### Common Normalized Format

**All providers normalized to:**
```javascript
{
  messageId: string,     // Provider-specific ID
  from: string,          // Digits only (e.g., "972501234567")
  timestamp: string,     // Unix timestamp in milliseconds
  text: string,          // Message text or button/list title
  type: string           // 'text' | 'button' | 'list'
}
```

### Phone Number Normalization

**Transformations:**
- `"whatsapp:+972501234567"` → `"972501234567"`
- `"+972501234567"` → `"972501234567"`
- `"972501234567"` → `"972501234567"` (no change)

**Pattern:** Strip `"whatsapp:"` prefix and `"+"` prefix, leaving only digits.

### Timestamp Handling

**Meta:** Provides `message.timestamp` (Unix timestamp in seconds, as string)
**Twilio:** Does not provide timestamp, generated locally with `Date.now().toString()`
**Studio:** Not part of normalized format (Studio flow doesn't need it)

---

## Parsing Entry Points

### Provider Webhook

**Entry:** `whatsapp.controller.js`, line 36

**Code:**
```javascript
const messages = messagingProvider.parseWebhook(body);
```

**Current Behavior:** Delegates to provider's `parseWebhook()` method. Returns array of normalized messages.

### Studio Webhook

**Entry:** `studio.controller.js`, line 328

**Code:**
```javascript
const parseResult = parseStudioJsonSafely(req.body);
const payload = normalizeStudioPayload(parseResult.payload);
```

**Current Behavior:** Safe parse, then normalize. Does not use provider abstraction.

---

## Empty Results Handling

### Provider Webhook

**Code (whatsapp.controller.js lines 41-44):**
```javascript
if (messages.length === 0) {
  console.log('📭 No actionable messages in webhook');
  return;
}
```

**Current Behavior:** Logs and returns (no error). Response already sent (200 OK).

**Reasons for Empty Results:**
- Invalid payload structure
- Non-actionable message types (status updates, read receipts)
- Media messages (not yet supported for Twilio)

### Studio Webhook

**Code (studio.controller.js lines 330-341):**
```javascript
if (!parseResult.success) {
  console.error(`[StudioWebhook] ❌ Failed to parse payload: ${parseResult.error}`);
  // Return 200 with safe fallback
  return res.status(200).json(buildStudioResponse({
    handoff: false,
    reply: "מצטער, לא הצלחתי לקרוא את ההודעה. אנא נסה שוב.",
    handoffMessage: null
  }));
}
```

**Current Behavior:** Returns 200 with error message in Hebrew. Does not break Studio flow.

---

## Message Type Filtering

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

**Current Behavior:** Only `type === 'text'` messages processed. Others logged and skipped.

**Note:** Button and list messages normalized to `type: 'text'` with button/list title as text (Meta only).

---

## Provider-Specific Quirks

### Meta

**Statuses:** Webhook also receives status updates (`"status"` messages). These are ignored during parsing (not added to messages array).

**Interactive Messages:** Button and list replies normalized to text messages with title as text content.

### Twilio

**No Timestamp:** Timestamp generated locally, not from provider.

**No Interactive:** Twilio WhatsApp API doesn't support Meta-style buttons/lists. Messages are plain text only.

**Media TODO:** Media messages (images, audio, etc.) logged but not processed.

### Studio

**Malformed JSON:** Raw newlines in `body` field require special parsing.

**PascalCase vs lowercase:** Both formats supported for backward compatibility.

**No Direct Message ID:** Studio flow doesn't provide WhatsApp message ID. Not needed for Studio response.

---

## Parsing Error Handling

**Provider Webhook:** Logs warnings, returns empty array, continues processing other messages in webhook.

**Studio Webhook:** Returns 200 with safe fallback reply (Hebrew error message). Does not throw or return 4xx/5xx.

**Philosophy:** Never break provider's webhook by throwing errors or returning non-2xx status.

---

## Related Files

- **Provider Abstraction:** `src/config/whatsapp.js`
- **Meta Provider:** `src/providers/MetaProvider.js`
- **Twilio Provider:** `src/providers/TwilioProvider.js`
- **Studio Controller:** `src/controllers/studio.controller.js`
- **Webhook Controller:** `src/controllers/whatsapp.controller.js`

