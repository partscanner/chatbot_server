# WhatsApp Providers — Meta WhatsApp Cloud API

---

## Implementation

File: `src/providers/MetaProvider.js`. Class `MetaProvider` extends `MessagingProvider`.

Uses Meta's WhatsApp Cloud API (graph.facebook.com). Requires phone number ID, access token, and verify token.

---

## Webhook Verification

GET request verification (lines 49-67). Checks query parameters:
- `hub.mode` must equal `'subscribe'`
- `hub.verify_token` must match configured verify token
- Returns `hub.challenge` value if valid

Responds 200 with challenge on success, 403 on failure.

---

## Webhook Parsing

Nested payload structure:

```
body.entry[].changes[].value.messages[]
```

Each message extracted from nested array. Fields mapped to normalized format:
- `messages[].id` → `messageId`
- `messages[].from` → `from` (phone number)
- `messages[].timestamp` → `timestamp`
- `messages[].type` → `type` (`'text'`, `'image'`, `'interactive'`, etc.)

Text messages: `messages[].text.body` → `text`

Interactive button replies: `messages[].interactive.button_reply.id` → `originalButtonId`, `messages[].interactive.button_reply.title` → `originalButtonTitle`

List replies: `messages[].interactive.list_reply.id` → `originalButtonId`, `messages[].interactive.list_reply.title` → `originalButtonTitle`

Image messages: `messages[].image.id` → `imageId`, `messages[].image.caption` → `caption`, `messages[].image.mime_type` → `mimeType`

Statuses (`delivered`, `read`, `sent`) ignored. Only processes message objects.

---

## Message Sending

**Text messages** (lines 139-169):
- POST to `https://graph.facebook.com/v17.0/{phoneNumberId}/messages`
- Headers: `Authorization: Bearer {accessToken}`, `Content-Type: application/json`
- Body: `{ messaging_product: 'whatsapp', to, type: 'text', text: { body } }`
- Returns `{ success, messageId, data }` or `{ success: false, error }`

**Interactive buttons** (lines 171-229):
- Same endpoint as text messages
- Body: `{ messaging_product: 'whatsapp', to, type: 'interactive', interactive: { type: 'button', body: { text }, action: { buttons } } }`
- Buttons array: max 3 buttons with `id` and `title` fields
- Used for vehicle choice messages (reuse vs. change)

**Read receipts** (lines 231-254):
- POST to same messages endpoint
- Body: `{ messaging_product: 'whatsapp', status: 'read', message_id }`
- Sends read receipt for inbound message

---

## Configuration

Required environment variables (from Topic 4):
- `META_PHONE_NUMBER_ID` — WhatsApp phone number ID
- `META_ACCESS_TOKEN` — Meta API access token
- `META_WEBHOOK_VERIFY_TOKEN` — Token for webhook verification
- `META_API_VERSION` — API version (default: `'v17.0'`)

Constructor validates all required fields. Throws error if missing.

---

## Error Handling

HTTP errors logged with status code and response body. Returns `{ success: false, error: message }` on failure.

Network errors caught and logged. No retries (handled at conversation service level).

---

## Code Locations

- `src/providers/MetaProvider.js` — Full implementation (254 lines)
- Lines 49-67: Webhook verification
- Lines 78-133: Webhook parsing
- Lines 139-169: Text message sending
- Lines 171-229: Interactive button sending
- Lines 231-254: Read receipts

