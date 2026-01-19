# Bot Conversation Flow — State Transitions

**Last Updated:** January 5, 2026

---

## Transition Triggers

State transitions occur when:
1. User input passes validation
2. External API call succeeds (government vehicle lookup)
3. User provides expected response format

State **does not** transition when:
- Validation fails
- API returns no results
- User input doesn't match expected format
- Empty or whitespace-only input received

---

## Session-Based Transitions

**Service:** `src/services/conversation.service.js`

### `STATE_AWAITING_PLATE` → `STATE_AWAITING_PART`

**Trigger:** Valid plate + successful government API lookup

**Steps:**
1. Validate plate format (7-8 digits) via `isValidIsraeliPlate()`
2. Send `'checkingVehicle'` message
3. Call `fetchVehicleByPlate()` to query government database
4. If found: populate `session.licensePlate`, `session.vehicleMake`, `session.vehicleModel`, `session.vehicleYear`, `session.vehicleColor`
5. Save vehicle to `user.vehicles` array via `user.upsertVehicle()`
6. Send `'vehicleFound'` + `'askPart'` messages
7. Transition: `session.state = STATE_AWAITING_PART`

**Failure paths:**
- Invalid plate → Stay in `STATE_AWAITING_PLATE`, send `'invalidPlate'`
- Plate not found in database → Stay in `STATE_AWAITING_PLATE`, send `'vehicleNotFound'`

---

### `STATE_AWAITING_VEHICLE_CHOICE` → `STATE_AWAITING_PART`

**Trigger:** User replies `'1'` (reuse saved vehicle)

**Steps:**
1. Normalize input: `text.trim().toLowerCase()`
2. Look up vehicle from `user.vehicles` matching `user.lastUsedVehiclePlate`
3. Copy vehicle data into `session.licensePlate`, `session.vehicleMake`, etc.
4. Update `vehicle.lastUsedAt`
5. Send `'vehicleFound'` + `'askPart'` messages
6. Transition: `session.state = STATE_AWAITING_PART`

**Fallback:** If saved vehicle not found in array, fall back to `STATE_AWAITING_PLATE`

---

### `STATE_AWAITING_VEHICLE_CHOICE` → `STATE_AWAITING_PLATE`

**Trigger:** User replies `'2'` (change vehicle)

**Steps:**
1. Normalize input: `text.trim().toLowerCase()`
2. Send `'welcome'` message
3. Transition: `session.state = STATE_AWAITING_PLATE`

---

### Part Description Received (`STATE_AWAITING_PART`)

**Handler:** `handleAwaitingPartState()`

**Trigger:** Non-empty part description text

**Fields Written:**
- `session.partDescription = cleanText`
- `session.mode = 'HUMAN'`

**Records Created:**
- `PartRequest` document with fields:
  - `user` — user ID
  - `session` — session ID
  - `vehicle` — vehicle snapshot (plate, make, model, year, color)
  - `partDescription` — user's text
  - `origin` — `'whatsapp'`
  - `status` — `'pending'`

**Messages Sent:**
- `'partReceived'` confirmation to user

**Side Effects:**
- Calls `notifyNewPartRequest()` (non-blocking, errors caught)

**State After:**
- `session.state` remains `STATE_AWAITING_PART`
- `session.mode = 'HUMAN'` prevents further bot processing

---

## User-Based Transitions

**Service:** `src/services/studio.conversation.service.js`

### `'idle'` → `'menu_for_saved_car'`

**Trigger:** User has `lastVehicle` and `lastPlate` set

**Steps:**
1. Build vehicle details block from `user.lastVehicle`
2. Send `'savedVehicleMenu'` message with details
3. Transition: `user.state = 'menu_for_saved_car'`

---

### `'idle'` → `'awaiting_plate'`

**Trigger:** User has no saved vehicle

**Steps:**
1. Send `'welcome'` message
2. Transition: `user.state = 'awaiting_plate'`

---

### `'menu_for_saved_car'` → `'awaiting_part_for_saved_car'`

**Trigger:** User replies `'1'`

**Steps:**
1. Normalize input: `messageBody.trim()`
2. Send `'askPartForSavedCar'` message
3. Transition: `user.state = 'awaiting_part_for_saved_car'`

---

### `'menu_for_saved_car'` → `'awaiting_plate'`

**Trigger:** User replies `'2'`

**Steps:**
1. Normalize input: `messageBody.trim()`
2. Send `'welcome'` message
3. Transition: `user.state = 'awaiting_plate'`

**Failure:** Any other input stays in `'menu_for_saved_car'`, sends `'menuInvalidChoice'`

---

### `'awaiting_plate'` → `'awaiting_part_for_new_car'`

**Trigger:** Valid plate + successful government API lookup

**Steps:**
1. Extract plate using `extractPlateFromText()` (regex for 7-8 consecutive digits)
2. Validate via `isValidIsraeliPlate()`
3. Call `fetchVehicleByPlate()`
4. If found: write to `user.lastPlate`, `user.lastVehicle`
5. Save vehicle to `user.vehicles` array via `user.upsertVehicle()`
6. Send confirmation message with vehicle details
7. Send `'askPart'` message
8. Transition: `user.state = 'awaiting_part_for_new_car'`

**Failure paths:**
- Invalid plate format → Stay in `'awaiting_plate'`, send `'invalidPlateRetry'`
- Plate not found → Stay in `'awaiting_plate'`, send `'plateNotFoundRetry'`
- API error → Set `user.state = 'idle'`, send `'systemError'`

---

### Part Description Received (`'awaiting_part_for_saved_car'`)

**Handler:** `handleAwaitingPartForSavedCar()`

**Trigger:** Non-empty part description text

**Fields Written:**
- `user.mode = 'human'`
- `user.state = 'idle'`

**Function Calls:**
- `createHandoffConversation(user, partDescription, requestId)` — Creates `Conversation` record (see Topic 3)
- `enqueueAutoLinksSend(...)` — Optionally enqueues async job if feature enabled (see Topic 13)

**Messages Sent:**
- `'partReceivedNeutral'` acknowledgment to user

**Failure Paths:**
- Empty text → Stay in `'awaiting_part_for_saved_car'`, send `'partDescriptionInvalid'`
- If `createHandoffConversation()` throws → Set `user.state = 'idle'`, send `'systemError'`

---

### Part Description Received (`'awaiting_part_for_new_car'`)

**Handler:** `handleAwaitingPartForNewCar()`

Same behavior as `'awaiting_part_for_saved_car'`. Uses same handoff logic with newly looked up vehicle.

---

## Invalid Input Handling

### Session-Based
When input doesn't match expected format:
- State unchanged
- Error message sent to user (`'invalidPlate'`, `'vehicleNotFound'`, `'didNotUnderstand'`)
- No retry limit enforced

### User-Based
Same behavior. No automatic reset after N failures.

---

## Reset Commands

**Service:** `studio.conversation.service.js` only

**Recognized patterns:** `/start`, `/restart`, `reset` (case-insensitive, after trim)

**Effect:**
- `user.state = 'idle'`
- `user.mode = 'bot'`
- `user.lastPlate = null`
- `user.lastVehicle = null`

**Scope:** Session-based system has no reset command.

---

## Human Mode Transition

After part description received:

**Session-Based:**
```javascript
session.mode = 'HUMAN';  // State stays STATE_AWAITING_PART
```

**User-Based:**
```javascript
user.mode = 'human';
user.state = 'idle';
```

After mode change, incoming messages route to `handleHumanModeMessage()` (see Topic 3).

---

## Transition Atomicity

State transitions are **not** atomic. Sequence:
1. Modify state field in memory
2. Call `await save()`
3. Send response message

If server crashes between steps, state may be inconsistent.

Recovery: User's next message triggers state handler for current persisted state.

---

## External Dependencies

### Government API
`fetchVehicleByPlate()` called during plate validation.

Configuration in `src/config/runtimeEnv.js`:
- `GOV_API_TIMEOUT_MS` — Default 10000ms
- `GOV_API_RETRIES` — Default 2
- `GOV_API_BASE_DELAY_MS` — Default 1000ms

**Failure:** If API unreachable or timeout, plate validation fails, state unchanged.

### Handoff Service
`createHandoffConversation()` called from user-based handlers.

See Topic 3 (Human Handoff) for implementation.

### Async Jobs
`enqueueAutoLinksSend()` called from user-based handlers if feature enabled.

See Topic 13 (Queue & Worker Architecture) for implementation.
