# Twilio Studio vs Twilio API — Design Rationale

---

## Why Both Exist

**Studio:** Inbound orchestration, WhatsApp connection, message routing

**Backend:** Conversation logic, state management, direct sending

Neither can replace the other.

---

## Constraints

### Studio Limitations

- Cannot execute backend logic (no MongoDB, state machine, external APIs)
- Cannot send from backend (backend cannot trigger Studio)
- Twilio-only (no Meta support)
- Synchronous responses only (~10s timeout)

### Backend Limitations

- Cannot receive WhatsApp directly (requires provider)
- Cannot manage WhatsApp connection (requires Twilio/Meta account)

---

## Trade-offs

**Separation of concerns:**
- Studio: Orchestration, delivery
- Backend: Logic, state, persistence

**External dependency:**
- Studio flow not in code (Twilio console)
- Not version controlled

**Two state models:**
- Studio: `User` (permanent, lowercase)
- Direct: `Session` (30-min TTL, uppercase)

**Multiple sending paths:**
- Studio flow: Backend returns text
- Direct/Agent/Worker: Backend sends via API

---

## Why Studio Cannot Be Removed

Provides: Inbound delivery, WhatsApp connection, webhook orchestration

Removing requires: Direct WhatsApp API integration, major refactoring

---

## Why Direct API Cannot Be Removed

Provides: Agent replies, async worker sends, Meta provider support

Removing requires: Loss of agent replies, async sending, Meta support

---

## Historical Context

Direct webhook existed first (Session-based), Studio added later (User-based). Both maintained for compatibility.

---

## Provider Abstraction

Two providers (Twilio, Meta) via `MessagingProvider` interface. Switch via `MESSAGING_PROVIDER` environment variable. Trade-off: Limits provider-specific features.

---

## Webhook Response Contract

Studio expects: `{ success, handoff, reply, handoff_message }`

Contract is strict, changes break Studio flow.

---

## Async Job Workaround

**Problem:** n8n calls take 10-30s, Studio times out

**Solution:** Backend enqueues job, returns "Processing...", worker sends results via API later

See Topic 10.

---

## State Model Inconsistency

**Studio:** `User` model (permanent, lowercase, `studio.conversation.service.js`)

**Direct:** `Session` model (30-min TTL, uppercase, `bot.service.js`)

Historical evolution, different requirements.

---

## Malformed JSON Handling

Studio sends invalid JSON (raw newlines). Custom `express.text()` parser with manual fallback required.

Location: `src/routes/studio.routes.js` (lines 11-42)

---

## Critical Design Decisions

**Studio routes mounted first:** Before global parsers, required for malformed JSON handling (`src/app.js` lines 58-66)

**Backend does not send in Studio flow:** Studio controls execution, backend returns text

**Two handoff implementations:** Different state models (see Topic 7)
