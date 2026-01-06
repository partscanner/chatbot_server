# Agent API — Summary

---

## What This Topic Covers

The Agent API provides HTTP endpoints for the agent dashboard frontend to authenticate agents, retrieve conversations, send messages to customers, and manage conversation state.

**Base Path:** `/agent`  
**Authentication:** Required for all endpoints (JWT via `Authorization` header)

---

## Files in This Topic

1. **`overview.md`** — What the API is, who uses it, endpoints overview
2. **`authentication.md`** — JWT authentication, login flow, token lifecycle
3. **`conversation-endpoints.md`** — List/get conversations, messages, assignment, workflow status
4. **`message-endpoints.md`** — Sending messages from agents to customers
5. **`error-handling.md`** — Error response format, status codes, validation patterns
6. **`notes.md`** — Open questions about authentication, idempotency, assignment logic

---

## Authentication

**JWT-based authentication:**
- `POST /auth/login` — Email/password login, returns JWT token
- `GET /auth/me` — Get current agent profile
- Tokens generated on login, not stored in database
- No token refresh or revocation mechanism
- Password hashing: bcrypt with salt rounds = 10
- Middleware `requireAgentAuth` applied to all `/agent/*` routes

---

## Conversation Endpoints

**Read operations:**
- `GET /agent/conversations` — Paginated list with filters
- `GET /agent/conversations/:id` — Single conversation details
- `GET /agent/conversations/:id/messages` — Message history
- `GET /agent/agents` — List active agents

**Write operations:**
- `POST /agent/conversations/:id/reply` — Send message to customer
- `PATCH /agent/conversations/:id/close` — Close conversation
- `PATCH /agent/conversations/:id/assign` — Assign/unassign agent
- `PATCH /agent/conversations/:id/workflow-status` — Update workflow status

**Filters:**
- `status` — `'open'` or `'closed'`
- `workflowStatus` — `'new'`, `'in_progress'`, `'no_answer'`, `'won'`, `'lost'`
- `agentId` — Filter by assigned agent
- `mine` — Filter by current authenticated agent

**Pagination:**
- Conversations: Page-based (`page`, `pageSize`)
- Messages: Cursor-based (`before`, `limit`)

---

## Workflow Status

**Five states:**
- `'new'` — Conversation created, no agent reply yet
- `'in_progress'` — Agent has replied
- `'no_answer'` — System-managed (Topic 10)
- `'won'` — Successfully completed
- `'lost'` — Unsuccessfully completed

**State transitions:**
- First agent reply transitions from `'new'` to `'in_progress'`
- Agents can manually set `'won'` or `'lost'` (also closes conversation)
- Agents can reactivate from `'no_answer'` to `'in_progress'`

---

## Message Sending

**Send reply flow:**
1. Validate conversation is open and text is not empty
2. Send WhatsApp message via provider (Meta or Twilio)
3. Create `ConversationMessage` record with `direction: 'outbound'`
4. Update conversation (timestamps, unread count, workflow status)
5. Emit Socket.IO events (`message:new`, `conversation:updated`)

**First reply behavior:**
- Transitions workflow status from `'new'` to `'in_progress'`
- Sets `conversation.firstAgentReplyAt`
- Resets `conversation.unreadCount` to 0

**Provider selection:**
- Uses same provider as bot messages (`config.messagingProvider`)
- Meta: WhatsApp Cloud API v21.0
- Twilio: Twilio SDK

---

## Error Handling

**HTTP status codes:**
- 400 — Bad Request (validation failures)
- 401 — Unauthorized (authentication required)
- 403 — Forbidden (inactive agent)
- 404 — Not Found (resource doesn't exist)
- 500 — Internal Server Error (database/external API failures)

**Response format:**
```json
{
  "success": false,
  "error": "Error message string"
}
```

**Error handling patterns:**
- All endpoints wrapped in try-catch
- Validation before processing
- Generic error messages (no internal details exposed)
- Detailed logging to console with `[AgentAPI]` prefix

---

## Observed Behavior

**Token lifecycle:**
- Tokens expire after `JWT_EXPIRES_IN` duration
- Valid tokens remain valid until expiration even if agent password changes or agent is deactivated
- Agent `isActive` field checked on every authenticated request

**Response key naming:**
- Conversations list uses `items` key (not `conversations`)
- Agents list uses `id` field (not `_id`)

**Close conversation effects:**
- Sets `status = 'closed'` and `unreadCount = 0`
- Returns user to bot mode (`user.mode = 'bot'`, `user.state = 'idle'`)
- Clears `user.partDescription` but preserves `lastPlate` and `lastVehicle`

**Message send sequence:**
- Sends WhatsApp message first (external API call, cannot be rolled back)
- Then creates database record
- If database write fails after WhatsApp sent, customer receives message but no record exists

**Legacy data handling:**
- `workflowStatus` defaults to `'new'` if undefined
- `lastMessageDirection` queries last message from database if undefined

**No idempotency:**
- Multiple identical send requests create multiple messages
- No request deduplication or idempotency keys

**Pagination differences:**
- Conversations use page-based pagination
- Messages use cursor-based pagination

**SAFE_SEND mode:**
- Bot messages subject to `SAFE_SEND` recipient allowlist
- Agent replies can send to any phone number in a conversation

**Role field:**
- Agent model has `role` field (`'agent'` or `'admin'`)
- Role not used for permission checks (all agents have same permissions)

---

## Out of Scope

The following are documented in other topics:

- Socket.IO event handling — Topic 9
- Conversation model schema — Topic 12
- ConversationMessage model schema — Topic 12
- Agent model schema — Topic 12
- No answer detection logic — Topic 10
- Security hardening — Topic 13

---

## Related Topics

- **Topic 4** — Environment Configuration (JWT secret)
- **Topic 6** — State Machine (user state reset on close)
- **Topic 7** — Human Handoff (conversation creation)
- **Topic 9** — Socket.IO (events emitted by API)
- **Topic 10** — Async Jobs (no answer detection)
- **Topic 12** — Data Models (Conversation, ConversationMessage, Agent)
- **Topic 13** — Security (authentication hardening)
