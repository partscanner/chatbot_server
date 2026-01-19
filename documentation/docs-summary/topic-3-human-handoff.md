# Topic 3 Documentation Summary

**Topic:** Human Handoff  
**Date Completed:** January 2, 2026  
**Files Created:** 6

---

## Files Created

### 1. `documentation/human-handoff/overview.md`
**Covers:**
- Definition of human handoff as backend state transition
- Mode fields (`User.mode` vs `Session.mode`)
- Two independent handoff implementations
- What handoff is NOT
- Relationship to other topics

### 2. `documentation/human-handoff/handoff-triggers.md`
**Covers:**
- User-based triggers (saved car, new car)
- Session-based trigger (part description)
- Mode change persistence
- Error handling for both flows
- When handoff does NOT occur

### 3. `documentation/human-handoff/handoff-creation.md`
**Covers:**
- `createHandoffConversation()` function behavior
- Conversation record creation (new vs update)
- ConversationMessage creation
- Socket.IO events emitted
- Idempotency characteristics
- Session-based flow does NOT use this function

### 4. `documentation/human-handoff/conversation-lifecycle.md`
**Covers:**
- Status and workflow status field values
- Timestamp fields (`lastMessageAt`, `lastInboundAt`, `lastOutboundAt`, `firstAgentReplyAt`)
- Unread count behavior
- Message preview and direction
- Context fields (plate, vehicle, partDescription)
- Updates during conversation (customer messages, agent replies)

### 5. `documentation/human-handoff/message-routing-after-handoff.md`
**Covers:**
- User-based routing via `handleHumanModeMessage()`
- Session-based routing (Message collection)
- Defensive recovery in user-based flow
- Key differences between flows
- Message storage models (ConversationMessage vs Message)

### 6. `documentation/human-handoff/notes.md`
**Covers:**
- Architectural questions (two separate systems)
- Implementation questions (idempotency, assignment, unused parameters)
- Data questions (workflow transitions, status values)
- Deferred questions (Topics 11, 13, 15, 17)

---

## Core Concepts

### What Handoff Is

Handoff is the transition from automated bot handling to human agent handling, marked by a mode field change (`User.mode` or `Session.mode`). After handoff, bot logic ceases and messages route to agent dashboard.

### Two Implementations

The system implements handoff separately in two flows:

**User-Based (Studio):**
- Creates `Conversation` + `ConversationMessage` records
- Emits Socket.IO events
- Sets `user.mode = 'human'`
- Subsequent messages handled by `handleHumanModeMessage()`

**Session-Based (Standard Webhook):**
- Creates `PartRequest` record only
- Sets `session.mode = 'HUMAN'`
- No `Conversation` created
- Messages saved to `Message` collection

---

## Key Functions

### `createHandoffConversation()`
**File:** `src/services/human.handoff.service.js`  
**Used By:** User-based flow only

Creates or updates `Conversation`, creates `ConversationMessage`, emits Socket.IO events. Not idempotent.

### `handleHumanModeMessage()`
**File:** `src/services/human.handoff.service.js`  
**Used By:** User-based flow after handoff

Processes incoming messages when user already in human mode. Updates conversation metadata, creates message records, emits events. Includes defensive recovery if no open conversation found.

---

## Records Created

### Conversation (User-Based Only)
**Key Fields:**
- `status` — `'open'` | `'closed'`
- `workflowStatus` — `'new'` | `'in_progress'` | `'no_answer'` | `'won'` | `'lost'`
- `unreadCount` — increments on customer message, resets on agent reply
- `lastMessageDirection` — `'inbound'` | `'outbound'`
- Timestamps: `lastMessageAt`, `lastInboundAt`, `lastOutboundAt`, `firstAgentReplyAt`
- Context: `plate`, `vehicle`, `partDescription`

### ConversationMessage (User-Based Only)
**Key Fields:**
- `conversationId`, `direction`, `text`
- `userId` (customer), `agentId` (agent)
- `source` — `'agent'` | `'worker'` | `'system'`
- `providerMessageId`, `metadata`

### PartRequest (Session-Based Only)
**Key Fields:**
- `user`, `session`, `vehicle`, `partDescription`
- `origin` — `'whatsapp'`
- `status` — `'pending'`

---

## Design Characteristics

### Not Idempotent
`createHandoffConversation()` can be called multiple times. Each call creates new message and increments unread count. No deduplication.

### Defensive Recovery (User-Based)
If `user.mode = 'human'` but no open conversation exists, system auto-resets to bot mode. Session-based has no equivalent.

### Mode Field Casing
- User-based: `'human'` (lowercase)
- Session-based: `'HUMAN'` (uppercase)

Both represent same concept with different conventions.

---

## Integration Points

**Dependencies:**
- `src/models/Conversation.js`, `ConversationMessage.js`, `PartRequest.js`, `Message.js`
- `src/services/socket.service.js` — Topic 15
- `src/services/notification.service.js` — Not documented
- `src/infrastructure/queue/enqueueService.js` — Topic 13

**Called By:**
- `src/services/studio.conversation.service.js` — User-based handlers
- `src/services/conversation.service.js` — Session-based handlers

---

## Open Questions

Listed in `notes.md`:

- How do agents access session-based handoffs?
- Are both systems intended to coexist permanently?
- Why is `handoffMessage` parameter unused?
- How are conversations assigned to agents?
- What triggers workflow status transitions?
- What closes conversations?

Deferred questions documented with references to Topics 11, 13, 15, 17.

---

## Code References

All information verified against:
- `src/services/human.handoff.service.js` (245 lines)
- `src/services/studio.conversation.service.js` (mode check and routing)
- `src/services/conversation.service.js` (session-based handoff)
- `src/models/Conversation.js`, `ConversationMessage.js` (schemas)
- `src/models/PartRequest.js`, `Message.js` (inferred from usage)

No behavior invented. All documented features exist in code.

---

**Status:** ✅ Topic 3 Complete — Polished and ready for review
