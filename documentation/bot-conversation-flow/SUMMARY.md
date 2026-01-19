# Topic 6: State Machine (Bot) — Summary

**Documentation Created:** January 5, 2026  
**Code Version:** Current as of documentation date

---

## Files in This Topic

**Folder:** `documentation/bot-conversation-flow/`

**6 documentation files:**

1. **`overview.md`** — What bot mode is, two separate state systems, when bot is active, relationship to handoff
2. **`state-storage.md`** — Where state lives (Session vs User models), lifecycle, persistence rules, differences between systems
3. **`state-machine.md`** — Complete state definitions for both systems, ASCII diagrams, state handlers, unknown state handling
4. **`state-transitions.md`** — Transition triggers, detailed transition paths for both systems, validation logic, failure paths
5. **`validation-and-guards.md`** — Input validation rules, plate format, vehicle confirmation, part description requirements
6. **`notes.md`** — Open questions about state machine behavior, edge cases, unclear patterns
7. **`SUMMARY.md`** — Documentation overview and key findings

---

## What Was Documented

### Two Independent State Machines (overview.md, state-machine.md)

**Session-Based (Standard Webhook):**
- **File:** `src/services/conversation.service.js`
- **Storage:** `Session.state` (MongoDB)
- **Entry:** `/whatsapp/webhook` (Topic 5)
- **States:** `STATE_AWAITING_PLATE`, `STATE_AWAITING_VEHICLE_CHOICE`, `STATE_AWAITING_PART`, `STATE_COMPLETED`
- **Constants:** Defined in `src/services/conversation.states.js`
- **Case:** SCREAMING_SNAKE_CASE

**User-Based (Studio):**
- **File:** `src/services/studio.conversation.service.js`
- **Storage:** `User.state` (MongoDB)
- **Entry:** `/studio/bot-webhook` (Topic 5)
- **States:** `'idle'`, `'awaiting_plate'`, `'menu_for_saved_car'`, `'awaiting_part_for_saved_car'`, `'awaiting_part_for_new_car'`
- **Format:** Lowercase strings with underscores
- **Case:** snake_case strings

### State Storage & Persistence (state-storage.md)

**Session Model:**
- Expires after 30 minutes of inactivity
- Vehicle data copied into session from `User.vehicles`
- Mode: `'BOT'` or `'HUMAN'`
- Status: `'active'`, `'closed'`, `'expired'`

**User Model:**
- Never expires (state persists indefinitely)
- Vehicle data referenced from `User.vehicles` array
- Mode: `'bot'` or `'human'`
- Stores `lastPlate`, `lastVehicle`, array of saved vehicles

**Why Two Systems:**
- Session-based: Original implementation, 30-minute TTL, session concept
- User-based: Added for Twilio Studio, stateless webhook responses, persistent state

### State Transitions (state-transitions.md)

**Transition Triggers:**
- Valid user input
- Successful external API calls (government vehicle lookup)
- Expected response format received

**No Transition When:**
- Validation fails
- API returns no results
- Input doesn't match expected format
- Empty or whitespace-only input

**Detailed Paths:**
- `AWAITING_PLATE` → `AWAITING_PART` (valid plate + API success)
- `AWAITING_VEHICLE_CHOICE` → `AWAITING_PART` (user chose '1')
- `AWAITING_VEHICLE_CHOICE` → `AWAITING_PLATE` (user chose '2')
- Part description → Human mode (handoff)

### Validation & Guards (validation-and-guards.md)

**Plate Validation:**
- Israeli license plate format: 7-8 digits
- Function: `isValidIsraeliPlate(text)`
- Regex: `/^\d{7,8}$/`

**Vehicle Choice Validation:**
- Expected: `'1'` or `'2'`
- Normalized: `text.trim().toLowerCase()`

**Part Description Validation:**
- Non-empty string required
- Whitespace-only rejected
- Function: `text.trim().length > 0`

---

## Key Findings

### 1. Two Completely Independent State Machines

**Critical Design:**
- Session-based and User-based systems operate independently
- Same user can have different states in both systems simultaneously
- Different naming conventions (constants vs strings)
- Different expiration policies (30 min vs never)

**Rationale:** Session-based is legacy for standard webhooks. User-based added for Studio integration.

### 2. State vs Mode Distinction

**State:** Where user is in conversation flow
- Examples: `AWAITING_PLATE`, `'awaiting_part_for_saved_car'`
- Determines which handler processes message
- Changes during bot conversation

**Mode:** Who handles messages
- Values: `'BOT'`/`'bot'` or `'HUMAN'`/`'human'`
- Determines routing (bot logic vs agent dashboard)
- Changes on handoff (Topic 7)

**Relationship:** Mode can be `'BOT'` with any state, or `'HUMAN'` (state frozen).

### 3. Unknown State Handling Differs

**Session-Based:**
```javascript
default:
  console.warn(`Unknown state: ${session.state}`);
  await sendAndSaveMessage(session, from, 'didNotUnderstand', {}, session.language, messenger);
```
**Behavior:** Sends error message, state unchanged.

**User-Based:**
```javascript
default:
  console.warn(`Unknown state: ${user.state}, resetting to idle`);
  user.state = 'idle';
  await user.save();
  result = await handleIdle(user, messageBody);
```
**Behavior:** Auto-recovers by resetting to `'idle'` and reprocessing.

### 4. State Persistence After Every Transition

**Session-Based:**
```javascript
session.state = STATE_AWAITING_PART;
await session.save();
```

**User-Based:**
```javascript
user.state = 'awaiting_part_for_saved_car';
await user.save();
```

**Pattern:** State changes immediately persisted to MongoDB. No in-memory-only state.

### 5. Vehicle Data Flow Differs

**Session-Based:**
- Vehicle data **copied** from `User.vehicles` into `session.vehicleMake`, `session.vehicleModel`, etc.
- Session has its own snapshot
- Changes to session don't affect `User.vehicles`

**User-Based:**
- Vehicle data **referenced** from `User.lastVehicle` or `User.vehicles` array
- No duplication
- Direct updates to `User.vehicles`

### 6. Entry State Determination

**Session-Based:**
```javascript
if (user.vehicles && user.vehicles.length > 0) {
  initialState = STATE_AWAITING_VEHICLE_CHOICE;
} else {
  initialState = STATE_AWAITING_PLATE;
}
```

**User-Based:**
```javascript
if (user.state === 'idle') {
  if (user.lastVehicle && user.lastPlate) {
    user.state = 'menu_for_saved_car';
  } else {
    user.state = 'awaiting_plate';
  }
}
```

**Pattern:** Saved vehicles determine starting state.

### 7. Handoff Trigger Point

**Both Systems:** Part description received

**Session-Based:**
- Sets `session.mode = 'HUMAN'`
- State remains `STATE_AWAITING_PART`
- Creates `PartRequest` document

**User-Based:**
- Sets `user.mode = 'human'`
- State resets to `'idle'`
- Handoff logic in Studio controller (Topic 7)

### 8. No Retry Counters

**Observation:** Neither system tracks validation failure count.

**Current Behavior:**
- User can fail validation infinitely
- Each failure sends same error message
- No escalation or timeout

### 9. External API Integration Point

**Government Vehicle Lookup:**
- Only called in `AWAITING_PLATE`/`'awaiting_plate'` states
- API failure keeps state unchanged
- Success required for transition

**Documented in:** Topic 11 (External Integrations)

### 10. State Machine Diagrams

**Session-Based (4 states + handoff):**
```
START → AWAITING_PLATE or AWAITING_VEHICLE_CHOICE
     → AWAITING_PART
     → HUMAN MODE (handoff)
```

**User-Based (5 states + handoff):**
```
idle → menu_for_saved_car or awaiting_plate
    → awaiting_part_for_saved_car or awaiting_part_for_new_car
    → idle + human mode (handoff)
```

**Full diagrams:** See `state-machine.md`

---

## Open Questions

**Documented in `notes.md`:**

1. Why two state machines instead of unifying them?
2. Session expiration: 30 minutes hardcoded or configurable?
3. User state never expires — intentional or oversight?
4. No retry limit for validation failures — by design?
5. State naming inconsistency (constants vs strings)
6. Mode casing inconsistency (`'BOT'` vs `'bot'`)
7. Studio flow returns to `'idle'` after handoff — why?
8. Session state remains `AWAITING_PART` after handoff — legacy?
9. No idempotency for part description handling
10. No concurrency protection for state changes

---

## Intentionally NOT Documented Here

**Deferred to other topics:**

- **Webhook parsing and routing** → Topic 5 (Webhooks & Inbound Flow)
- **Handoff creation and conversation model** → Topic 7 (Human Handoff)
- **Message sending (outbound)** → Not yet documented
- **Government API details** → Topic 11 (External Integrations)
- **n8n integration** → Topic 11 (External Integrations)
- **Auto-links async job** → Topic 10 (Async Jobs)
- **User and Session schemas** → Topic 12 (Data Models)
- **Security validation** → Topic 13 (Security)

---

## Code Quality Observations

### Strengths

**1. Clear State Separation**
- Each state has dedicated handler function
- Switch statements make flow explicit
- State transitions always persisted

**2. Validation Before Transition**
- All inputs validated before state change
- Invalid input doesn't corrupt state
- Clear error messages for each failure type

**3. Auto-Recovery (User-Based)**
- Unknown state resets to `'idle'` automatically
- Prevents user stuck in corrupted state
- Graceful degradation

**4. Vehicle Data Persistence**
- Successful lookups saved to `User.vehicles`
- Reusable across sessions
- Menu offers saved vehicle option

**5. External API Integration**
- Government API called only when needed
- Failure handling doesn't break flow
- Clear separation between validation and API call

### Areas of Uncertainty

**1. Dual State Systems**
- Why maintain two separate implementations?
- Potential for divergence over time
- Duplication of logic

**2. No Retry Limits**
- User can fail validation infinitely
- No escalation mechanism
- Potential for frustrated users

**3. State Naming Inconsistency**
- Session: `STATE_AWAITING_PLATE` (constant)
- User: `'awaiting_plate'` (string)
- Mode: `'BOT'` vs `'bot'` (casing differs)

**4. Session Expiration Handling**
- 30-minute hardcoded TTL
- No warning before expiration
- New session starts from beginning

**5. No Concurrency Protection**
- Multiple simultaneous messages could race
- No locking on state changes
- Potential for inconsistent state

---

## Verification Methods

**All documentation based on:**

1. **Direct code reading** — State handlers, transition logic (~800 lines)
2. **State constants** — `conversation.states.js`, User schema enum
3. **Switch statements** — Main routing logic in both services
4. **Handler implementations** — Each state's processing logic
5. **No assumptions** — Every behavior verified in code
6. **No speculation** — Uncertainties documented in notes.md

**Files Analyzed:**
- `src/services/conversation.service.js` (~550 lines)
- `src/services/studio.conversation.service.js` (~400 lines)
- `src/services/conversation.states.js` (~10 lines)
- `src/models/Session.js` (state enum)
- `src/models/User.js` (state enum)

**Total:** ~960 lines of state machine code documented

---

## Documentation Complete

Topic 6: State Machine (Bot) is now documented.

**Dependencies:**
- **Topic 5 (Webhooks & Inbound Flow)** — How messages enter state machine
- **Topic 7 (Human Handoff)** — What happens when state machine ends
- **Topic 10 (Async Jobs)** — Auto-links triggered after handoff
- **Topic 11 (External Integrations)** — Government API called during transitions
- **Topic 12 (Data Models)** — Session and User schema details

**Next Pending Topic:** Topic 8 (Agent API)

