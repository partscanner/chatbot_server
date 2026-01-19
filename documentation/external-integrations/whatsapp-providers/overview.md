# WhatsApp Providers — Overview

---

## Provider Abstraction

Backend supports two WhatsApp providers via abstraction layer: Meta WhatsApp Cloud API and Twilio WhatsApp API. Provider selection via `MESSAGING_PROVIDER` environment variable (`'meta'` or `'twilio'`).

Base class `MessagingProvider` defines common interface. Providers implement webhook verification, message parsing, and message sending with provider-specific logic.

---

## Provider Selection

File: `src/config/whatsapp.js`. Function `getMessagingProvider()` returns singleton instance based on `config.messagingProvider`.

Default is `'meta'` if not specified. Throws error for unknown provider names.

---

## Supported Operations

**Webhook verification:**
- GET requests for provider-specific verification handshake
- POST signature validation (Twilio - TODO, Meta - not required)

**Inbound message parsing:**
- Provider-specific payload structure normalization
- Message type detection (text, image, interactive button)
- Timestamp and sender extraction

**Outbound message sending:**
- Text messages via i18n system
- Interactive buttons (Meta only, Twilio falls back to text)
- Read receipts (Meta only)

---

## Differences by Provider

Meta uses nested webhook payload (`entry[].changes[].value.messages[]`). Twilio uses flat payload (`MessageSid`, `From`, `Body`).

Meta supports interactive buttons. Twilio uses text instructions ("Reply 1 or 2").

Meta sends 24-hour session messages. Twilio sends all via ContentSid templates (no 24-hour window).

Webhook verification: Meta uses `hub.verify_token` query parameter. Twilio requires HMAC-SHA256 signature validation (not implemented).

---

## Configuration

Both providers require:
- WhatsApp phone number ID or Twilio number
- API credentials (access token or account SID/auth token)
- Webhook URL for inbound messages

See Topic 4 for environment variables.

---

## Provider-Specific Files

`src/providers/MessagingProvider.js` — Base class with abstract methods
`src/providers/MetaProvider.js` — Meta WhatsApp Cloud API implementation
`src/providers/TwilioProvider.js` — Twilio WhatsApp API implementation
`src/config/whatsapp.js` — Provider factory and singleton management

