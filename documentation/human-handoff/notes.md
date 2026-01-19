# Human Handoff — Open Questions

**Last Updated:** January 2, 2026

---

## Architectural Questions

### Session-Based Conversation Visibility

**Observation:** Session-based flow sets `session.mode = 'HUMAN'` and creates `PartRequest`, but does NOT create `Conversation` record.

**Questions:**
- How do agents access session-based handoffs?
- Is there a separate admin panel for `PartRequest` records?
- Are session-based handoffs visible in the same agent dashboard?
- Does a separate process convert `PartRequest` to `Conversation`?

**Code evidence:** `PartRequest` has fields `user`, `session`, `vehicle`, `partDescription`, `status`, `origin`. No code found that queries or displays these records.

---

### Two Separate Handoff Systems

**Observation:** User-based and session-based handoffs use completely different mechanisms:
- User-based: Creates `Conversation` + `ConversationMessage`, emits Socket.IO events
- Session-based: Creates `PartRequest`, saves `Message`, no Socket.IO

**Questions:**
- Are these intended to coexist permanently?
- Is session-based the legacy system being replaced?
- Do both integrate with the same agent dashboard?
- Should future work consolidate to single handoff mechanism?

---

### Message Model Duplication

**Observation:** Two separate message storage systems:
- `ConversationMessage` — linked to `Conversation` (user-based)
- `Message` — linked to `Session` (session-based)

**Questions:**
- How are historical messages migrated between systems?
- Can a user have messages in both collections?
- Which collection is considered canonical?

---

## Implementation Questions

### `handoffMessage` Parameter Unused

**Function:** `createHandoffConversation(user, messageBody, handoffMessage, requestId)`

**Observation:** `handoffMessage` parameter passed but never used in function body.

**Question:** Is this intended for future agent summary feature?

---

### Idempotency Missing

**Observation:** `createHandoffConversation()` and `handleHumanModeMessage()` have no idempotency checks.

**Issue:** Rapid duplicate calls create multiple messages with incremented `unreadCount`.

**Question:** Should conversation creation use idempotency key or deduplication logic?

---

### Auto-Recovery Only in User-Based

**Observation:** User-based flow resets to bot mode if `user.mode = 'human'` but no open conversation. Session-based has no equivalent recovery.

**Question:** Should session-based flow have similar defensive recovery?

---

### Conversation Assignment

**Observation:** `Conversation` has `assignedAgent` field (referenced in populate), but never set in handoff code.

**Question:** How are conversations assigned to agents? Is there a separate assignment service or manual UI action?

---

## Data Questions

### Workflow Status Transitions

**Observation:** Code shows these transitions:
- `'new'` → created at handoff
- `'no_answer'` → `'in_progress'` when customer returns

**Questions:**
- What triggers `'new'` → `'in_progress'`? (Agent first reply not shown in this service)
- How do conversations reach `'won'` or `'lost'` states?
- What closes a conversation (`status: 'closed'`)?

See Topic 17 (Background Jobs) for no-answer detection.

---

### PartRequest Status Field

**Observation:** `PartRequest` created with `status: 'pending'`.

**Question:** What values can `status` take? When does it transition?

---

## Notification System

**Observation:** Session-based flow calls `notifyNewPartRequest()` (non-blocking).

**Question:** What does this function do? Does it send:
- Email notifications?
- SMS to agents?
- Webhook to external system?

Code not examined in this topic.

---

## Socket.IO Event Handling

**Observation:** Functions call `emitConversationNew()`, `emitConversationUpdated()`, `emitMessageNew()`.

**Deferred to Topic 15:** Socket.IO event emission implementation and dashboard subscription details.

---

## Background Job Integration

**Observation:** User-based flow optionally calls `enqueueAutoLinksSend()` after handoff.

**Deferred to Topic 13:** Queue implementation, job processing, worker behavior.

---

## n8n Integration Timing

**Observation:** User-based handlers may call n8n-related functions before `createHandoffConversation()`.

**Deferred to Topic 11:** n8n execution flow, results storage, error handling.

---

## Code Clarity Issues

### Inconsistent Terminology

- User-based uses `'human'` (lowercase)
- Session-based uses `'HUMAN'` (uppercase)
- Both mean same concept

**Suggestion:** Consider standardizing casing in future refactor.

### Comment Says "Summary for Agent"

`createHandoffConversation()` JSDoc says `handoffMessage` is "Summary for agent (from bot)" but parameter unused.

**Question:** Should documentation be removed or feature be implemented?

