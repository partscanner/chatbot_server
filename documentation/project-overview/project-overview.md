# Project Overview

**Last Updated:** January 2, 2026

---

## What This Is

A WhatsApp-based chatbot backend for automotive part searches in the Israeli market. Users provide their license plate, the system looks up vehicle details from the government database, collects part requirements through an automated conversation, then hands off to human agents for fulfillment.

The backend orchestrates message flow between WhatsApp users, external services (government API, parts search), and a separate agent dashboard frontend.

---

## System Architecture

```
WhatsApp User
     ↓
Messaging Provider (Twilio or Meta)
     ↓ webhook
┌─────────────────────────────────────┐
│  Backend (Node.js + Express)        │
│                                     │
│  Webhook → Bot Service → Database   │
│              ↓                      │
│         Handoff Service             │
│              ↓                      │
│         Conversation Record         │
│              ↓                      │
│         Socket.IO  ─────────────────┼──→ Agent Dashboard
│                                     │    (separate frontend)
└─────────────────────────────────────┘
```

### External Integrations

**Government Vehicle API**  
`https://data.gov.il/api/3/action/datastore_search`  
Returns vehicle details (make, model, year, color) for Israeli license plates.

**n8n Parts Search** (optional)  
Automated Amazon/eBay search triggered before handoff. Uses SerpAPI + GPT for ranking. Returns top 3 product URLs. Feature-flagged: `N8N_ENABLED_DEV` / `N8N_ENABLED_PROD`.

**Agent Dashboard**  
External frontend connected via Socket.IO. Receives real-time conversation updates. Agents respond via REST API.

**WhatsApp Providers**  
Supports both Meta WhatsApp Cloud API and Twilio WhatsApp API through a unified abstraction layer.

---

## Bot Mode vs Human Handoff

The system operates in two modes, tracked in `User.mode`:

### Bot Mode (`User.mode = 'bot'`)

Automated state machine guides conversation:
- `awaiting_plate` — Collect license plate
- `awaiting_vehicle_choice` — Confirm vehicle details
- `awaiting_part_for_saved_car` — Collect part description

Responses are generated automatically based on current state. Conversation data is stored but not visible in agent dashboard.

### Human Mode (`User.mode = 'human'`)

After part description is collected:
1. System creates `Conversation` record with status `open`
2. Optionally triggers n8n parts search
3. Sets `User.mode = 'human'` and `User.state = 'idle'`
4. Agent dashboard shows new conversation via Socket.IO
5. All subsequent messages route to dashboard, not bot

Bot is bypassed. State machine no longer applies. Agent handles conversation manually.

---

## Architecture Patterns

### Layered Structure

```
Routes → Controllers → Services → Providers → Models
```

Each layer has a single concern. External dependencies are isolated in provider layer. Business logic in services has no direct knowledge of HTTP or database schemas.

### Provider Abstraction

Meta and Twilio WhatsApp APIs have different webhook formats, authentication, and message payloads. `MessagingProvider` abstract class (`src/providers/MessagingProvider.js`) defines a unified interface. Implementations:
- `MetaProvider` — Meta-specific logic
- `TwilioProvider` — Twilio-specific logic

Business logic calls the abstract interface. Switch providers by setting `MESSAGING_PROVIDER=meta` or `MESSAGING_PROVIDER=twilio`.

### Async Processing

n8n parts search takes 60-120 seconds. WhatsApp webhooks timeout if not acknowledged quickly.

Solution: BullMQ queue backed by Redis. Webhook returns 200 OK immediately, enqueues job, worker processes in background. Jobs survive process crashes and can retry on failure.

See Topic 13 (Queue & Worker Architecture) for implementation details.

### Environment Safety

Configuration split by environment: `APP_ENV=development` or `APP_ENV=production`.

Variables follow naming pattern:
- `MONGODB_URI_DEV` / `MONGODB_URI_PROD`
- `WHATSAPP_ACCESS_TOKEN_DEV` / `WHATSAPP_ACCESS_TOKEN_PROD`

Runtime guards enforced in `src/config/runtimeEnv.js`:
- Production APP_ENV requires production NODE_ENV
- Database names must match environment suffix (`_dev` or `_prod`)
- CORS origins cannot include localhost in production
- Missing or invalid config exits immediately with diagnostic message

Development default: `SAFE_SEND=true` — messages only sent to allowlisted phone numbers.

---

## Scope

High-level orientation only. Details covered in:

- **Topic 2** — Bot conversation state machine
- **Topic 3** — Human handoff implementation
- **Topic 9** — Database schemas
- **Topic 13** — Queue and worker internals
- **Topic 16** — API endpoints and authentication
