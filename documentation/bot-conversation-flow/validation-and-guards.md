# Bot Conversation Flow — Validation and Guards

**Last Updated:** January 5, 2026

---

## License Plate Validation

**File:** `src/utils/licensePlate.js`

### Rules

Israeli license plates must be:
- 7 or 8 digits
- Digits only (non-digit characters stripped)

**Implementation:** `isValidIsraeliPlate(text)`

```javascript
// Strips all non-digits
const digitsOnly = text.replace(/\D/g, '');

// Checks length
if (digitsOnly.length < 7 || digitsOnly.length > 8) {
  return { valid: false, normalized: null };
}

return { valid: true, normalized: digitsOnly };
```

### Extraction Logic (Studio System)

**Function:** `extractPlateFromText(text)` in `studio.conversation.service.js`

Uses regex to find first occurrence of 7-8 consecutive digits:
```javascript
const match = text.match(/\d{7,8}/);
```

Allows plates embedded in sentences:
- `"My plate is 1234567"` → Extracts `1234567`
- `"1234567"` → Extracts `1234567`
- `"12345"` → No match (too short)
- `"123456789"` → Extracts `12345678` (first 8 digits)

After extraction, validates using `isValidIsraeliPlate()`.

---

## Vehicle Confirmation Logic

### Government API Lookup

**Service:** `src/services/vehicle.service.js`  
**Function:** `fetchVehicleByPlate(plate)`

**Returns:**
```javascript
{
  found: boolean,
  source: 'active' | 'inactive_with_data' | null,
  data: {
    plate: string,
    make: string,
    model: string,
    year: string,
    color: string
  } | null
}
```

### API Configuration

**URL:** `https://data.gov.il/api/3/action/datastore_search`  
**Resource IDs:**
- `GOV_RESOURCE_ID` — Active vehicles dataset
- `GOV_RESOURCE_ID_INACTIVE_WITH_DATA` — Inactive vehicles with historical data

**Timeout:** `GOV_API_TIMEOUT_MS` (default 10,000ms)  
**Retries:** `GOV_API_RETRIES` (default 2)  
**Delay:** `GOV_API_BASE_DELAY_MS` (default 1,000ms between retries)

### Search Strategy

1. Query active vehicles first
2. If not found, query inactive vehicles (if configured)
3. Return first match or `found: false`

### Validation Rules

Vehicle is considered "found" if:
- API returns HTTP 200
- Response contains `result.records` array
- Array has at least one record

No additional validation on vehicle data fields. Empty `make` or `model` allowed.

---

## Part Description Validation

**States:** `STATE_AWAITING_PART`, `'awaiting_part_for_saved_car'`, `'awaiting_part_for_new_car'`

### Rules

Part description must be:
- Non-null
- Non-empty after trimming
- At least 1 character

**Implementation:**
```javascript
if (!text || text.trim().length === 0) {
  // Reject
}
```

### No Content Validation

System does **not** validate:
- Whether text is actually a part name
- Whether text is in Hebrew/English
- Whether text makes sense
- Minimum or maximum length beyond > 0

Any non-empty string accepted.

---

## Menu Choice Validation

### Session-Based (`STATE_AWAITING_VEHICLE_CHOICE`)

**Expected Input:** `'1'` or `'2'`  
**Normalization:** `text.trim().toLowerCase()`  
**Case Sensitivity:** Case-insensitive (`'1'` same as `' 1 '`)

Invalid input:
- `'0'`, `'3'`, `'one'`, `'two'`, etc. → Stay in state, send error

### User-Based (`'menu_for_saved_car'`)

**Expected Input:** `'1'` or `'2'`  
**Normalization:** `messageBody.trim()`  
**Case Sensitivity:** Exact match required

Invalid input:
- Anything other than `'1'` or `'2'` → Stay in state, send `'menuInvalidChoice'`

---

## Safety Checks Before State Progression

### Before Transitioning to `STATE_AWAITING_PART`

**Session-Based:**
1. Plate format validated
2. Government API returned data
3. Vehicle data populated in session
4. Vehicle saved to user's vehicles array

**User-Based:**
1. Plate format validated
2. Government API returned data
3. Vehicle data saved to `user.lastVehicle`
4. Vehicle added to `user.vehicles`
5. `user.lastPlate` updated

If any step fails, state does not transition.

### Before Handoff

**Session-Based:**
1. Part description non-empty
2. `PartRequest` record created
3. `session.mode` set to `'HUMAN'`
4. Notification triggered (non-blocking)

**User-Based:**
1. Part description non-empty
2. `Conversation` record created via `createHandoffConversation()`
3. `user.mode` set to `'human'`
4. `user.state` reset to `'idle'`

If `createHandoffConversation()` fails:
- User still receives acknowledgment message
- State reset to `'idle'`
- Error logged but not surfaced to user

---

## Session Expiration (Session-Based Only)

**TTL:** 30 minutes (`SESSION_TTL_MINUTES`)

**Check:** `isSessionExpired(session)`
```javascript
const now = new Date();
const lastInteraction = new Date(session.lastInteractionAt);
const diffMinutes = (now - lastInteraction) / (1000 * 60);

return diffMinutes > SESSION_TTL_MINUTES;
```

**Effect:**
- Expired session marked `closed` with reason `'expired'`
- New session created starting at `STATE_AWAITING_PLATE` or `STATE_AWAITING_VEHICLE_CHOICE`

**Not Implemented in User-Based System:** User state never expires.

---

## What Happens When Validation Fails

### Invalid Plate
**Session:** Send `'invalidPlate'` message, stay in `STATE_AWAITING_PLATE`  
**User:** Send `'invalidPlateRetry'` message, stay in `'awaiting_plate'`

User can retry unlimited times.

### Plate Not Found in Database
**Session:** Send `'vehicleNotFound'` message, stay in `STATE_AWAITING_PLATE`  
**User:** Send `'plateNotFoundRetry'` message, stay in `'awaiting_plate'`

User can retry unlimited times.

### Empty Part Description
**Session:** Send `'didNotUnderstand'` message, stay in `STATE_AWAITING_PART`  
**User:** Send `'partDescriptionInvalid'` message, stay in current state

User can retry unlimited times.

### Invalid Menu Choice
**Session:** Send generic error, stay in `STATE_AWAITING_VEHICLE_CHOICE`  
**User:** Send `'menuInvalidChoice'` message, stay in `'menu_for_saved_car'`

User can retry unlimited times.

### API Timeout or Error
**Both Systems:** Send `'systemError'` message

**Session:** State unchanged, user can retry  
**User:** State reset to `'idle'`, flow restarts

---

## Language Detection

**Function:** `detectLanguage(text)` in `conversation.service.js`

**Rules:**
- If text contains Hebrew characters (`\u0590-\u05FF`) → `'he'`
- Else if text contains Latin letters (`a-zA-Z`) → `'en'`
- Else default to `'he'`

**Used For:**
- Setting initial `session.language` or `user.language`
- Selecting i18n message templates

**Not Used For:**
- Validation
- State transitions
- Blocking input

Language detection is a UX enhancement, not a guard.

---

## Retry Limits

**None enforced.**

User can:
- Submit invalid plates forever
- Enter wrong menu choices forever
- Send empty part descriptions forever

No automatic lockout or reset after N failures.

---

## Concurrent Message Handling

**No locking mechanism.**

If user sends two messages rapidly:
1. First message loads session/user state
2. Second message loads same state (before first finishes)
3. Both process in parallel
4. Last write wins

**Potential Issue:** State transitions may be lost if messages overlap.

**Mitigation:** WhatsApp typically enforces message ordering at provider level. Race conditions rare in practice.

---

## Unknown State Recovery

### Session-Based
Unknown state → Send generic error, state unchanged.

### User-Based
Unknown state → Reset to `'idle'`, re-process message.

User-based system self-heals from corrupted state.

