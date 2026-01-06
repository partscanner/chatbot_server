# Government Vehicle API — Data Persistence

---

## Where Data Is Stored

Vehicle data persisted in two models: `User` and `Session`.

`User.vehicles` array: Permanent storage for customer's vehicle history

`Session` fields: Temporary storage (30-minute TTL) for current conversation

---

## User Model Storage

Field: `vehicles` (array of vehicle objects)

Method: `User.upsertVehicle(vehicleData)` (lines 263-269 in conversation.service.js)

Vehicle object structure:
```
{
  plate: string,           // Normalized (digits only)
  make: string,            // From API or normalized
  model: string,           // From API or normalized
  year: number,            // Parsed integer
  color: string,           // From API
  isActiveData: boolean    // true if from active dataset, false if inactive
}
```

Upsert logic: Finds existing vehicle by plate, updates if found, adds if not found. Last accessed vehicle becomes `User.lastVehicle`.

---

## Session Model Storage

Fields populated from API response (lines 254-258 in conversation.service.js):
- `session.licensePlate` — Normalized plate
- `session.vehicleMake` — Manufacturer
- `session.vehicleModel` — Model
- `session.vehicleYear` — Year
- `session.vehicleColor` — Color

Values copied directly from `vehicleResult.data` object. Nulls preserved if API returns null.

---

## Data Flow

1. User enters license plate
2. Plate validated (7-8 digits)
3. `fetchVehicleByPlate()` called
4. API returns vehicle data
5. Data normalized via `mapToVehicleDTO()`
6. Session fields updated
7. `User.upsertVehicle()` called
8. User document saved

Both models updated in same transaction context (not atomic, sequential saves).

---

## Data Normalization

Manufacturer and model normalization via `normalizeMakeModel()` utility:
- Hebrew text processing
- Manufacturer name extraction from combined field
- Model name cleaning
- Output: English or transliterated names

Year normalization: String to integer conversion, null if invalid

Color: Stored as-is from API (Hebrew or English)

Plate: Digits only, no spaces or dashes

---

## Source Tracking

`isActiveData` field in User.vehicles tracks dataset source:
- `true` — Vehicle found in active dataset
- `false` — Vehicle found in inactive dataset

Used to indicate vehicle registration status to customer.

Session does not track source (not needed for temporary storage).

---

## Data Usage

**Bot conversation flow:**
- Retrieves vehicle from API
- Stores in Session for current conversation
- Stores in User.vehicles for future conversations
- Displays to customer for confirmation

**Studio conversation flow:**
- Same logic as bot flow
- Additionally extracts plate from user text via regex

**Returning users:**
- `User.lastVehicle` loaded from database
- User prompted to confirm or change vehicle
- If confirmed, Session populated from User.lastVehicle
- If changed, new API lookup performed

---

## Fields Not Persisted

VIN and engine model returned by API but not stored in User or Session models.

These fields available in API response but not used by conversation flow.

---

## Code Locations

- `src/services/conversation.service.js` lines 232-273: API call and persistence
- `src/services/studio.conversation.service.js` lines 364-455: Studio flow persistence
- `src/models/User.js`: `upsertVehicle()` method
- `src/models/Session.js`: Vehicle fields definition
- `src/utils/normalizeMakeModel.js`: Data normalization logic

