# Webhooks & Inbound Flow — Overview

**Last Updated:** January 5, 2026

---

## What Inbound Flow Means

**Inbound flow** refers to how external messages enter the backend from messaging providers.

**Current Implementation:**
- WhatsApp messages sent by users are received via HTTP webhooks
- External providers (Meta, Twilio) POST message data to backend endpoints
- Backend parses, normalizes, and routes messages to conversation logic

---

## Role of Webhooks

**Webhooks are HTTP callbacks** where external services push data to the backend when events occur.

**Current Behavior:**
- Providers send HTTP POST requests when users send WhatsApp messages
- Backend responds immediately with 200 OK (webhook best practice)
- Message processing happens asynchronously after response sent

**Code Comment (whatsapp.controller.js line 38):**
"Always send 200 OK response immediately (webhook best practice)"

---

## Two Webhook Types

**Code Comment (app.js lines 58-66):**
"CRITICAL: Studio routes MUST be mounted BEFORE global body parsers. Twilio Studio sometimes sends malformed JSON (raw newlines in body field)."

### 1. Provider Webhook

**Purpose:** Receive incoming WhatsApp messages from Meta or Twilio

**Endpoint:** `/whatsapp/webhook`

**Providers:** Meta WhatsApp Cloud API, Twilio WhatsApp API

**HTTP Methods:**
- **GET:** Webhook verification (provider setup)
- **POST:** Incoming message delivery

**Content-Type:** `application/json`

**Body Parser:** `express.json()` (global)

### 2. Studio Webhook

**Purpose:** Execute bot logic for Twilio Studio flows

**Endpoint:** `/studio/bot-webhook`

**Provider:** Twilio Studio only

**HTTP Method:**
- **POST:** Bot logic execution

**Content-Type:** `text/plain` or `application/json`

**Body Parser:** `express.text()` (custom, route-specific)

**Key Difference:** Studio webhook does NOT send WhatsApp messages. It returns bot reply text to Studio, which sends messages.

---

## Key Architectural Decision

**Code (app.js lines 58-68):**
```
// CRITICAL: Studio routes MUST be mounted BEFORE global body parsers
app.use(mountPath('/studio'), studioRoutes);

// Global body parsers for all OTHER routes
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
```

**Why:** Twilio Studio sometimes sends malformed JSON with raw newlines. Studio routes bypass global JSON parser and use custom text parser.

---

## Inbound Flow Stages

### Stage 1: Request Enters Express

**Entry Points:**
- `POST /whatsapp/webhook` (provider webhook)
- `GET /whatsapp/webhook` (provider verification)
- `POST /studio/bot-webhook` (Studio webhook)

### Stage 2: Body Parsing

**Provider Webhook:**
- Uses `express.json()` (global parser)
- Parses JSON to `req.body` object

**Studio Webhook:**
- Uses `express.text()` (custom parser)
- Parses to `req.body` string
- Controller manually parses JSON with fallback for malformed payloads

### Stage 3: Validation / Verification

**Provider Webhook:**
- Delegates to `messagingProvider.verifyWebhook()` for GET requests
- Meta: validates hub.challenge token
- Twilio: returns 200 (TODO: signature validation)

**Studio Webhook:**
- Rate limiting (60 requests/minute per IP)
- Auth middleware (`studioAuth`) validates `X-Studio-Secret` header

### Stage 4: Provider Detection & Parsing

**Provider Webhook:**
- Provider determined by `config.messagingProvider` (set at startup)
- Calls `messagingProvider.parseWebhook(body)`
- Returns array of normalized message objects

**Studio Webhook:**
- No provider detection (always Twilio Studio)
- Custom parsing with fallback for malformed JSON
- Normalizes to standard fields (`from`, `body`)

### Stage 5: Message Normalization

**Normalized Message Format:**
```javascript
{
  messageId: string,
  from: string,       // Phone number (digits only, no prefix)
  timestamp: string,
  text: string,
  type: string        // 'text' | 'button' | 'list' | etc.
}
```

**Provider-Specific Details:**
- Meta: nested structure (entry/changes/value)
- Twilio: flat payload (MessageSid, From, Body)
- Studio: manual extraction (handles malformed JSON)

### Stage 6: Dispatch to Conversation Services

**Provider Webhook:**
- Calls `handleIncomingTextMessage()` for each text message
- Non-text messages logged and skipped
- State machine processing (Topic 6)

**Studio Webhook:**
- Calls `handleStudioMessage()` with phone and text
- State machine processing (Topic 6)
- Returns JSON response with bot reply and handoff flag

---

## What Happens After Dispatch

**Out of Scope for This Topic:**
- State machine transitions → Topic 6 (State Machine - Bot)
- Human handoff logic → Topic 7 (Human Handoff)
- Async jobs (n8n, auto-links) → Topic 10 (Async Jobs)
- Security hardening → Topic 13 (Security)

**Current Behavior:** Messages dispatched to conversation services enter state machine logic (documented in Topic 6).

---

## Provider Abstraction Layer

**Code Path:** `src/config/whatsapp.js`

**Pattern:** Factory function returns provider instance based on `config.messagingProvider`

**Code:**
```javascript
const messagingProvider = getMessagingProvider();
// Returns MetaProvider or TwilioProvider
```

**Provider Interface Methods:**
- `verifyWebhook(req, res)` - Handle verification requests
- `parseWebhook(body)` - Parse provider payload to normalized format
- `markMessageAsRead(messageId)` - Mark message as read

**Singleton:** Provider instances created once at startup, reused for all requests.

---

## Files in This Topic

- **`endpoints.md`** — Exact endpoints, routes, HTTP methods, aliases
- **`provider-parsing.md`** — How Meta/Twilio/Studio payloads differ, normalization logic
- **`inbound-processing-flow.md`** — Step-by-step request flow from HTTP to conversation service
- **`content-type-and-body-parsing.md`** — Why Studio needs custom parser, consequences of misconfiguration
- **`notes.md`** — Open questions, unclear behavior, deferred topics

---

## What This Topic Does NOT Cover

**Explicitly out of scope:**
- State machine internals (Topic 6)
- Handoff creation and management (Topic 7)
- Message sending (outbound flow)
- Socket.IO real-time updates (Topic 9)
- Async jobs (auto-links, n8n) (Topic 10, 11)
- Security hardening (signature validation, rate limiting details) (Topic 13)

This topic covers **only how messages enter the system**, not what happens after dispatch.

---

## Related Topics

- **Topic 3 (Runtime & Entry Points)** — When routes are mounted, middleware order
- **Topic 4 (Environment Configuration)** — Provider selection, secrets loading
- **Topic 6 (State Machine - Bot)** — What happens after dispatch to conversation services
- **Topic 7 (Human Handoff)** — How inbound messages route to human agents

