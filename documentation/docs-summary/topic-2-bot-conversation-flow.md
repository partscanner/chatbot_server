# Topic 2 Documentation Summary

**Topic:** Bot Conversation Flow  
**Date Completed:** January 2, 2026  
**Date Updated:** January 2, 2026  
**Files Created:** 6

---

## Files Created

### 1. `documentation/bot-conversation-flow/overview.md`
**Length:** ~120 lines  
**Covers:**
- Definition of bot mode
- Two separate state systems (Session-based vs User-based)
- When bot is active
- When bot flow ends (handoff trigger)
- Entry points (standard webhook vs Studio webhook)
- Conversation goals (plate → vehicle → part description)

### 2. `documentation/bot-conversation-flow/state-storage.md`
**Length:** ~170 lines  
**Covers:**
- Where state is stored (`Session.state` vs `User.state`)
- Why two systems exist (legacy vs Studio)
- State lifecycle for both systems
- Persistence rules
- Session expiration (30 minutes for session-based, never for user-based)
- Key differences between systems
- What is NOT stored as state

### 3. `documentation/bot-conversation-flow/state-machine.md`
**Length:** ~230 lines  
**Covers:**
- Complete state list for both systems
- Purpose and handler for each state
- State transition targets
- ASCII diagrams showing full state machines
- Service ownership (which file owns which handlers)
- Unknown state handling (different behavior per system)

### 4. `documentation/bot-conversation-flow/state-transitions.md`
**Length:** ~200 lines (revised)  
**Covers:**
- What triggers transitions
- Complete transition paths for all states
- Part description handling (separate sections for Session vs User-based)
- Failure paths and retry behavior
- Invalid input handling
- Reset command functionality (user-based only)
- Human mode transition mechanics
- External dependencies (government API only)
- References to Topics 3, 11, 13 for handoff/n8n/queue details

**Revisions:**
- Separated part description into two clear subsections (Session vs User-based)
- Removed speculation about n8n, BullMQ, worker timing
- Added explicit function calls visible in code
- Deferred handoff/queue internals to appropriate topics

### 5. `documentation/bot-conversation-flow/validation-and-guards.md`
**Length:** ~260 lines  
**Covers:**
- License plate validation rules (7-8 digits)
- Plate extraction logic (regex-based)
- Government API lookup configuration
- Part description validation (non-empty only)
- Menu choice validation
- Safety checks before state progression
- Session expiration logic
- What happens when validation fails
- Language detection (UX only, not validation)
- No retry limits enforced
- Concurrent message handling risks
- Unknown state recovery strategies

### 6. `documentation/bot-conversation-flow/notes.md`
**Length:** ~60 lines (new)  
**Purpose:** Lists open questions for Topics 3, 11, 13 without speculation
**Contains:**
- Questions about `createHandoffConversation()` (Topic 3)
- Questions about `enqueueAutoLinksSend()` (Topic 13)
- Questions about n8n integration (Topic 11)
- Code questions (`STATE_COMPLETED` unused, case sensitivity, language switching)
- Factual risk notes (concurrent messages, non-atomic transitions, session expiration)

---

## Key Findings

### Two Independent State Systems

The codebase maintains two completely separate state machines:

1. **Session-Based** (`conversation.service.js`)
   - Uses `Session` model
   - States: `STATE_AWAITING_PLATE`, `STATE_AWAITING_VEHICLE_CHOICE`, `STATE_AWAITING_PART`, `STATE_COMPLETED`
   - Entry: `/whatsapp/webhook`
   - Expires after 30 minutes

2. **User-Based** (`studio.conversation.service.js`)
   - Uses `User` model
   - States: `'idle'`, `'awaiting_plate'`, `'menu_for_saved_car'`, `'awaiting_part_for_saved_car'`, `'awaiting_part_for_new_car'`
   - Entry: `/studio/bot-webhook`
   - Never expires

Both implement similar logic but with different naming and storage mechanisms.

### Design Characteristics

**No Retry Limits:** Users can attempt invalid input unlimited times.

**No Atomic Transitions:** State saved, then messages sent. Server crash between steps leaves inconsistent state. Recovery: next user message triggers handler for current persisted state.

**No Concurrent Message Protection:** Two rapid messages can race. Last write wins.

**Self-Healing (User-Based Only):** Unknown state automatically resets to `'idle'`. Session-based system sends error but does not reset.

---

## Part Description Handling

### Session-Based Flow
**Handler:** `handleAwaitingPartState()` in `conversation.service.js`

**Fields Written:**
- `session.partDescription`
- `session.mode = 'HUMAN'`

**Records Created:**
- `PartRequest` document

**State After:** Remains `STATE_AWAITING_PART`, but mode change prevents further bot processing.

### User-Based Flow
**Handler:** `handleAwaitingPartForSavedCar()` / `handleAwaitingPartForNewCar()` in `studio.conversation.service.js`

**Fields Written:**
- `user.mode = 'human'`
- `user.state = 'idle'`

**Function Calls:**
- `createHandoffConversation()` — See Topic 3
- `enqueueAutoLinksSend()` — See Topic 13 (optional, feature-flagged)

---

## Integration Points

### Dependencies (Input)
- `src/config/whatsapp.js` — Messaging provider
- `src/services/vehicle.service.js` — Government API lookup
- `src/services/human.handoff.service.js` — Handoff creation
- `src/utils/licensePlate.js` — Plate validation
- `src/i18n/index.js` — Message templates
- `src/infrastructure/queue/enqueueService.js` — Async job queueing

### Dependents (Output)
- `src/controllers/whatsapp.controller.js` — Standard webhook
- `src/controllers/studio.controller.js` — Studio webhook
- `src/models/Session.js` — State persistence
- `src/models/User.js` — State persistence
- `src/models/Message.js` — Message history
- `src/models/PartRequest.js` — Request tracking

---

## Open Questions

Listed in `documentation/bot-conversation-flow/notes.md`:

- What does `createHandoffConversation()` create? (Topic 3)
- What does `enqueueAutoLinksSend()` do? (Topic 13)
- Is n8n called during handoff? (Topic 11)
- Why is `STATE_COMPLETED` defined but never used?
- Is case sensitivity inconsistency intentional?
- Can users switch languages mid-conversation?

---

## Code Quality Observations

### Positive
- Clear state handler separation (one function per state)
- Consistent naming patterns
- Extensive logging for debugging
- Defensive checks (null/undefined handling)
- Error messages returned to user (no silent failures)

### Areas Noted
- Two state systems increase complexity
- No transaction support (MongoDB atomic operations not used)
- No retry limits (infinite validation attempts)
- Case sensitivity differs between systems
- `STATE_COMPLETED` unused constant

---

## Documentation Accuracy

All information verified against:
- `src/services/conversation.service.js` (839 lines)
- `src/services/studio.conversation.service.js` (809 lines)
- `src/services/conversation.states.js` (27 lines)
- `src/models/User.js` (schema definition)
- `src/models/Session.js` (inferred from usage)
- `src/utils/licensePlate.js` (49 lines)

No behavior invented. All documented features exist in code.

---

**Status:** ✅ Topic 2 Complete and Revised — Ready for review and Topic 3
