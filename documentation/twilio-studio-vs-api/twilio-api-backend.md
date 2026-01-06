# Twilio Studio vs Twilio API — Twilio API (Backend)

---

## What the Twilio API Provides

Programmatic interface for sending messages directly from backend without Studio. Uses Twilio SDK (`twilio` npm package).

---

## When Backend Uses Twilio API

**Three scenarios:**
1. Agent replies (dashboard)
2. Worker results (async auto-links)
3. Direct webhook flow (`/whatsapp/webhook`)

**Not used:** Studio webhook flow (Studio sends messages)

---

## Provider Abstraction Layer

**MessagingProvider interface:**
- Base: `src/providers/MessagingProvider.js`
- Implementations: `TwilioProvider`, `MetaProvider`
- Switch via `MESSAGING_PROVIDER` environment variable
- Provider-specific credentials loaded based on `APP_ENV`

---

## TwilioProvider Implementation

File: `src/providers/TwilioProvider.js`

**Initialization:**
```javascript
this.client = twilio(accountSid, authToken);
```

**Send:**
```javascript
const message = await this.client.messages.create({
  from: 'whatsapp:+...',
  to: 'whatsapp:+...',
  body: messageText
});
```

Returns: `{ success, messageId, data }` or `{ success: false, blocked, reason }`

---

## Message Sending Methods

**sendTextMessage (i18n):**
- Method: `TwilioProvider.sendTextMessage(recipientPhone, messageKey, params, language)`
- Used by: Bot flows
- Includes: SAFE_SEND guard check
- Location: `src/providers/TwilioProvider.js` (lines 164-237)

**sendRawTextMessage (via services):**
- Services: `AgentMessagingService`, `HumanReplyService`, `OutboundMessageService`
- Used by: Agents, worker, direct webhook
- Location: `src/services/agent.messaging.service.js`, `human.reply.service.js`, `outbound.message.service.js`

---

## Provider Switching

**Runtime selection:**
```javascript
const provider = config.messagingProvider === 'meta'
  ? new MetaProvider()
  : new TwilioProvider();
```

- `MESSAGING_PROVIDER` = `twilio` or `meta`
- Twilio: Requires Twilio credentials and number
- Meta: Requires Meta credentials and Business Account
- Studio only works with Twilio

---

## Credentials Configuration

**Twilio credentials (environment-specific):**
- `TWILIO_ACCOUNT_SID_DEV` / `TWILIO_ACCOUNT_SID_PROD`
- `TWILIO_AUTH_TOKEN_DEV` / `TWILIO_AUTH_TOKEN_PROD`
- `TWILIO_WHATSAPP_NUMBER_DEV` / `TWILIO_WHATSAPP_NUMBER_PROD`

Loaded based on `APP_ENV`. Fail-fast if missing.

Location: `src/config/runtimeEnv.js`

---

## SAFE_SEND Guard

All Twilio API sends checked by `canSendTo(recipientPhone)`.

If blocked: Message not sent, logged, no error thrown.

Location: `src/services/messagingGuard.service.js`

See Topic 4 (Environment Configuration).

---

## Message Persistence

Sent messages saved to `Message` collection: `from`, `to`, `body`, `direction`, `messageId`, `provider`.

---

## Direct API Use Cases

**Agent Reply:**
1. Frontend calls `/agent/conversations/:id/reply`
2. Backend calls `AgentMessagingService.sendAgentReply()`
3. Twilio API sends directly
4. Socket.IO emits update

**Auto-Links Worker:**
1. Worker calls n8n
2. Worker calls `OutboundMessageService.sendMessage()`
3. Twilio API sends directly
4. Conversation created for handoff

**Direct Webhook:**
1. Provider sends to `/whatsapp/webhook`
2. Backend sends reply via Twilio API

---

## Why Backend Needs Direct API

- Agent replies (outside Studio flow)
- Async results (Studio already responded)
- Meta provider (no Studio equivalent)
- Flexibility (send anytime, not webhook-limited)

---

## Twilio SDK Usage

**Package:** `twilio` (npm)

**Initialization:**
```javascript
import twilio from 'twilio';
const client = twilio(accountSid, authToken);
```

**Send:**
```javascript
const message = await client.messages.create({
  from: 'whatsapp:+14155238886',
  to: 'whatsapp:+972557700847',
  body: 'Message text'
});
```

Location: `src/providers/TwilioProvider.js`

---

## Phone Number Normalization

Twilio requires: `whatsapp:+[country][number]`

```javascript
normalizePhoneForTwilio(phone) {
  if (phone.startsWith('whatsapp:')) return phone;
  if (!phone.startsWith('+')) phone = '+' + phone;
  return 'whatsapp:' + phone;
}
```

Location: `src/providers/TwilioProvider.js` (lines 148-157)

---

## Error Handling

Send failures caught and logged, returns `{ success: false, error }`, does not crash backend.

Common errors: Invalid credentials, invalid phone format, rate limits, network timeout.

---

## Limitations

- No interactive elements (Twilio provider)
- No read receipts
- Provider-specific features limited by abstraction
