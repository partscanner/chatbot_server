# Human Handoff — Conversation Lifecycle

**Last Updated:** January 2, 2026

---

## Status Field

**Values:** `'open'` | `'closed'`

- Conversations created as `'open'`
- Remain `'open'` while agent can interact
- Set to `'closed'` when conversation ends

Closing logic not shown in handoff service. Handled elsewhere in codebase.

---

## Workflow Status Field

**Values:** `'new'` | `'in_progress'` | `'no_answer'` | `'won'` | `'lost'`

Tracks business stage of conversation:

**`'new'`**  
Initial state at handoff. Agent has not yet replied.

**`'in_progress'`**  
Agent has replied at least once. Active conversation.

Transition occurs when agent first replies (handled in agent reply logic, not shown in handoff service).

**`'no_answer'`**  
Agent replied but customer has not responded within threshold.

Transition triggered by background job. See Topic 17 (Background Jobs).

**`'won'` / `'lost'`**  
Terminal states set by agents to mark outcome. Auto-closes conversation.

---

## Timestamp Fields

### `lastMessageAt`
Updates on every message (inbound or outbound). Used for sorting conversations.

### `lastInboundAt`
Updates only when customer sends message. Tracks customer activity. Used for "last seen" logic.

### `lastOutboundAt`
Updates only when agent sends message. Used by no-answer detection.

### `firstAgentReplyAt`
Set when agent first replies. Used to track response time metrics.

Updates for `lastOutboundAt` and `firstAgentReplyAt` occur in agent reply handler, not in handoff service.

---

## Unread Count

Represents "number of customer messages since last agent reply".

**Increments:** When customer sends inbound message  
**Resets to 0:** When agent sends outbound reply

Used with `lastMessageDirection` to determine if unread badge shows in dashboard UI.

---

## Message Preview and Direction

### `lastMessagePreview`
First 100 characters of most recent message. Displayed in conversation list UI.

### `lastMessageDirection`
Values: `'inbound'` | `'outbound'`

Indicates who sent the last message. Used to determine badge visibility:
- If `'inbound'` and `unreadCount > 0` → show unread badge
- If `'outbound'` → no unread badge (agent sent last message)

---

## Assignment Field

**Field:** `assignedAgent`  
**Type:** Reference to `Agent` document

Never set during handoff creation. Assignment handled separately (not documented in this service).

Field is populated when fetching conversations for Socket.IO events.

---

## Context Fields

### `plate`
License plate number. Copied from `user.lastPlate` at handoff. Updates if user changes vehicle during conversation.

### `vehicle`
Complete vehicle object (plate, make, model, year, color). Copied from `user.lastVehicle`.

### `partDescription`
User's part request text. Set at initial handoff creation. Does not update if user sends additional messages.

---

## Pre-Handoff Automation Fields

### `preHandoff`
Flexible object storing n8n parts search results executed before handoff. See Topic 11 (n8n Integration).

### `automation`
Derived flags for dashboard filtering:
- `n8nStatus` — search result status
- `autoResultsSent` — whether links sent to customer
- `failure` — whether automation failed
- `linksSentAt` — timestamp of auto-links delivery
- `linksJobId` — job identifier

Set by async processes after handoff creation. See Topic 13 (Queue & Worker).

---

## Updates During Conversation

### Customer Messages
When customer sends message (handled by `handleHumanModeMessage()`):
- `lastMessageAt` updated
- `lastInboundAt` updated
- `lastMessagePreview` updated
- `lastMessageDirection` set to `'inbound'`
- `unreadCount` increments
- If `workflowStatus = 'no_answer'`, transitions to `'in_progress'`

### Agent Replies
When agent sends message (handled by agent reply service, not documented here):
- `lastMessageAt` updated
- `lastOutboundAt` updated
- `lastMessagePreview` updated
- `lastMessageDirection` set to `'outbound'`
- `unreadCount` reset to 0
- `firstAgentReplyAt` set (if null)
- If `workflowStatus = 'new'`, transitions to `'in_progress'`

