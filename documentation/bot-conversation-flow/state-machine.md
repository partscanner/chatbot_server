# Bot Conversation Flow — State Machine

**Last Updated:** January 5, 2026

---

## Session-Based State Machine

**Service:** `src/services/conversation.service.js`  
**Constants:** `src/services/conversation.states.js`

### States

**`STATE_AWAITING_PLATE`**  
Waiting for license plate input from user.

**Handler:** `handleAwaitingPlateState()`  
**Expects:** 7-8 digit string  
**Success → Transitions To:** `STATE_AWAITING_PART`  
**Failure → Stays In:** `STATE_AWAITING_PLATE`

---

**`STATE_AWAITING_VEHICLE_CHOICE`**  
User has saved vehicle; choosing whether to reuse it.

**Handler:** `handleAwaitingVehicleChoice()`  
**Expects:** `'1'` (reuse) or `'2'` (new vehicle)  
**Success (1) → Transitions To:** `STATE_AWAITING_PART`  
**Success (2) → Transitions To:** `STATE_AWAITING_PLATE`  
**Failure → Stays In:** `STATE_AWAITING_VEHICLE_CHOICE`

---

**`STATE_AWAITING_PART`**  
Waiting for part description (free text).

**Handler:** `handleAwaitingPartState()`  
**Expects:** Non-empty string  
**Success → Mode Change:** `session.mode = 'HUMAN'`  
**Failure → Stays In:** `STATE_AWAITING_PART`

After success, session switches to human mode. State no longer changes. Handoff occurs.

---

**`STATE_COMPLETED`**  
Terminal state. Session closed. Not actively used in current flow.

When session reaches this state, a new session is created starting at `STATE_AWAITING_PLATE`.

---

### State Machine Diagram

```
                    ┌─────────────┐
                    │   START     │
                    └──────┬──────┘
                           │
              ┌────────────┴────────────┐
              │                         │
    No saved vehicle            Has saved vehicle
              │                         │
              ↓                         ↓
     ┌──────────────────┐      ┌──────────────────────┐
     │ AWAITING_PLATE   │      │ AWAITING_VEHICLE_    │
     │                  │      │ CHOICE               │
     └────────┬─────────┘      └──────┬───────────────┘
              │                       │           │
    Valid plate found          User chose 1  User chose 2
              │                       │           │
              │                       │           │
              └───────────────────────┴───────────┘
                           │
                           ↓
                  ┌────────────────┐
                  │ AWAITING_PART  │
                  └────────┬───────┘
                           │
                  Part description provided
                           │
                           ↓
                  ┌────────────────┐
                  │  HUMAN MODE    │ (handoff)
                  └────────────────┘
```

---

## User-Based State Machine

**Service:** `src/services/studio.conversation.service.js`  
**Schema:** `src/models/User.js`

### States

**`'idle'`**  
No active conversation flow.

**Handler:** `handleIdle()`  
**Transitions To:**  
- `'menu_for_saved_car'` if user has `lastVehicle` and `lastPlate`
- `'awaiting_plate'` if no saved vehicle

---

**`'menu_for_saved_car'`**  
User presented with saved vehicle; choosing option.

**Handler:** `handleMenuForSavedCar()`  
**Expects:** `'1'` or `'2'`  
**Success (1) → Transitions To:** `'awaiting_part_for_saved_car'`  
**Success (2) → Transitions To:** `'awaiting_plate'`  
**Failure → Stays In:** `'menu_for_saved_car'`

---

**`'awaiting_plate'`**  
Waiting for license plate.

**Handler:** `handleAwaitingPlate()`  
**Expects:** 7-8 digit string  
**Success → Transitions To:** `'awaiting_part_for_new_car'`  
**Failure → Stays In:** `'awaiting_plate'`

---

**`'awaiting_part_for_saved_car'`**  
Waiting for part description for saved vehicle.

**Handler:** `handleAwaitingPartForSavedCar()`  
**Expects:** Non-empty string  
**Success → Transitions To:** `'idle'` (and `user.mode = 'human'`)  
**Failure → Stays In:** `'awaiting_part_for_saved_car'`

---

**`'awaiting_part_for_new_car'`**  
Waiting for part description for newly looked up vehicle.

**Handler:** `handleAwaitingPartForNewCar()`  
**Expects:** Non-empty string  
**Success → Transitions To:** `'idle'` (and `user.mode = 'human'`)  
**Failure → Stays In:** `'awaiting_part_for_new_car'`

---

### State Machine Diagram

```
             ┌─────────────┐
             │    idle     │
             └──────┬──────┘
                    │
       ┌────────────┴───────────┐
       │                        │
  Has lastVehicle         No saved vehicle
       │                        │
       ↓                        ↓
┌────────────────┐      ┌──────────────┐
│ menu_for_      │      │ awaiting_    │
│ saved_car      │      │ plate        │
└───┬────────┬───┘      └──────┬───────┘
    │        │                 │
  1 │        │ 2          Valid plate
    │        │                 │
    ↓        └─────────────────┘
┌────────────────┐              │
│ awaiting_part_ │              ↓
│ for_saved_car  │      ┌──────────────────┐
└───────┬────────┘      │ awaiting_part_   │
        │               │ for_new_car      │
        │               └────────┬─────────┘
        └───────────────────┬────┘
                            │
                  Part description provided
                            │
                            ↓
                   ┌────────────────┐
                   │  idle + human  │ (handoff)
                   └────────────────┘
```

---

## Service Ownership

### Session-Based Handlers

All state handlers in `src/services/conversation.service.js`:
- `handleAwaitingPlateState()`
- `handleAwaitingVehicleChoice()`
- `handleAwaitingPartState()`

Invoked from main switch statement in `handleIncomingTextMessage()`:
```javascript
switch (session.state) {
  case STATE_AWAITING_PLATE:
    result = await handleAwaitingPlateState(session, user, text, from, messenger);
    break;
  // ...
}
```

### User-Based Handlers

All state handlers in `src/services/studio.conversation.service.js`:
- `handleIdle()`
- `handleMenuForSavedCar()`
- `handleAwaitingPlate()`
- `handleAwaitingPartForSavedCar()`
- `handleAwaitingPartForNewCar()`

Invoked from switch statement in `handleStudioMessage()`:
```javascript
switch (user.state) {
  case 'idle':
    result = await handleIdle(user, messageBody);
    break;
  // ...
}
```

---

## Unknown State Handling

### Session-Based
```javascript
default:
  console.warn(`Unknown state: ${session.state}`);
  await sendAndSaveMessage(session, from, 'didNotUnderstand', {}, session.language, messenger);
```

Sends generic "didn't understand" message. State unchanged.

### User-Based
```javascript
default:
  console.warn(`Unknown state: ${user.state}, resetting to idle`);
  user.state = 'idle';
  await user.save();
  result = await handleIdle(user, messageBody);
```

Resets to `'idle'` and re-processes message. Recovers automatically from corrupted state.

