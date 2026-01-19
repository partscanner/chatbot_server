# Bot Conversation Flow — State Storage

**Last Updated:** January 5, 2026

---

## Where State Lives

State is persisted in MongoDB. Two different schemas track state depending on entry point.

### Session Model (Standard Webhook)

**File:** `src/models/Session.js`  
**State Field:** `Session.state` (enum)  
**Valid Values:** Defined in `src/services/conversation.states.js`

```
STATE_AWAITING_PLATE
STATE_AWAITING_VEHICLE_CHOICE
STATE_AWAITING_PART
STATE_COMPLETED
```

Additional session fields:
- `mode` — `'BOT'` or `'HUMAN'`
- `status` — `'active'`, `'closed'`, `'expired'`
- `licensePlate` — Stored plate number
- `vehicleMake`, `vehicleModel`, `vehicleYear`, `vehicleColor` — Cached vehicle data
- `partDescription` — User's part request text
- `lastInteractionAt` — Timestamp for TTL expiration

### User Model (Studio Webhook)

**File:** `src/models/User.js`  
**State Field:** `User.state` (enum)  
**Valid Values:** Hardcoded in schema

```
'idle'
'awaiting_plate'
'menu_for_saved_car'
'awaiting_part_for_saved_car'
'awaiting_part_for_new_car'
```

Additional user fields:
- `mode` — `'bot'` or `'human'`
- `lastPlate` — Most recent plate processed
- `lastVehicle` — Full vehicle object (plate, make, model, year, color)
- `vehicles` — Array of saved vehicles
- `lastUsedVehiclePlate` — Reference to most recently used vehicle

---

## Why Two Systems Exist

**Session-based:** Original implementation. Sessions expire after 30 minutes of inactivity (`SESSION_TTL_MINUTES`). New session created for each conversation. Vehicle data copied from `User.vehicles` into session at start.

**User-based:** Added for Twilio Studio integration. Studio expects stateless webhook responses. State must persist on `User` document between webhook calls. No session concept in Studio flow.

Both systems work independently. A user can have both a Session (from standard webhook) and User state (from Studio webhook) simultaneously if they message from different channels.

---

## State Lifecycle

### Session-Based Lifecycle

1. **Creation:** `Session.create()` called in `getOrCreateSession()` when no active session exists
2. **Initial State:** `STATE_AWAITING_PLATE` or `STATE_AWAITING_VEHICLE_CHOICE` (if user has saved vehicle)
3. **Transitions:** State updated in-place by handlers (`session.state = STATE_AWAITING_PART`)
4. **Persistence:** `await session.save()` after state change
5. **Expiration:** Session marked `closed` if `lastInteractionAt` exceeds 30 minutes
6. **Completion:** Session marked `closed` with reason `'completed'` after handoff

### User-Based Lifecycle

1. **Creation:** `User.create()` called in `loadOrCreateUser()` for new phone numbers
2. **Initial State:** `'idle'`
3. **Transitions:** State updated by handlers (`user.state = 'awaiting_plate'`)
4. **Persistence:** `await user.save()` after state change
5. **Reset:** State set to `'idle'` when user sends reset command or handoff completes
6. **No Expiration:** User state never expires; remains in last state indefinitely

---

## State Persistence Rules

### Session State
- Saved after every state transition
- Saved after vehicle data populated
- Saved after mode change (`BOT` → `HUMAN`)
- Not saved if validation fails (state remains unchanged)

### User State
- Saved after every state transition
- Saved when vehicle added to `vehicles` array
- Saved when `lastPlate` or `lastVehicle` updated
- Saved on mode change (`bot` → `human`)

---

## Differences Between Systems

| Aspect | Session-Based | User-Based |
|--------|---------------|------------|
| State field | `Session.state` | `User.state` |
| State format | Constants (`STATE_*`) | Strings (`'idle'`, `'awaiting_plate'`) |
| Expiration | 30 minutes | Never |
| Vehicle storage | Copied into session | Referenced from `User.vehicles` |
| Entry point | `/whatsapp/webhook` | `/studio/bot-webhook` |
| Service file | `conversation.service.js` | `studio.conversation.service.js` |
| Return value | `{userId, sessionId, state, mode, actions}` | `{reply, handoff, handoff_message}` |

---

## Determining Active State

### For Standard Webhook
```javascript
const session = await Session.findActiveByUser(user._id);
if (session && !isSessionExpired(session)) {
  // Use session.state
}
```

### For Studio Webhook
```javascript
const user = await User.findOne({ phone });
// Use user.state (always available)
```

---

## State Not Stored

The following are **not** persisted as state:
- Whether government API call succeeded (determined per-request)
- Whether vehicle was found in database (checked on-demand)
- Number of validation failures (no retry counter)
- Conversation message history (stored separately in `Message` or `ConversationMessage` collections)

