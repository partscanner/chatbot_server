# Data Contracts & Formats — WhatsApp Webhooks

---

## Meta WhatsApp Cloud API

### Webhook Payload Structure

**Nested format:** `entry[].changes[].value.messages[]`

**Example:**
```json
{
  "object": "whatsapp_business_account",
  "entry": [{
    "id": "123456789",
    "changes": [{
      "value": {
        "messaging_product": "whatsapp",
        "metadata": {
          "display_phone_number": "123456789",
          "phone_number_id": "987654321"
        },
        "contacts": [{
          "profile": { "name": "John Doe" },
          "wa_id": "972501234567"
        }],
        "messages": [{
          "from": "972501234567",
          "id": "wamid.ABC123...",
          "timestamp": "1609459200",
          "text": { "body": "Hello" },
          "type": "text"
        }]
      },
      "field": "messages"
    }]
  }]
}
```

**Required fields:**
- `object` — Must equal `"whatsapp_business_account"`
- `entry` — Array
- `entry[].changes` — Array
- `entry[].changes[].field` — Must equal `"messages"`
- `entry[].changes[].value.messages` — Array

**Validation:** Returns empty array if structure invalid. No error thrown.

Location: `src/providers/MetaProvider.js` (lines 110-185)

---

### Message Types

**Text message:**
```json
{
  "from": "972501234567",
  "id": "wamid.ABC123...",
  "timestamp": "1609459200",
  "type": "text",
  "text": { "body": "Hello" }
}
```

**Button reply:**
```json
{
  "from": "972501234567",
  "id": "wamid.ABC123...",
  "timestamp": "1609459200",
  "type": "interactive",
  "interactive": {
    "type": "button_reply",
    "button_reply": {
      "id": "button_1",
      "title": "Confirm"
    }
  }
}
```

**List reply:**
```json
{
  "from": "972501234567",
  "id": "wamid.ABC123...",
  "timestamp": "1609459200",
  "type": "interactive",
  "interactive": {
    "type": "list_reply",
    "list_reply": {
      "id": "list_item_1",
      "title": "Option 1"
    }
  }
}
```

**Unsupported types:** `image`, `audio`, `video`, `document` logged, not processed

---

### Fields Extracted

| Field | Source | Required | Notes |
|-------|--------|----------|-------|
| `messageId` | `message.id` | Yes | Provider message ID |
| `from` | `message.from` | Yes | Phone (digits only) |
| `timestamp` | `message.timestamp` | Yes | Unix seconds (string) |
| `text` | `message.text.body` | Text only | Message content |
| `text` | `message.interactive.button_reply.title` | Button | Button text |
| `text` | `message.interactive.list_reply.title` | List | List item text |
| `type` | Derived | Yes | `'text'`, `'button'`, `'list'` |

**Fields ignored:** `contacts`, `metadata`, `messaging_product`

---

## Twilio WhatsApp API

### Webhook Payload Structure

**Flat format:** All fields at root level

**Example:**
```json
{
  "MessageSid": "SMxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
  "From": "whatsapp:+972501234567",
  "To": "whatsapp:+972509999999",
  "Body": "Hello",
  "NumMedia": "0"
}
```

**Required fields:**
- `MessageSid` — Twilio message ID
- `From` — Sender phone with `whatsapp:` prefix

**Validation:** Returns empty array if `MessageSid` or `From` missing.

Location: `src/providers/TwilioProvider.js` (lines 97-142)

---

### Message Types

**Text message:**
- `Body` present
- `NumMedia` is `"0"` or undefined

**Media message:**
- `NumMedia` > 0
- Currently unsupported (returns empty array)

**No interactive support:** Twilio WhatsApp API does not support buttons/lists

---

### Fields Extracted

| Field | Source | Required | Notes |
|-------|--------|----------|-------|
| `messageId` | `MessageSid` | Yes | Twilio message SID |
| `from` | `From` | Yes | Phone (normalized) |
| `timestamp` | Generated | N/A | `Date.now().toString()` |
| `text` | `Body` | Text only | Message content |
| `type` | Always `'text'` | Yes | No interactive types |

**Fields ignored:** `To`, `AccountSid`, `MessagingServiceSid`

**Timestamp note:** Twilio does not provide timestamp in webhook, generated locally

---

## Phone Number Normalization

**Meta format:** Digits only
- Input: `"972501234567"`
- Output: `"972501234567"` (no change)

**Twilio format:** `whatsapp:+` prefix
- Input: `"whatsapp:+972501234567"`
- Normalization: Strip `whatsapp:` and `+`
- Output: `"972501234567"`

**Code:**
```javascript
From.replace('whatsapp:', '').replace('+', '')
```

Location: `src/providers/TwilioProvider.js` (line 118)

---

## Normalized Internal Format

All providers normalized to:

```javascript
{
  messageId: string,    // Provider-specific ID
  from: string,         // Digits only (e.g., "972501234567")
  timestamp: string,    // Unix milliseconds (string)
  text: string,         // Message text or button/list title
  type: string          // 'text' | 'button' | 'list'
}
```

Location: `src/providers/MetaProvider.js` (lines 154-171), `src/providers/TwilioProvider.js` (lines 122-128)

---

## Webhook Verification

**Meta:**
- GET request with query params
- `hub.mode` must equal `'subscribe'`
- `hub.verify_token` must match configured token
- Returns `hub.challenge` on success

**Twilio:**
- GET: Returns 200 with text
- POST: No signature validation (TODO)

Location: `src/providers/MetaProvider.js` (lines 73-104), `src/providers/TwilioProvider.js` (lines 78-91)

