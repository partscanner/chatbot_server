# Twilio Studio vs Twilio API — Summary

---

## Topic Overview

Documentation of how and why the system uses both Twilio Studio and the Twilio API together.

---

## Files

**Overview:**
- `overview.md` — Dual roles, entry points, key distinction

**Studio:**
- `twilio-studio.md` — What Studio does, how it calls backend, message sending

**API:**
- `twilio-api-backend.md` — Provider abstraction, direct sending, use cases

**Entry Points:**
- `entry-points-and-flow.md` — Two webhook endpoints, flow comparison, state differences

**Rationale:**
- `design-rationale.md` — Why both exist, constraints, trade-offs

**Misconceptions:**
- `common-misconceptions.md` — What should not be assumed

**Observations:**
- `notes.md` — Open questions, limitations

---

## Two Distinct Roles

**Twilio Studio:**
- Orchestrates inbound WhatsApp messages
- Calls backend webhook for bot logic
- Sends messages based on backend response
- Twilio-only feature

**Twilio API (Backend):**
- Sends messages directly
- Used by agents and worker
- Provider abstraction (Meta/Twilio)
- Independent of Studio

---

## Two Webhook Endpoints

**`/studio/bot-webhook`:**
- Called by Twilio Studio
- Backend returns text
- Studio sends message
- Primary flow

**`/whatsapp/webhook`:**
- Called by providers directly
- Backend sends message
- No Studio involved
- Secondary flow

---

## Why Both Exist

**Studio provides:**
- Inbound orchestration
- Reliable webhook delivery
- WhatsApp connection management

**Backend API provides:**
- Agent reply sending
- Async worker sending
- Meta provider support
- Independent messaging

Neither can fully replace the other.

---

## Key Distinctions

**Studio flow:**
- Backend returns text to Studio
- Studio sends message
- Uses `User` model (permanent state)
- Twilio only

**Direct API flow:**
- Backend sends message directly
- No Studio involved
- Uses various models
- Both providers

**Agent replies:**
- Backend sends via Twilio API
- Outside Studio flow

**Worker sends:**
- Backend sends via Twilio API
- Async, after job completes

---

## Design Constraints

**Studio limitations:**
- Cannot execute backend logic
- Cannot access database
- Expects synchronous response (<10s)
- Twilio-only

**Backend limitations:**
- Cannot receive WhatsApp directly
- Depends on Studio for Twilio inbound
- Must conform to Studio response contract

---

## Common Misconceptions

1. Studio is not the source of truth (backend manages state)
2. Backend does not send messages in Studio flow (returns text)
3. Studio cannot be easily removed (major refactoring required)
4. Not all messages go through Studio (agent/worker send directly)
5. Studio and direct webhook do not share state (different models)
6. Studio flow not in code (Twilio console configuration)
7. Meta cannot use Studio (Twilio-only feature)

---

## Critical Implementation Details

**Studio routes mounted first:**
- Before global body parsers
- Custom text parser for malformed JSON
- Order matters

**Response contract:**
- `{ handoff, reply, handoff_message }`
- Studio depends on this format
- Cannot change without breaking Studio

**Async job workaround:**
- Studio times out on long operations
- Backend enqueues job, returns "Processing..."
- Worker sends results via Twilio API

---

## Related Topics

- Topic 5 (Webhooks & Inbound Flow) — Webhook endpoints
- Topic 6 (Bot Conversation Flow) — State machine
- Topic 7 (Human Handoff) — Handoff implementations
- Topic 8 (Agent API) — Agent replies
- Topic 10 (Async Jobs & Auto-links) — Worker sending
- Topic 11 (External Integrations) — WhatsApp providers
- Topic 12 (Data Models) — User vs Session

