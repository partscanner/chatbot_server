# Twilio Studio vs Twilio API — Overview

---

## Purpose

Documents how and why the system uses both Twilio Studio and the Twilio API.

---

## Two Distinct Roles

**Twilio Studio:**
- Orchestrates inbound WhatsApp flow
- Calls backend webhook for bot logic
- Sends messages based on backend response

**Twilio API (Backend):**
- Sends messages directly
- Agent replies, worker results
- Provider abstraction (Meta/Twilio)

---

## Why Both Exist

**Studio:** Inbound delivery, flow orchestration, message sending

**Backend:** State management, persistence, agent interactions, async delivery

Neither can replace the other.

---

## Entry Points

**`/studio/bot-webhook`** — Studio calls for bot logic
- Backend returns text
- Studio sends to customer

**`/whatsapp/webhook`** — Direct provider webhooks
- Backend sends directly
- No Studio involved

---

## Key Distinction

**Studio flow:** Backend returns text, Studio sends

**Direct API:** Backend sends directly (agents, worker)

---

## Documentation Organization

- `twilio-studio.md` — Studio role, webhook calls
- `twilio-api-backend.md` — Backend API usage, provider abstraction
- `entry-points-and-flow.md` — Webhook endpoints, flow differences
- `design-rationale.md` — Why both exist, constraints
- `common-misconceptions.md` — Incorrect assumptions
- `notes.md` — Open questions, limitations

---

## Related Topics

- Topic 5 (Webhooks & Inbound Flow)
- Topic 6 (Bot Conversation Flow)
- Topic 7 (Human Handoff)
- Topic 8 (Agent API)
- Topic 10 (Async Jobs & Auto-links)
- Topic 11 (External Integrations)
