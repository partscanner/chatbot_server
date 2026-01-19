# User & Session Model — Session Model

**Last Updated:** January 2, 2026

---

## Model Definition

**File:** `src/models/Session.js`  
**Collection:** `sessions`  
**Primary Key:** MongoDB ObjectId  
**Indexed:** `{ user: 1, status: 1 }`

---

## What a Session Represents

A session represents one conversation flow in the standard webhook path. Sessions have defined lifecycle with automatic expiration after inactivity.

**Lifespan:** 30 minutes of inactivity (configurable via `SESSION_TTL_MINUTES`)  
**Scope:** Single conversation from start to part description

---

## User Reference

### `user`
**Type:** ObjectId (ref: 'User')  
**Required:** Yes  
**Index:** Yes

Reference to `User` document. One user can have multiple sessions over time (one active, multiple closed).

---

## State Management Fields

### `state`
**Type:** String (enum)  
**Values:** `'AWAITING_PLATE'` | `'AWAITING_VEHICLE_CHOICE'` | `'AWAITING_PART'` | `'COMPLETED'`  
**Required:** Yes

Tracks position in standard webhook state machine. See Topic 2 (Bot Conversation Flow) for transitions.

**Note:** Uses uppercase constants unlike `User.state` which uses lowercase strings.

### `mode`
**Type:** String (enum)  
**Values:** `'BOT'` | `'HUMAN'`  
**Default:** `'BOT'`  
**Index:** Yes

Determines message processing:
- `'BOT'` — messages processed by state machine
- `'HUMAN'` — messages saved but no bot response

See Topic 3 (Human Handoff) for mode transitions.

**Note:** Uses uppercase unlike `User.mode` which uses lowercase.

---

## Status Field

### `status`
**Type:** String (enum)  
**Values:** `'active'` | `'closed'`  
**Default:** `'active'`  
**Required:** Yes  
**Index:** Part of compound index

Tracks session lifecycle:
- `'active'` — current conversation
- `'closed'` — ended (expired, completed, or manually closed)

Only one active session per user at a time.

---

## Language Field

### `language`
**Type:** String (enum)  
**Values:** `'he'` | `'en'`  
**Default:** `'he'`

Language for this conversation. Detected from first message or inherited from user.

---

## Vehicle Snapshot Fields

Session stores temporary vehicle data for current conversation:

### `licensePlate`
**Type:** String  
**Default:** null

Plate confirmed in this conversation. Copied to `user.vehicles` after confirmation.

### `vehicleMake`, `vehicleModel`, `vehicleYear`, `vehicleColor`
**Type:** String  
**Default:** null

Vehicle details fetched from government API. Stored temporarily during conversation. Copied to `User.vehicles` via `user.upsertVehicle()` after confirmation.

---

## Part Description Field

### `partDescription`
**Type:** String  
**Default:** null

User's part request text. Set when part description received. Used to create `PartRequest` record during handoff.

---

## Confirmation Flag

### `awaitingNewSessionConfirmation`
**Type:** Boolean  
**Default:** false

Flag for session restart flow. Set when user is asked whether to start new conversation or continue existing one.

---

## Timestamp Fields

### `createdAt`
**Type:** Date  
**Default:** `Date.now()`

Session creation timestamp.

### `updatedAt`
**Type:** Date  
**Default:** `Date.now()`

Auto-updated on every save via pre-save hook.

### `lastInteractionAt`
**Type:** Date  
**Default:** `Date.now()`

Timestamp of most recent message in this session. Updated manually by handlers. Used for expiration check.

### `endedAt`
**Type:** Date  
**Default:** null

Set when session is closed via `markClosed()` method.

---

## Methods

### `markClosed(reason)`
**Instance method**

Closes session by setting:
- `status = 'closed'`
- `endedAt = new Date()`
- `updatedAt = new Date()`

Logs closure reason if provided.

**Called When:**
- Session expires (reason: `'expired'`)
- Session completes (reason: `'completed'`)
- Manual closure

---

## Static Methods

### `findActiveByUser(userId)`
**Static method**

Finds active session for user. Returns null if no active session.

**Query:**
```javascript
{ user: userId, status: 'active' }
```

**Used By:** `getOrCreateSession()` in `conversation.service.js`

---

## Session Lifecycle

### Creation
Created in `getOrCreateSession()` when:
- No active session exists for user
- OR active session has expired

Initial state determined by user's vehicle history:
- If `user.lastUsedVehiclePlate` found in `user.vehicles` → `STATE_AWAITING_VEHICLE_CHOICE`
- Otherwise → `STATE_AWAITING_PLATE`

### Expiration
Session expires when `lastInteractionAt` exceeds `SESSION_TTL_MINUTES` (30 minutes).

**Check:**
```javascript
const diffMinutes = (now - lastInteractionAt) / (1000 * 60);
return diffMinutes > SESSION_TTL_MINUTES;
```

**On Expiration:**
- Current session marked closed (reason: `'expired'`)
- New session created with fresh state

### Closure
Closed via `markClosed(reason)`:
- Manual closure (not shown in current code)
- Expiration
- Completion (not shown in current code)

---

## Services That Modify Session

### Session Fields Written By:

**`state`:**
- `conversation.service.js` — all state handlers

**`mode`:**
- `conversation.service.js` — `handleAwaitingPartState()`

**`status`:**
- `conversation.service.js` — `getOrCreateSession()` (via `markClosed()`)

**`licensePlate`, `vehicleMake`, `vehicleModel`, `vehicleYear`, `vehicleColor`:**
- `conversation.service.js` — `handleAwaitingPlateState()`
- `conversation.service.js` — `handleAwaitingVehicleChoice()`

**`partDescription`:**
- `conversation.service.js` — `handleAwaitingPartState()`

**`lastInteractionAt`:**
- `conversation.service.js` — `handleIncomingTextMessage()`

**`language`:**
- `conversation.service.js` — `detectLanguage()` on first message

---

## What Session Does NOT Track

Session does NOT store:
- Permanent vehicle history (stored in `User.vehicles`)
- Message history (stored in `Message` collection)
- Conversation metadata after handoff (stored in `Conversation`)
- User identity beyond reference ID
- Cross-session data

