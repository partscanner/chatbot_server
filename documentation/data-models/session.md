# Data Models — Session

---

## Purpose

Temporary bot conversation state for standard webhook flow. Expires after 30 minutes of inactivity. One active session per user at a time.

---

## Key Fields

| Field | Type | Purpose |
|-------|------|---------|
| `user` | ObjectId | Reference to User |
| `status` | String | `'active'` or `'closed'` |
| `state` | String | Bot state machine value (enum) |
| `mode` | String | `'BOT'` or `'HUMAN'` |
| `language` | String | Conversation language (`'he'` or `'en'`) |
| `licensePlate` | String | Collected plate number |
| `partDescription` | String | Collected part description |
| `vehicleMake` | String | Vehicle manufacturer |
| `vehicleModel` | String | Vehicle model |
| `vehicleYear` | String | Vehicle year |
| `vehicleColor` | String | Vehicle color |
| `awaitingNewSessionConfirmation` | Boolean | User chose to start new conversation |
| `lastInteractionAt` | Date | Last message timestamp |
| `endedAt` | Date | Session closure timestamp |

---

## Relationships

**References:**
- User (`session.user`)

**Referenced by:**
- Message (`message.session`)
- PartRequest (`partRequest.session`)

---

## Lifecycle

**Creation:** First message in standard webhook flow  
**TTL:** 30 minutes (configurable via `SESSION_TTL_MINUTES`)  
**Expiration:** Automatic via MongoDB TTL index on `lastInteractionAt`  
**Closure:** Manual when conversation ends

**State enum:** `'AWAITING_PLATE'`, `'AWAITING_VEHICLE_CHOICE'`, `'AWAITING_PART'`, `'COMPLETED'`

**Mode enum:** `'BOT'`, `'HUMAN'` (uppercase, unlike User model)

---

## Indexes

- `user` + `status` (compound)
- `user` (single)
- `lastInteractionAt` (TTL)

---

## Used By

- **Topic 6** (Bot State Machine) — State transitions and data collection
- **Topic 5** (Webhooks) — Session lookup and creation

---

## Notes

Session model is standard webhook specific. Studio flow uses User model state instead.

Vehicle fields populated from Government API lookup during conversation. Data copied to `User.vehicles` array on confirmation.

TTL enforcement requires MongoDB TTL index and periodic cleanup job.

