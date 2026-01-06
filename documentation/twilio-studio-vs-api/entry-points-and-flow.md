# Twilio Studio vs Twilio API — Entry Points and Flow

---

## Two Separate Entry Points

1. **`/studio/bot-webhook`** — Studio flow (primary)
2. **`/whatsapp/webhook`** — Direct provider webhooks (secondary)

---

## Studio Webhook Endpoint

**Path:** `/studio/bot-webhook`

**Caller:** Twilio Studio only

**HTTP:** POST, `text/plain` or `application/json`, `express.text()` parser

**Auth:** `X-Studio-Secret` header (optional), 60 req/min rate limit

**Request:**
```json
{
  "from": "whatsapp:+972...",
  "body": "message text",
  "studio_flow_sid": "FWxxxx"
}
```

**Response:**
```json
{
  "success": true,
  "handoff": false,
  "reply": "bot reply text",
  "handoff_message": null
}
```

**Behavior:** Backend returns text, Studio sends

Location: `src/routes/studio.routes.js`, `src/controllers/studio.controller.js`

---

## Direct Provider Webhook Endpoint

**Path:** `/whatsapp/webhook`

**Caller:** Meta WhatsApp Cloud API or Twilio WhatsApp API

**HTTP:** GET (verification), POST (messages), `application/json`, `express.json()` parser

**Auth:** Provider-specific

**Response:** 200 OK

**Behavior:** Backend sends directly via provider API

Location: `src/routes/whatsapp.routes.js`, `src/controllers/whatsapp.controller.js`

---

## Flow Comparison

**Studio:**
```
Customer → Studio → POST /studio/bot-webhook → Backend returns text → Studio sends
```

**Direct:**
```
Customer → Provider → POST /whatsapp/webhook → Backend sends directly
```

---

## State Management Differences

**Studio Flow:**
- `User` collection (permanent)
- Lowercase (`'bot'`, `'idle'`)
- `src/services/studio.conversation.service.js`

**Direct Webhook:**
- `Session` collection (30-min TTL)
- Uppercase (`'BOT'`, `'IDLE'`)
- `src/services/bot.service.js`

See Topic 12 (Data Models).

---

## Critical Architectural Decision

Code comment (`src/app.js` lines 58-66): Studio routes MUST be mounted BEFORE global body parsers (malformed JSON handling).

---

## Why Two Entry Points Exist

- Historical: Direct first, Studio added later
- Provider compatibility: Meta cannot use Studio (Twilio-only)
- Different use cases: Studio for orchestration, direct for simple webhook

---

## Entry Point Selection

Provider chooses endpoint. Studio calls `/studio/bot-webhook`, Meta/Twilio direct calls `/whatsapp/webhook`. Completely separate flows.

---

## Handoff Behavior Differences

**Studio Flow:**
1. Backend returns `{ handoff: true, reply, handoff_message }`
2. Studio sends reply
3. Backend creates `Conversation`, sets `User.mode = 'human'`

**Direct Webhook:**
1. Backend sends directly
2. Backend creates `PartRequest`, updates `Session`

See Topic 7 (Human Handoff).

---

## Webhook Response Timing

**Studio:** Must respond < 10 seconds. Long operations require async jobs (enqueue, return "Processing...", worker sends later).

**Direct:** Must respond < 5 seconds. Can process async after 200 OK.

---

## Endpoint Configuration

Both respect `API_BASE_PATH` environment variable.

Default: `/`

Examples:
- `https://api.example.com/v1/studio/bot-webhook`
- `https://api.example.com/v1/whatsapp/webhook`

---

## Which Flow is Primary

Studio flow is primary (most inbound messages, more features). Direct webhook mainly for Meta provider.

---

## Provider Routing

**Twilio:** Can use Studio (primary) or direct webhook (fallback)

**Meta:** Must use direct webhook (no Studio)

Backend supports both via provider abstraction, same bot logic, different entry points.
