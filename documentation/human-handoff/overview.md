# Human Handoff — Overview

**Last Updated:** January 2, 2026

---

## What Human Handoff Is

Human handoff is the transition from automated bot handling to human agent handling. After handoff:
- Bot logic ceases
- State machine no longer applies
- Agent owns the conversation
- Messages route to agent dashboard

Handoff is marked by a mode field change on either `User` or `Session` document. This is a backend state transition. The agent dashboard is a consumer of conversation state, not the trigger. The backend remains the single source of truth for handoff status and message routing.

---

## Mode Fields

### User-Based (Studio)
**Field:** `User.mode`  
**Values:** `'bot'` | `'human'`

When `user.mode = 'human'`:
- Bot state handlers bypassed
- Messages route to `handleHumanModeMessage()` in `human.handoff.service.js`
- `Conversation` record created or updated
- Agent receives messages via dashboard

### Session-Based (Standard Webhook)
**Field:** `Session.mode`  
**Values:** `'BOT'` | `'HUMAN'`

When `session.mode = 'HUMAN'`:
- Bot state handlers bypassed
- Messages saved to `Message` collection
- No conversation creation in session-based code path

---

## Two Independent Handoff Implementations

The system implements two separate handoff flows that do not share logic:

### User-Based Handoff
**Service:** `src/services/studio.conversation.service.js`  
**Trigger:** Part description received in `handleAwaitingPartForSavedCar()` or `handleAwaitingPartForNewCar()`  
**Creates:** `Conversation` + `ConversationMessage` records  
**Routing:** Subsequent messages handled by `handleHumanModeMessage()`

### Session-Based Handoff
**Service:** `src/services/conversation.service.js`  
**Trigger:** Part description received in `handleAwaitingPartState()`  
**Creates:** `PartRequest` record only  
**Routing:** Subsequent messages saved but dashboard routing not visible in code

---

## What Handoff Is NOT

Handoff is **not**:
- A notification system (notifications triggered separately)
- An async job (job queueing happens independently, see Topic 13)
- An n8n execution (n8n may run before handoff, see Topic 11)
- A database transaction (mode change and record creation not atomic)

Handoff is a state transition that changes how incoming messages are processed.

---

## Relationship to Other Topics

- **Topic 2 (Bot Conversation Flow)** — Documents when handoff is triggered from bot states
- **Topic 11 (n8n Integration)** — n8n parts search may execute before handoff creation
- **Topic 13 (Queue & Worker)** — Async auto-links job may be enqueued after handoff
- **Topic 15 (Real-time Updates)** — Socket.IO events emitted when conversation created/updated

This topic documents only the handoff mechanism itself.

---

## Agent Dashboard Context

Agent dashboard is a separate frontend application (external to this repository) that:
- Connects via Socket.IO
- Receives real-time conversation updates
- Displays `Conversation` and `ConversationMessage` records
- Allows agents to send replies via REST API

Dashboard implementation not documented here.
