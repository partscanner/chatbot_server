# Data Models — Overview

---

## Purpose

This topic documents the MongoDB data models (schemas) used by the backend. Each model represents a collection with defined fields, relationships, and indexes.

This is a data map, not a behavior guide. Flow logic, state transitions, and API operations are documented in other topics.

---

## Models

**Customer Identity:**
- **User** — Persistent customer identity across all conversations
- **Session** — Temporary bot conversation state (standard webhook)

**Agent Conversations:**
- **Conversation** — Human agent conversation after handoff
- **ConversationMessage** — Individual messages in agent conversations
- **Agent** — Human agents for dashboard authentication

**Bot Conversations:**
- **Message** — Individual messages in bot sessions
- **PartRequest** — Part search request tracking

**Async Tracking:**
- **AutoLinksRequest** — Async auto-links job state and idempotency

---

## Model Organization

**Two conversation systems:**
- Bot conversations: User → Session → Message
- Agent conversations: User → Conversation → ConversationMessage

**Async processing:**
- AutoLinksRequest tracks job state independently
- Links to Conversation when completed

**Authentication:**
- Agent model for dashboard login and assignment

---

## Behavioral Documentation

Data structure is documented here. Behavior is documented in:

- **Topic 6** (State Machine) — Bot conversation flow using User and Session
- **Topic 7** (Handoff) — Conversation creation and PartRequest usage
- **Topic 8** (Agent API) — Conversation and ConversationMessage operations
- **Topic 9** (Socket.IO) — Real-time updates for Conversation changes
- **Topic 10** (Async Jobs) — AutoLinksRequest lifecycle and worker processing
- **Topic 11** (External Integrations) — Vehicle data population in User model

---

## Navigation

Individual model files document:
- Purpose and usage context
- Key fields (not exhaustive)
- Relationships to other models
- Lifecycle notes (TTL, enums, ownership)
- Topic references for behavioral documentation

See `model-relationships.md` for visual relationship diagram.

