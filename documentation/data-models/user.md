# Data Models — User

---

## Purpose

Customer identity. One document per phone number. Stores vehicle history and Studio flow state. No TTL index defined.

---

## Key Fields

| Field | Type | Purpose |
|-------|------|---------|
| `phone` | String | Unique identifier (E.164 format) |
| `language` | String | User preference (`'he'` or `'en'`) |
| `vehicles[]` | Array | Vehicle history |
| `vehicles[].plate` | String | Normalized plate (digits only) |
| `vehicles[].make` | String | Manufacturer |
| `vehicles[].model` | String | Model name |
| `vehicles[].year` | String | Manufacturing year |
| `vehicles[].color` | String | Vehicle color |
| `vehicles[].isActiveData` | Boolean | From active dataset (not inactive) |
| `vehicles[].lastUsedAt` | Date | Last selection timestamp |
| `lastUsedVehiclePlate` | String | Most recent vehicle reference |
| `state` | String | Studio flow state (enum) |
| `mode` | String | `'bot'` or `'human'` |
| `lastVehicle` | Mixed | Cached vehicle object |
| `lastPlate` | String | Last processed plate |

---

## Relationships

**Referenced by:**
- Session (`session.user`)
- Conversation (`conversation.userId`)
- ConversationMessage (`conversationMessage.userId`)
- AutoLinksRequest (`autoLinksRequest.userId`)
- PartRequest (`partRequest.user`)

**References:** None (top-level identity)

---

## Lifecycle

**Creation:** First message from phone number  
**Deletion:** No automatic deletion logic observed in codebase  
**Updates:** Vehicle data added via `upsertVehicle()` method

**State enum:** `'idle'`, `'awaiting_plate'`, `'menu_for_saved_car'`, `'awaiting_part_for_saved_car'`, `'awaiting_part_for_new_car'`

**Mode enum:** `'bot'`, `'human'`

---

## Indexes

- `phone` (unique)
- Standard timestamps (`createdAt`, `updatedAt`)

---

## Methods

- `upsertVehicle(vehicleData)` — Add or update vehicle in array

---

## Used By

- **Topic 6** (Bot State Machine) — State and mode fields
- **Topic 7** (Human Handoff) — Mode transitions
- **Topic 11** (Government API) — Vehicle data persistence

---

## Notes

Studio flow state stored on User model (not Session). Twilio Studio requires stateless webhook responses, so state persists here between calls.

Vehicle array maintains full history. `lastUsedVehiclePlate` points to most recent for quick access.

