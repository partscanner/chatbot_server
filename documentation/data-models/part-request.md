# Data Models — PartRequest

---

## Purpose

Part search request tracking for session-based handoff. Created when bot hands off to agent. Tracks status and agent assignment.

---

## Key Fields

| Field | Type | Purpose |
|-------|------|---------|
| `user` | ObjectId | Reference to User |
| `session` | ObjectId | Reference to Session |
| `vehicle.plate` | String | Vehicle plate |
| `vehicle.make` | String | Manufacturer |
| `vehicle.model` | String | Model name |
| `vehicle.year` | String | Year |
| `vehicle.color` | String | Color |
| `vehicle.isActiveData` | Boolean | From active dataset |
| `partDescription` | String | Part description |
| `origin` | String | Request source (enum) |
| `status` | String | Processing status (enum) |
| `internalNotes` | String | Agent notes |
| `agentSummary` | String | Agent summary |
| `followUpAt` | Date | Scheduled follow-up |
| `lastBotInteractionAt` | Date | Last bot message |
| `lastUserMessageAt` | Date | Last customer message |
| `lastSupportMessageAt` | Date | Last agent message |
| `hasUnreadAfterBot` | Boolean | Customer replied after bot |
| `assignedTo` | String | Assigned agent name |

---

## Relationships

**References:**
- User (`partRequest.user`)
- Session (`partRequest.session`)

**Referenced by:** None

---

## Lifecycle

**Creation:** Session-based handoff (bot → agent)  
**Deletion:** No automatic deletion logic observed in codebase  
**Status transitions:** `'pending'` → `'in_progress'` → `'completed'` or `'cancelled'`

**Status enum:** `'pending'`, `'in_progress'`, `'completed'`, `'cancelled'`

**Origin enum:** `'whatsapp'`, `'admin'`, `'studio'`

---

## Indexes

- `user` + `status`
- `session` + `createdAt` (descending)
- `followUpAt` + `status`
- `hasUnreadAfterBot` + `status`
- `createdAt`
- `assignedTo`

---

## Used By

- **Topic 7** (Human Handoff) — Session-based handoff tracking

---

## Notes

PartRequest is session-based handoff system. Separate from Conversation model (user-based handoff).

Two parallel handoff systems exist:
- PartRequest: Tied to Session
- Conversation: Tied to User (integrated with agent dashboard)

Vehicle data embedded in request (not referenced) for snapshot consistency.

