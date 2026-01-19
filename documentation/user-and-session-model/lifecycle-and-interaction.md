# User & Session Model — Lifecycle and Interaction

**Last Updated:** January 2, 2026

---

## New User Lifecycle

### First Message (Standard Webhook)

**Sequence:**
1. Message arrives at `/whatsapp/webhook`
2. `User.findOrCreateByPhone(phone)` called
3. If user not found, creates with defaults:
   - `phone` — provided value
   - `language` — `'he'`
   - `state` — `'idle'`
   - `mode` — `'bot'`
   - `vehicles` — empty array
4. `getOrCreateSession(user)` called
5. No active session exists, creates new session:
   - `user` — user ID
   - `state` — `'AWAITING_PLATE'` (no saved vehicles)
   - `status` — `'active'`
   - `mode` — `'BOT'`
6. Bot processes message based on session state

### First Message (Studio Webhook)

**Sequence:**
1. Message arrives at `/studio/bot-webhook`
2. `loadOrCreateUser(phone)` called (equivalent to `findOrCreateByPhone()`)
3. If user not found, creates with same defaults as above
4. No session created
5. Bot processes message based on user state
6. User state transitions directly

---

## Returning User Lifecycle

### With Saved Vehicles (Standard Webhook)

**Sequence:**
1. `User.findOrCreateByPhone(phone)` finds existing user
2. User has `lastUsedVehiclePlate` and matching vehicle in `vehicles` array
3. `getOrCreateSession(user)` creates new session with:
   - `state` — `'AWAITING_VEHICLE_CHOICE'` (skip plate input)
   - Vehicle data not copied to session yet (happens after user confirms)
4. Bot presents saved vehicle, asks to confirm or change

### With Saved Vehicles (Studio Webhook)

**Sequence:**
1. `loadOrCreateUser(phone)` finds existing user
2. User has `lastVehicle` and `lastPlate`
3. If `user.state = 'idle'`, transitions to `'menu_for_saved_car'`
4. Bot presents saved vehicle menu (option 1 or 2)

### No Saved Vehicles

Both flows start from initial state:
- Standard webhook: Session starts at `'AWAITING_PLATE'`
- Studio webhook: User starts at `'awaiting_plate'`

---

## Session Expiration Behavior

**Applies to:** Standard webhook flow only

### Expiration Check

Performed in `getOrCreateSession()`:
```javascript
if (session && isSessionExpired(session)) {
  session.markClosed('expired');
  await session.save();
  session = null;
}
```

**TTL:** 30 minutes since `lastInteractionAt`

### After Expiration

1. Current session marked `closed`, `endedAt` set
2. New session created with fresh state
3. User data (vehicles) still available
4. If user has saved vehicle, new session starts at `'AWAITING_VEHICLE_CHOICE'`
5. If no saved vehicle, starts at `'AWAITING_PLATE'`

**Data Loss:**
- Session-specific progress (current plate, part description) discarded
- User's permanent data (vehicles array) preserved

---

## User Already in Human Mode

### Standard Webhook

**Check in `handleIncomingTextMessage()`:**
```javascript
if (session.mode === 'HUMAN') {
  // Save message, update timestamp, return early
}
```

Messages saved to `Message` collection but not processed by bot. No state transitions.

### Studio Webhook

**Check in `handleStudioMessage()`:**
```javascript
if (user.mode === 'human') {
  // Check for open conversation
  // Route to handleHumanModeMessage()
}
```

**Defensive Recovery:**
If no open conversation found:
- Reset `user.mode = 'bot'`
- Reset `user.state = 'idle'`
- Continue with bot flow

---

## Data Flow: Session to User

### Vehicle Confirmation

When vehicle confirmed in `handleAwaitingPlateState()`:
```javascript
user.upsertVehicle({
  plate: validation.normalized,
  make: vehicleResult.data.make,
  model: vehicleResult.data.model,
  year: vehicleResult.data.year,
  color: vehicleResult.data.color,
  isActiveData: vehicleResult.source === 'active'
});
await user.save();
```

**Result:**
- Vehicle added to `user.vehicles` array (or updated if exists)
- `user.lastUsedVehiclePlate` set to this plate
- Session retains its own copy in `session.licensePlate`, etc.

**Copy, Not Reference:** Vehicle data duplicated. Session changes do not affect user until explicitly copied.

---

## Data Flow: User to Session

### Session Creation

When creating session in `getOrCreateSession()`:
```javascript
const hasLastVehicle = user.lastUsedVehiclePlate && 
                      user.vehicles && 
                      user.vehicles.find(v => v.plate === user.lastUsedVehiclePlate);

let initialState = STATE_AWAITING_PLATE;

if (hasLastVehicle) {
  initialState = STATE_AWAITING_VEHICLE_CHOICE;
}
```

**User data read:**
- `user.lastUsedVehiclePlate`
- `user.vehicles`

**Session created with:** Initial state only. Vehicle data not copied until user confirms reuse.

### Vehicle Reuse

When user confirms in `handleAwaitingVehicleChoice()`:
```javascript
const vehicle = user.vehicles.find(v => v.plate === user.lastUsedVehiclePlate);

session.licensePlate = vehicle.plate;
session.vehicleMake = vehicle.make;
// ... copy other fields
```

Vehicle data copied from `User.vehicles` into session fields.

---

## Simultaneous Existence

A user can have:
- Active user state (`user.state`, `user.mode`)
- Active session state (`session.state`, `session.mode`)

**Scenario:** User messages from both Studio webhook and standard webhook:
- Studio webhook operates on `user.state`, `user.mode`
- Standard webhook operates on `session.state`, `session.mode`
- States diverge independently
- No synchronization mechanism

**Impact:** User can be in different states in different channels. This is by design but can cause confusion.

---

## Source of Truth by Flow

### Studio Flow

**User is source of truth:**
- `user.state` — current bot state
- `user.mode` — bot or human
- `user.lastPlate`, `user.lastVehicle` — current context
- `user.vehicles` — vehicle history

Session model not used in Studio flow.

### Standard Webhook Flow

**Both models are source of truth:**
- `session.state`, `session.mode` — current conversation state
- `session.licensePlate`, `session.partDescription` — current conversation data
- `user.vehicles` — permanent vehicle history
- `user.lastUsedVehiclePlate` — determines session initial state

Session is temporary working memory. User is permanent storage.

---

## Mode Transitions

### Bot to Human

**Standard Webhook:**
```javascript
session.mode = 'HUMAN';
```

**Studio Webhook:**
```javascript
user.mode = 'human';
user.state = 'idle';
```

See Topic 3 (Human Handoff) for complete handoff logic.

### Human to Bot

**Standard Webhook:** No code path shown for resetting `session.mode` from `'HUMAN'` to `'BOT'`.

**Studio Webhook:** Reset command or defensive recovery:
```javascript
user.mode = 'bot';
user.state = 'idle';
```

---

## State Reset

### Standard Webhook

No explicit reset command. Session expires after 30 minutes, creating fresh session.

Manual reset not implemented.

### Studio Webhook

Reset commands (`/start`, `/restart`, `reset`):
```javascript
user.state = 'idle';
user.mode = 'bot';
user.lastPlate = null;
user.lastVehicle = null;
```

User can manually restart flow at any time.

---

## Persistence Comparison

| Aspect | User | Session |
|--------|------|---------|
| Lifespan | Permanent | 30 minutes |
| Expiration | Never | After inactivity |
| Deletion | Never | Marked closed |
| Vehicle history | Permanent array | Temporary snapshot |
| State storage | Studio flow | Standard webhook flow |
| Scope | All interactions | Single conversation |
| Creation trigger | First message | Each new conversation |

