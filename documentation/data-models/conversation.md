# Data Models — Conversation

---

## Purpose

Human agent conversation created at handoff. Tracks conversation state, workflow status, unread messages, and agent assignment.

---

## Key Fields

| Field | Type | Purpose |
|-------|------|---------|
| `userId` | ObjectId | Reference to User |
| `userPhone` | String | Denormalized phone for queries |
| `status` | String | `'open'` or `'closed'` |
| `workflowStatus` | String | Business stage (enum) |
| `unreadCount` | Number | Messages from customer since last agent reply |
| `lastMessageDirection` | String | `'inbound'` or `'outbound'` |
| `lastMessagePreview` | String | Preview text for dashboard |
| `lastMessageAt` | Date | Most recent message timestamp |
| `firstAgentReplyAt` | Date | First response timestamp |
| `lastInboundAt` | Date | Last customer message timestamp |
| `lastOutboundAt` | Date | Last agent message timestamp |
| `plate` | String | Vehicle plate |
| `vehicle` | Mixed | Vehicle details object |
| `partDescription` | String | Part description |
| `preHandoff` | Mixed | n8n search results |
| `automation` | Object | Derived automation flags |
| `automation.n8nStatus` | String | n8n outcome status |
| `automation.autoResultsSent` | Boolean | Auto-links sent flag |
| `automation.failure` | Boolean | n8n failure flag |
| `automation.linksSentAt` | Date | Auto-links send timestamp |
| `automation.linksJobId` | String | BullMQ job ID |
| `assignedAgent` | ObjectId | Reference to Agent |

---

## Relationships

**References:**
- User (`conversation.userId`)
- Agent (`conversation.assignedAgent`)

**Referenced by:**
- ConversationMessage (`conversationMessage.conversationId`)
- AutoLinksRequest (`autoLinksRequest.conversationId`)

---

## Lifecycle

**Creation:** Human handoff triggered (bot → agent)  
**Deletion:** No automatic deletion logic observed in codebase  
**Closure:** Agent marks as `'won'` or `'lost'`, or auto-closed on status change

**Status enum:** `'open'`, `'closed'`

**WorkflowStatus enum:** `'new'`, `'in_progress'`, `'no_answer'`, `'won'`, `'lost'`

**Workflow transitions:**
- `'new'` → First message from customer after handoff
- `'in_progress'` → Agent replies
- `'no_answer'` → Agent replied but customer silent (threshold based)
- `'won'` / `'lost'` → Final states (conversation ends)

---

## Indexes

- `userId` + `status`
- `status` + `lastMessageAt` (descending)
- `assignedAgent` + `status`
- `assignedAgent` + `lastMessageAt` (descending)
- `workflowStatus` + `lastMessageAt` (descending)
- `status` + `workflowStatus`
- `status` + `workflowStatus` + `lastOutboundAt` (no-answer queries)

---

## Used By

- **Topic 7** (Human Handoff) — Creation and status management
- **Topic 8** (Agent API) — CRUD operations and queries
- **Topic 9** (Socket.IO) — Real-time updates
- **Topic 10** (Async Jobs) — n8n results persistence

---

## Notes

`preHandoff` field stores complete n8n response. `automation` field contains derived flags for easier dashboard queries (redundant by design).

Unread count increments on inbound, resets on outbound. Used with `lastMessageDirection` to show unread badge.

Agent assignment nullable (unassigned conversations available to all agents).

