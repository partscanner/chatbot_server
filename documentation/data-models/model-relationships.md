# Data Models — Relationships

---

## Overview

Models are organized into three main flows: bot conversations, agent conversations, and async job tracking.

---

## Entity Relationship Diagram

```
                                    ┌──────────┐
                                    │   User   │ (Persistent Identity)
                                    └────┬─────┘
                                         │
                       ┌─────────────────┼─────────────────┐
                       │                 │                 │
                       │                 │                 │
                ┌──────▼──────┐   ┌─────▼─────┐   ┌──────▼───────┐
                │   Session   │   │Conversation│   │AutoLinksRequest│
                │  (Bot Flow) │   │(Agent Flow)│   │ (Async Job)  │
                └──────┬──────┘   └─────┬─────┘   └──────┬───────┘
                       │                 │                 │
                       │                 │                 └────────┐
                ┌──────┼──────┐   ┌─────┼─────┐                    │
                │             │   │           │                    │
         ┌──────▼──┐   ┌──────▼──┐│ ┌─────────▼─────┐              │
         │ Message │   │  Part   ││ │Conversation    │              │
         │         │   │ Request ││ │   Message      │              │
         └─────────┘   └─────────┘│ └────────┬───────┘              │
                                  │          │                      │
                                  │   ┌──────▼──────┐               │
                                  │   │    Agent    │               │
                                  │   │             │               │
                                  │   └─────────────┘               │
                                  │                                 │
                                  └─────────────────────────────────┘
```

---

## Flow Patterns

### Bot Conversation Flow

```
User → Session → Message
     ↘         ↘
       PartRequest (Session-based handoff)
```

User has one active Session at a time. Session contains bot conversation state. Messages logged in Message model.

PartRequest created at session-based handoff.

### Agent Conversation Flow

```
User → Conversation → ConversationMessage
                ↓
              Agent (assigned)
```

User can have multiple Conversations (open and closed). Conversation tracks agent interaction. ConversationMessage stores individual messages.

Agent optionally assigned to Conversation for tracking.

### Async Job Flow

```
User → AutoLinksRequest → Conversation
                ↓
           n8n results
```

AutoLinksRequest created when async job enqueued. Worker updates with results. Links to Conversation when handoff created.

---

## Key Relationships

### User (1:N)

User is referenced by:
- Session (one active, many historical)
- Conversation (many, open and closed)
- ConversationMessage (all inbound messages)
- AutoLinksRequest (all async jobs)
- PartRequest (all part requests)

User never references other models (top-level identity).

### Session (1:N)

Session references:
- User (required)

Session is referenced by:
- Message (many)
- PartRequest (one)

### Conversation (1:N)

Conversation references:
- User (required)
- Agent (optional, for assignment)

Conversation is referenced by:
- ConversationMessage (many)
- AutoLinksRequest (optional, after job completes)

### Agent (1:N)

Agent references: None

Agent is referenced by:
- Conversation (optional assignment)
- ConversationMessage (outbound messages)

---

## Ownership Patterns

**User references:**
- Sessions (via `session.user`)
- Conversations (via `conversation.userId`)
- AutoLinksRequests (via `autoLinksRequest.userId`)
- PartRequests (via `partRequest.user`)

**Session references:**
- Messages (via `message.session`)

**Conversation references:**
- ConversationMessages (via `conversationMessage.conversationId`)

**AutoLinksRequest references:**
- No child models

---

## Parallel Systems

### Two Handoff Systems

**Session-based:**
- User → Session → PartRequest
- PartRequest tracks handoff from session

**User-based:**
- User → Conversation
- Conversation tracks handoff from any flow
- Integrated with agent dashboard

Both systems exist in codebase.

### Two Message Systems

**Bot messages:**
- Message model (tied to Session)

**Agent messages:**
- ConversationMessage model (tied to Conversation)

Separate models, no shared history.

---

## Cascade Behavior

Observed behavior from codebase:

**Session expiration:**
- Messages not deleted automatically
- PartRequest not deleted automatically

**User deletion:**
- No deletion logic found in codebase

**Conversation closure:**
- ConversationMessages not deleted automatically

**Agent deactivation:**
- Conversations remain assigned

---

## Indexing Strategy

**Query patterns:**
- Find active session by user
- Find open conversations by agent
- Find conversations by status and last message time
- Find active auto-links requests by idempotency key
- Find messages by conversation and time

All common queries covered by indexes documented in individual model files.

