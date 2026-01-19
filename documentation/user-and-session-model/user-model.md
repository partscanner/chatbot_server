# User & Session Model — User Model

**Last Updated:** January 2, 2026

---

## Model Definition

**File:** `src/models/User.js`  
**Collection:** `users`  
**Primary Key:** `phone` (unique, indexed)

---

## Identity Field

### `phone`
**Type:** String  
**Required:** Yes  
**Unique:** Yes  
**Index:** Yes

Phone number in E.164 format (digits only, no prefix). Used as natural primary key for user lookup.

---

## State Management Fields

### `state`
**Type:** String (enum)  
**Values:** `'idle'` | `'awaiting_plate'` | `'menu_for_saved_car'` | `'awaiting_part_for_saved_car'` | `'awaiting_part_for_new_car'`  
**Default:** `'idle'`

Tracks user position in Studio flow state machine. See Topic 2 (Bot Conversation Flow) for state transitions.

### `mode`
**Type:** String (enum)  
**Values:** `'bot'` | `'human'`  
**Default:** `'bot'`

Determines message routing:
- `'bot'` — messages processed by state machine
- `'human'` — messages routed to agent dashboard

See Topic 3 (Human Handoff) for mode transitions.

---

## Language Field

### `language`
**Type:** String (enum)  
**Values:** `'he'` | `'en'`  
**Default:** `'he'`

User's preferred language for i18n message selection. Set during first interaction based on message content via `detectLanguage()`.

---

## Vehicle Storage Fields

### `vehicles`
**Type:** Array of objects

Permanent history of all vehicles associated with user. Each vehicle object contains:
- `plate` — normalized license plate (7-8 digits)
- `make` — vehicle manufacturer
- `model` — vehicle model name
- `year` — manufacturing year (string)
- `color` — vehicle color
- `isActiveData` — whether from active government dataset (boolean)
- `lastUsedAt` — timestamp of most recent use

Updated via `user.upsertVehicle()` method. If plate already exists, updates fields. If new, appends to array.

### `lastUsedVehiclePlate`
**Type:** String  
**Default:** null

Reference to most recently used vehicle plate. Updated automatically by `upsertVehicle()`.

Used to determine initial session state: if present and found in `vehicles` array, session starts at `STATE_AWAITING_VEHICLE_CHOICE`.

---

## Temporary Working Fields

### `lastPlate`
**Type:** String  
**Default:** null

Most recent plate processed in Studio flow. Used for handoff context. May differ from `lastUsedVehiclePlate`.

### `lastVehicle`
**Type:** Mixed (object)  
**Default:** null

Complete vehicle object for most recent Studio flow interaction. Used for handoff context and conversation creation.

---

## Timestamp Fields

### `createdAt`
**Type:** Date  
**Default:** `Date.now()`

User record creation timestamp. Never modified.

### `updatedAt`
**Type:** Date  
**Default:** `Date.now()`

Auto-updated on every save via pre-save hook.

---

## Methods

### `upsertVehicle(vehicleData)`
**Instance method**

Adds or updates vehicle in `vehicles` array. If vehicle with same plate exists, updates fields. If new, appends to array. Sets `lastUsedVehiclePlate` to this plate.

**Parameters:**
- `plate` — license plate (normalized)
- `make`, `model`, `year`, `color` — vehicle details
- `isActiveData` — from active dataset (boolean)

**Behavior:**
- Normalizes plate via `normalizePlate()`
- Finds existing vehicle by plate
- Updates existing or pushes new
- Sets `lastUsedAt` to current timestamp
- Updates `lastUsedVehiclePlate`

---

## Static Methods

### `findOrCreateByPhone(phone)`
**Static method**

Finds user by phone or creates if not found. Returns user document.

**Used By:**
- `conversation.service.js` — standard webhook flow
- `studio.conversation.service.js` — Studio flow (as `loadOrCreateUser()`)

**Creates User With:**
- `phone` — provided value
- `language` — `'he'` (default)
- All other fields use schema defaults

---

## Services That Modify User

### User Fields Written By:

**`state`:**
- `studio.conversation.service.js` — all state handlers

**`mode`:**
- `human.handoff.service.js` — `createHandoffConversation()`
- `studio.conversation.service.js` — mode checks and resets

**`language`:**
- `conversation.service.js` — `detectLanguage()` on first message

**`vehicles`, `lastUsedVehiclePlate`:**
- `conversation.service.js` — `handleAwaitingPlateState()`
- `studio.conversation.service.js` — `handleAwaitingPlate()`

**`lastPlate`, `lastVehicle`:**
- `studio.conversation.service.js` — `handleAwaitingPlate()`

---

## What User Does NOT Track

User does NOT store:
- Session-specific conversation state (stored in `Session`)
- Message history (stored in `Message` or `ConversationMessage`)
- Part descriptions (stored in `Session` or `Conversation`)
- Temporary state for standard webhook flow
- Agent assignments
- Conversation metadata

