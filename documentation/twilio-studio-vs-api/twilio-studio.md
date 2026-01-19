# Twilio Studio vs Twilio API — Twilio Studio

---

## What Twilio Studio Is

Visual workflow builder (Twilio-provided) used as entry point for inbound WhatsApp messages.

---

## Role of Studio

**Orchestrates inbound flow:**
1. Catches incoming WhatsApp messages from customers
2. Calls backend webhook (`/studio/bot-webhook`)
3. Receives bot reply from backend
4. Sends reply to customer via WhatsApp

**Studio does not:**
- Store conversation state
- Execute bot logic
- Manage database records
- Know about agents or handoffs

---

## How Studio Calls Backend

**HTTP Request:**
- **Method:** POST
- **Endpoint:** `/studio/bot-webhook`
- **Headers:** `X-Studio-Secret` (optional authentication)
- **Body:** JSON with customer message

**Payload structure:**
```json
{
  "from": "whatsapp:+972557700847",
  "body": "message text from customer",
  "channel": "whatsapp",
  "studio_flow_sid": "FWxxxx",
  "studio_execution_sid": "FNxxxx",
  "conversation_sid": "CHxxxx"
}
```

**Location:** `src/routes/studio.routes.js`

---

## Backend Response Contract

**Response structure:**
```json
{
  "success": true,
  "handoff": false,
  "reply": "text to send to customer",
  "handoff_message": null
}
```

**Fields:**
- `success` — Always true if backend processed request
- `handoff` — Whether conversation should transfer to human
- `reply` — Text Studio should send to customer
- `handoff_message` — Optional message for agent (if handoff=true)

**Studio uses:**
- `reply` field to send WhatsApp message
- `handoff` field to branch flow (optional)

---

## Message Sending

**Backend generates text, Studio sends:**
- Backend returns `reply` text
- Studio calls Twilio API
- Backend does not send in this flow

---

## What Studio Cannot Do

- No conversation state (backend manages User.state/User.mode)
- No database access (backend handles persistence)
- No business logic (backend executes state machine)
- No agent awareness (backend manages handoff)

---

## Studio Flow Configuration

Studio flow configured in Twilio console (visual, not code). Webhook URL points to `/studio/bot-webhook`. Backend does not control Studio flow.

---

## Malformed JSON Handling

Studio sometimes sends invalid JSON (raw newlines in "body" field). Backend uses `express.text()` parser with manual fallback.

Location: `src/routes/studio.routes.js` (lines 11-42)

---

## Studio Webhook Security

Optional shared secret via `X-Studio-Secret` header (`STUDIO_WEBHOOK_SECRET` env var). Rate limiting: 60 req/min per IP.

Location: `src/middleware/studioAuth.js`

---

## Studio vs Direct Webhook

**Studio webhook:**
- Studio sends message to backend
- Backend returns reply text
- Studio sends message to customer

**Direct webhook:**
- Provider sends message to backend
- Backend sends reply directly
- No Studio involved

See `entry-points-and-flow.md` for complete comparison.

---

## Studio Limitations

- External dependency (not version controlled, requires console access)
- No direct control (backend cannot modify flow or message timing)
- Twilio-only (Meta provider cannot use Studio)

---

## Critical Behavior

Code comment (`src/controllers/studio.controller.js` lines 189-196): Studio MUST send `reply` to customer even when `handoff=true`.

