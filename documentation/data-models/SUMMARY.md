# Data Models — Summary

---

## Topic Overview

MongoDB schema reference for backend data models. Documents structure, relationships, and lifecycle of all 8 models.

---

## Files

**Overview:**
- `overview.md` — Topic purpose and navigation

**Models:**
- `user.md` — Customer persistent identity
- `session.md` — Temporary bot conversation state
- `conversation.md` — Agent conversation after handoff
- `conversation-message.md` — Messages in agent conversations
- `message.md` — Messages in bot sessions
- `part-request.md` — Part search request tracking
- `auto-links-request.md` — Async job tracking and idempotency
- `agent.md` — Dashboard agent authentication

**Relationships:**
- `model-relationships.md` — ERD and flow patterns

---

## Model Categories

**Customer Identity:**
- User (no TTL)
- Session (30-minute TTL)

**Agent Conversations:**
- Conversation (handoff container)
- ConversationMessage (individual messages)
- Agent (human agents)

**Bot Conversations:**
- Message (bot message history)
- PartRequest (session-based handoff)

**Async Tracking:**
- AutoLinksRequest (job state and results)

---

## Key Patterns

**Two conversation systems:**
- Bot: User → Session → Message
- Agent: User → Conversation → ConversationMessage

**Async jobs:**
- AutoLinksRequest tracks n8n search jobs independently
- Links to Conversation after completion

**Parallel handoff:**
- PartRequest: Session-based
- Conversation: User-based (agent dashboard)

---

## Data-Only Scope

This topic documents schemas only. Behavioral documentation in:
- Topic 6 (Bot State Machine) — Session and User state usage
- Topic 7 (Human Handoff) — Conversation and PartRequest creation
- Topic 8 (Agent API) — Conversation and ConversationMessage operations
- Topic 9 (Socket.IO) — Real-time Conversation updates
- Topic 10 (Async Jobs) — AutoLinksRequest lifecycle
- Topic 11 (External Integrations) — User vehicle data population

---

## Legacy Documentation

Earlier documentation at `documentation/user-and-session-model/` covers User and Session with flow explanations. Preserved for historical reference.

This topic provides complete model reference without flow duplication.

