# Data Models — ConversationMessage

---

## Purpose

Individual message within agent conversation. Stores text, direction, sender, and source (agent vs worker vs system).

---

## Key Fields

| Field | Type | Purpose |
|-------|------|---------|
| `conversationId` | ObjectId | Reference to Conversation |
| `direction` | String | `'inbound'` or `'outbound'` |
| `text` | String | Message content |
| `userId` | ObjectId | Reference to User (customer) |
| `agentId` | ObjectId | Reference to Agent (for outbound) |
| `source` | String | Message origin (enum) |
| `providerMessageId` | String | WhatsApp provider message ID |
| `metadata` | Mixed | Flexible additional context |

---

## Relationships

**References:**
- Conversation (`conversationMessage.conversationId`)
- User (`conversationMessage.userId`)
- Agent (`conversationMessage.agentId`)

**Referenced by:** None

---

## Lifecycle

**Creation:** Each message sent or received in agent conversation  
**Deletion:** No automatic deletion logic observed in codebase  
**Direction:** `'inbound'` (customer → agent), `'outbound'` (agent → customer)

**Source enum:** `'agent'`, `'worker'`, `'system'`

Source distinguishes:
- `'agent'` — Human agent sent via dashboard
- `'worker'` — Background worker sent (auto-links)
- `'system'` — Automated system message

---

## Indexes

- `conversationId` + `createdAt` (compound, ascending)

---

## Used By

- **Topic 8** (Agent API) — Message creation and retrieval
- **Topic 9** (Socket.IO) — Real-time message events
- **Topic 10** (Async Jobs) — Worker-sent messages (`source: 'worker'`)

---

## Notes

Separate from Message model (used for bot sessions). ConversationMessage is for human agent conversations only.

`agentId` populated for outbound messages from agents. `userId` populated for inbound messages from customers.

Worker can send outbound messages (auto-links results) with `source: 'worker'`.

