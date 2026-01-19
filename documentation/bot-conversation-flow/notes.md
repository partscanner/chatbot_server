# Bot Conversation Flow — Open Questions

**Last Updated:** January 5, 2026

---

## Questions for Future Topics

### Topic 3 (Human Handoff)
- What does `createHandoffConversation()` create in the database?
- What fields are written to `Conversation` record?
- How does `handleHumanModeMessage()` route messages?
- Where do messages go after mode change?

### Topic 13 (Queue & Worker Architecture)
- What does `enqueueAutoLinksSend()` do?
- When is the async job processed?
- What feature flag controls this behavior?
- What happens if enqueue fails?

### Topic 11 (n8n Integration)
- Is n8n called during handoff?
- What data is sent to n8n?
- What results are returned?

---

## Code Questions

### `STATE_COMPLETED` Unused
**File:** `src/services/conversation.states.js`

`STATE_COMPLETED` is defined but never assigned in code. Session state remains `STATE_AWAITING_PART` after mode change to `'HUMAN'`.

**Question:** Is this legacy code that should be removed?

### Case Sensitivity Inconsistency
**Session-Based:** `text.trim().toLowerCase()` for menu choices  
**User-Based:** `messageBody.trim()` (no lowercase)

**Question:** Is this intentional?

### Language Switching
`detectLanguage()` sets initial language from first message. Language field persisted but never revalidated.

**Question:** Can users switch languages mid-conversation?

---

## Risks Noted (Factual)

### Concurrent Message Handling
No locking mechanism. If two messages arrive simultaneously:
- Both load same state
- Both process independently
- Last write wins

**Occurrence:** Rare (provider enforces ordering) but possible.

### Non-Atomic Transitions
State saved before message sent. Server crash between steps leaves:
- Database in new state
- User never received transition message

**Recovery:** Next user message triggers handler for current persisted state.

### Session Expiration Data Loss
Session-based system: After 30 minutes inactivity, session closes. New session created. Previous vehicle/part data not carried over.

**User-based system:** No expiration. State persists indefinitely.

