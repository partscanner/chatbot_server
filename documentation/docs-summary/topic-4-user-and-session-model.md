# Topic 4 Documentation Summary

**Topic:** User & Session Model  
**Date Completed:** January 2, 2026  
**Files Created:** 5

---

## Files Created

### 1. `documentation/user-and-session-model/overview.md`
**Covers:**
- What User represents (persistent identity)
- What Session represents (temporary conversation)
- Why both exist (two separate flows)
- Data flow between models (copy vs reference)
- Source of truth by flow

### 2. `documentation/user-and-session-model/user-model.md`
**Covers:**
- Model definition and primary key (phone)
- State management fields (state, mode)
- Vehicle storage (vehicles array, lastUsedVehiclePlate)
- Temporary working fields (lastPlate, lastVehicle)
- Methods (upsertVehicle, findOrCreateByPhone)
- Services that modify User fields
- What User does NOT track

### 3. `documentation/user-and-session-model/session-model.md`
**Covers:**
- Model definition and indexes
- User reference relationship
- State management fields (state, mode, status)
- Vehicle snapshot fields
- Part description storage
- TTL and expiration (30 minutes)
- Methods (markClosed, findActiveByUser)
- Services that modify Session fields
- What Session does NOT track

### 4. `documentation/user-and-session-model/lifecycle-and-interaction.md`
**Covers:**
- New user lifecycle (standard vs Studio)
- Returning user lifecycle (with/without saved vehicles)
- Session expiration behavior
- User already in human mode handling
- Data flow Session → User (vehicle confirmation)
- Data flow User → Session (initial state, vehicle reuse)
- Simultaneous existence of both models
- Mode transitions
- State reset mechanisms
- Persistence comparison table

### 5. `documentation/user-and-session-model/notes.md`
**Covers:**
- Model duplication questions
- Casing inconsistency (uppercase vs lowercase)
- Unused state value ('COMPLETED')
- Session mode reset unclear
- Vehicle data redundancy
- Language detection behavior
- Unused confirmation flag
- Multiple active sessions possibility
- Timestamp fields purpose
- Vehicle array growth
- Data migration between flows
- Session closure reasons

---

## Core Concepts

### User Model

Represents persistent customer identity across all interactions.

**Primary Key:** Phone number (unique)  
**Lifespan:** Permanent  
**Used By:** Both flows, but especially Studio

**Key Fields:**
- `state` — Studio flow bot state
- `mode` — `'bot'` | `'human'`
- `vehicles` — permanent vehicle history array
- `lastUsedVehiclePlate` — reference to most recent vehicle
- `lastPlate`, `lastVehicle` — temporary working fields

### Session Model

Represents temporary conversation in standard webhook flow.

**Primary Key:** MongoDB ObjectId  
**Lifespan:** 30 minutes of inactivity  
**Used By:** Standard webhook flow only

**Key Fields:**
- `state` — bot state (uppercase constants)
- `mode` — `'BOT'` | `'HUMAN'` (uppercase)
- `status` — `'active'` | `'closed'`
- `licensePlate`, `vehicleMake`, etc. — temporary vehicle snapshot
- `partDescription` — user's part request
- `lastInteractionAt` — for expiration check

---

## Why Both Exist

The system implements two entry points with different persistence needs:

**Studio Webhook (`/studio/bot-webhook`):**
- Twilio Studio expects stateless webhook responses
- State must persist on User between calls
- No session concept
- User.state and User.mode are source of truth

**Standard Webhook (`/whatsapp/webhook`):**
- Original implementation
- Sessions provide isolated conversation contexts
- Automatic expiration after 30 minutes
- Session.state and Session.mode are source of truth

---

## Data Flow

### Session → User (Vehicle Confirmation)

When vehicle confirmed in session:
```javascript
user.upsertVehicle({ plate, make, model, year, color, isActiveData });
```

Vehicle data **copied** from Session into User.vehicles array. User becomes permanent storage.

### User → Session (Initial State)

When creating session:
```javascript
const hasLastVehicle = user.lastUsedVehiclePlate && 
                      user.vehicles.find(v => v.plate === user.lastUsedVehiclePlate);

if (hasLastVehicle) {
  initialState = STATE_AWAITING_VEHICLE_CHOICE;
}
```

Session **reads** User data to determine initial state. Does not modify User.

---

## Key Behaviors

### Session Expiration

Sessions expire after 30 minutes of inactivity (`SESSION_TTL_MINUTES`).

**Check:** Compare `lastInteractionAt` to current time  
**Action:** Mark session closed, create new session with fresh state  
**Data Loss:** Session progress discarded  
**Data Preserved:** User.vehicles history intact

### Mode Transitions

**Bot → Human:**
- Standard: `session.mode = 'HUMAN'`
- Studio: `user.mode = 'human'`, `user.state = 'idle'`

**Human → Bot:**
- Standard: No reset mechanism shown
- Studio: Reset command or defensive recovery

### Defensive Recovery (Studio Only)

If `user.mode = 'human'` but no open conversation:
- System auto-resets to `user.mode = 'bot'`, `user.state = 'idle'`
- User continues with bot flow

Standard webhook has no equivalent recovery.

---

## Design Characteristics

### Independent Models

User and Session are separate with different responsibilities. Not parent-child relationship.

### Data Copying

Vehicle data **copied** between models, not referenced. Changes in one do not affect the other until explicitly synced.

### Simultaneous Existence

User can have:
- Active user state (Studio flow)
- Active session state (standard webhook)
- Both at same time if messaging from different channels

States can diverge. No synchronization.

### Casing Inconsistency

- User: `'bot'`, `'human'`, `'idle'` (lowercase)
- Session: `'BOT'`, `'HUMAN'`, `'AWAITING_PLATE'` (uppercase)

Both represent same concepts with different conventions.

---

## Code References

All information verified against:
- `src/models/User.js` (166 lines)
- `src/models/Session.js` (112 lines)
- `src/services/conversation.service.js` (usage patterns)
- `src/services/studio.conversation.service.js` (usage patterns)

No behavior invented. All documented features exist in code.

---

## Open Questions

Listed in `notes.md`:

- Why are both models needed? Is Session legacy?
- Why casing inconsistency (uppercase vs lowercase)?
- Why is `Session.state = 'COMPLETED'` defined but never used?
- How do sessions return to bot mode from human mode?
- Why three overlapping vehicle storage mechanisms?
- Is `awaitingNewSessionConfirmation` flag used?
- What prevents multiple active sessions per user?
- Do vehicle arrays grow indefinitely?
- What happens when user messages from both channels?

All listed factually without speculation.

---

**Status:** ✅ Topic 4 Complete — Ready for review

