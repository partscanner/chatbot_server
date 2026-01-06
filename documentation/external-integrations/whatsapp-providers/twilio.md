# WhatsApp Providers — Twilio WhatsApp API

---

## Implementation

File: `src/providers/TwilioProvider.js`. Class `TwilioProvider` extends `MessagingProvider`.

Uses Twilio's WhatsApp API. Requires account SID, auth token, and WhatsApp-enabled phone number.

---

## Webhook Verification

GET request handling (lines 50-63): Returns 200 with text "Twilio webhook endpoint". No signature validation for GET.

POST signature validation: TODO (code comment line 62). Should use `twilio.validateRequest()` with `X-Twilio-Signature` header. Currently returns `false` (not handled).

---

## Webhook Parsing

Flat payload structure. Fields mapped directly:
- `Body.MessageSid` → `messageId`
- `Body.From` → `from` (phone number with `whatsapp:` prefix stripped)
- `Body.Body` → `text`
- `Body.NumMedia` → determines if image message

Text messages: `NumMedia` is `'0'` or undefined, type = `'text'`

Image messages: `NumMedia` > 0, type = `'image'`. Additional fields parsed:
- `Body.MediaUrl0` → `imageUrl`
- `Body.MediaContentType0` → `mimeType`
- `Body.Caption` → `caption` (if present)

Unknown message types default to `type: 'unknown'`.

---

## Message Sending

**Text messages** (lines 99-132):
- Uses Twilio SDK: `twilioClient.messages.create()`
- Parameters: `from: twilioNumber`, `to: 'whatsapp:' + recipientPhone`, `body`
- No ContentSid used (sends text directly)
- Returns `{ success, messageId: message.sid, data: message }` or `{ success: false, error }`

**Vehicle choice messages** (lines 134-178):
- Falls back to text-based instructions (no interactive buttons)
- Message format: "Vehicle details\n\nReply: 1 to confirm, 2 to change"
- Same `twilioClient.messages.create()` call as text messages

**Read receipts** (lines 180-186):
- Not supported by Twilio WhatsApp API
- Returns `{ success: true }` immediately (no-op)

---

## Configuration

Required environment variables (from Topic 4):
- `TWILIO_ACCOUNT_SID` — Twilio account SID
- `TWILIO_AUTH_TOKEN` — Twilio auth token
- `TWILIO_WHATSAPP_NUMBER` — Twilio WhatsApp-enabled number (format: `whatsapp:+1234567890`)

Constructor validates all required fields. Throws error if missing. Creates Twilio SDK client instance.

---

## Phone Number Format

Inbound: Strips `whatsapp:` prefix from `From` field. Stores clean E.164 format.

Outbound: Adds `whatsapp:` prefix to recipient phone when calling Twilio API.

---

## Error Handling

Twilio SDK errors caught and logged. Returns `{ success: false, error: error.message }` on failure.

No retries (handled at conversation service level).

---

## Known Limitations

Signature validation not implemented (line 62 TODO). POST webhooks not verified.

No interactive button support. Falls back to text instructions.

No read receipt support.

---

## Code Locations

- `src/providers/TwilioProvider.js` — Full implementation (190 lines)
- Lines 50-63: Webhook verification (GET only, POST TODO)
- Lines 72-95: Webhook parsing
- Lines 99-132: Text message sending
- Lines 134-178: Vehicle choice (text fallback)
- Lines 180-186: Read receipts (no-op)

