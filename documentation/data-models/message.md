# Data Models — Message

---

## Purpose

Individual message within bot session. Stores message text, direction, type, and WhatsApp metadata.

---

## Key Fields

| Field | Type | Purpose |
|-------|------|---------|
| `session` | ObjectId | Reference to Session |
| `direction` | String | `'inbound'` or `'outbound'` |
| `type` | String | Message type (default `'text'`) |
| `body` | String | Message content |
| `whatsappMessageId` | String | Provider message ID |
| `from` | String | Sender phone number |
| `to` | String | Recipient phone number |
| `rawPayload` | Mixed | Original webhook payload |
| `sentByHuman` | Boolean | Sent by agent (not bot) |

---

## Relationships

**References:**
- Session (`message.session`)

**Referenced by:** None

---

## Lifecycle

**Creation:** Each message sent or received in bot session  
**Deletion:** No automatic deletion when session expires (TTL not applied)  
**Direction:** `'inbound'` (customer → bot), `'outbound'` (bot → customer)

---

## Indexes

- `session` + `createdAt` (compound, ascending)
- `session` (single)
- `sentByHuman` (single)
- `createdAt` (single)

---

## Used By

- **Topic 6** (Bot State Machine) — Message history and logging
- **Topic 5** (Webhooks) — Message persistence

---

## Notes

Separate from ConversationMessage model (used for agent conversations). Message is for bot sessions only.

`sentByHuman` flag indicates message sent by agent during bot conversation (rare edge case).

`rawPayload` stores complete webhook payload for debugging. Not used in business logic.

