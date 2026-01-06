# Agent API — Notes and Open Questions

**Last Updated:** January 5, 2026

---

This file lists factual uncertainties, inconsistencies, or unclear patterns found in the Agent API code.

---

## Authentication & Authorization

### No Token Refresh Mechanism

**Observation:** JWTs expire after `JWT_EXPIRES_IN` duration (e.g., 7 days, 24 hours).

**Current Behavior:** Agent must re-login after token expires.

**Question:** Is this the expected authentication pattern or should refresh tokens be implemented?

**Uncertainty:** Frontend handling of expired tokens during active session.

---

### No Token Revocation

**Code:** `auth.controller.js` — Tokens not stored in database.

**Current Behavior:** Valid tokens remain valid until expiration even if:
- Agent password changed
- Agent deactivated
- Agent deleted

**Question:** Should token blacklist or database tracking be implemented?

**Uncertainty:** Whether this is acceptable security tradeoff.

---

### Password Reset Not Implemented

**Routes:** No password reset endpoint visible.

**Observation:** Only login endpoint exists for authentication.

**Question:** How do agents reset forgotten passwords?

**Uncertainty:** Whether this is handled externally or not yet implemented.

---

### No Role-Based Access Control

**Observation:** Agent model has `role` field (`'agent'` or `'admin'`).

**Current Behavior:** Role not used for permission checks. All authenticated agents have same permissions.

**Question:** What is `'admin'` role intended for?

**Uncertainty:** Whether role-based permissions planned or not needed.

---

### Agent Registration Not Implemented

**Routes:** No agent registration endpoint visible.

**Observation:** Agents must be created directly in database.

**Question:** How are new agents added to system?

**Uncertainty:** Whether self-registration needed or admin-only provisioning acceptable.

---

### JWT Secret Minimum Length

**Code Comment:** `jwt.js` line 17 — "JWT signing secret (min 32 chars)"

**Observation:** Comment states "min 32 chars" but no validation enforces this.

**See:** Topic 4 (Environment Configuration)

**Question:** Should startup fail if secret too short?

**Uncertainty:** Whether this is enforced elsewhere or only recommendation.

---

### Agent Password Strength

**Observation:** No password strength requirements visible in code.

**Current Behavior:** Any non-empty string accepted as password.

**Question:** Should password complexity be enforced?

**Uncertainty:** Whether this is handled by frontend or should be backend validation.

---

## Conversation Lifecycle

### Assignment Logic

**Code:** `agent.controller.js` — `assignConversation()` sets `assignedAgent` field.

**Observation:** No automatic assignment logic visible.

**Question:** How are conversations assigned? Manually by agents? Queue-based? Round-robin?

**Uncertainty:** Whether assignment rules or algorithms exist elsewhere.

---

### Unassigned Conversations

**Observation:** `assignedAgent` can be `null`.

**Current Behavior:** Conversations can exist without assigned agent.

**Question:** Who handles unassigned conversations? Shared pool? First-come-first-serve?

**Uncertainty:** Business logic for conversation ownership.

---

### Multiple Agents Replying

**Observation:** No locking mechanism when agent sends reply.

**Question:** Can multiple agents reply to same conversation simultaneously?

**Current Behavior:** `assignedAgent` field exists but not enforced by API.

**Uncertainty:** Whether frontend prevents this or backend should.

---

### `mine` Filter Implementation

**Code:** `agent.controller.js` lines 178-182

```javascript
if (mine === 'true') {
  query.assignedAgent = req.agent._id;
}
```

**Observation:** `mine` filter uses `req.agent._id` (current authenticated agent).

**Question:** Should this also include conversations where agent sent messages but not assigned?

**Uncertainty:** Definition of "my conversations."

---

### Workflow Status `'no_answer'`

**Code:** `agent.routes.js` line 90 — System-managed status.

**Observation:** `no_answer` set by system (async job).

**Question:** Where is `no_answer` status set? What triggers it?

**See:** Topic 10 (Async Jobs)

**Uncertainty:** Exact timing and conditions for `no_answer`.

---

### Close vs Won/Lost

**Observation:** Three ways to end conversation:
- `PATCH /close` — Generic close
- `PATCH /workflow-status` with `'won'` — Successful close
- `PATCH /workflow-status` with `'lost'` — Unsuccessful close

**Question:** When should agents use each? Is `close` deprecated in favor of `won`/`lost`?

**Uncertainty:** Business workflow expectations for each action.

---

### User Mode Reset on Close

**Code:** `agent.controller.js` lines 500-510 — Closing conversation resets user to bot mode.

**Observation:** User immediately returned to bot state machine.

**Question:** What happens if user sends message during close operation?

**Uncertainty:** Race condition between close and inbound message.

---

### Preserved vs Cleared Context

**Code:** `agent.controller.js` lines 504-508

```javascript
user.partDescription = null; // Cleared
user.lastPlate = ...; // Preserved
user.lastVehicle = ...; // Preserved
```

**Question:** Why preserve vehicle but clear part description?

**Uncertainty:** Business logic rationale for selective clearing.

---

## Messaging & Reliability

### No Idempotency for Send Reply

**Code:** `agent.controller.js` — `sendReply()` has no deduplication.

**Current Behavior:** Multiple identical requests create multiple messages and send multiple WhatsApp messages.

**Question:** Should idempotency keys be implemented?

**Uncertainty:** Whether retry behavior causes duplicate messages in production.

---

### WhatsApp Send Failure Rollback

**Code:** `agent.controller.js` lines 387-395 — If WhatsApp send fails, no message record created.

**Current Behavior:** Message not persisted if external API fails.

**Question:** Should message be stored with "failed" status for retry?

**Uncertainty:** How frontend handles send failures (retry logic).

---

### Message Send Not Atomic

**Sequence:**
1. Send WhatsApp message (external API)
2. Create database record
3. Update conversation
4. Emit Socket.IO event

**Observation:** If database write fails after WhatsApp sent, customer receives message but no record exists.

**Question:** Should two-phase commit or compensation logic be implemented?

**Uncertainty:** Whether this failure scenario occurs in production.

---

### SAFE_SEND Not Applied to Agent Replies

**Observation:** `sendReply()` does not call `checkRecipientAllowed()`.

**Current Behavior:** Agents can send to any phone number in a conversation.

**Question:** Is this expected behavior or oversight?

**Uncertainty:** Whether agents should be restricted by SAFE_SEND configuration.

---

## API Design & Consistency

### List Conversations Response Key

**Code:** `agent.routes.js` line 53 — "The conversations array is under the key 'items'."

**Observation:** Response uses `items` key, not `conversations` key.

**Question:** Is this naming convention or historical artifact?

**Uncertainty:** Whether frontend depends on specific key name.

---

### Agent Listing Response Key

**Code:** `agent.controller.js` lines 560-567 — Maps `_id` to `id`.

**Observation:** Agents list uses `id` field instead of `_id`.

**Question:** Why different from conversations (which use `_id`)?

**Uncertainty:** Frontend expectations for ID field naming.

---

### Message Pagination Type

**Code:** `agent.controller.js` lines 301-302 — `before` parameter for cursor pagination.

**Observation:** Messages use cursor-based pagination. Conversations use page-based pagination.

**Question:** Why different pagination strategies?

**Uncertainty:** Whether this is optimal for frontend infinite scroll.

---

### lastMessageDirection Fallback Query

**Code:** `agent.controller.js` lines 208-226 — If `lastMessageDirection` undefined, queries last message.

**Observation:** Fallback query executed for every legacy conversation in list.

**Question:** Does this cause N+1 query problem for large lists?

**Uncertainty:** Performance impact when many legacy conversations exist.

---

### workflowStatus Default

**Code:** `agent.controller.js` lines 204-207 — Defaults to `'new'` if undefined.

**Observation:** Defensive default for legacy conversations.

**Question:** Should these be migrated in database or always handle at runtime?

**Uncertainty:** Whether this is temporary migration code or permanent fallback.

---

### Conversation Population Consistency

**Observation:**
- List endpoint populates: `userId` (phone, language), `assignedAgent` (_id, name, email, role)
- Get endpoint populates: `userId` (phone, language, lastPlate, lastVehicle), `assignedAgent` (same)

**Question:** Why different population for list vs get?

**Uncertainty:** Whether extra fields needed for detail view or optimization for list view.

---

## Security & Monitoring

### No Rate Limiting on Agent Endpoints

**Observation:** No rate limiting visible on `/agent/*` endpoints.

**Comparison:** Studio webhook has rate limiting (60 req/min per IP).

**Question:** Should agent endpoints have rate limiting?

**Uncertainty:** Whether authenticated agents trusted or need rate limits.

---

### No Audit Trail

**Observation:** No audit log for agent actions.

**Actions Not Logged:**
- Conversation assignment changes
- Workflow status changes
- Conversation closures
- Which agent sent which message (stored but not audited)

**Question:** Should audit trail be implemented?

**Uncertainty:** Compliance or business requirements for action history.

---

## Real-Time Events

### Socket.IO Room Name

**Code:** `agent.controller.js` lines 430, 438 — Emits to `'agents'` room.

**Observation:** Single room for all agents.

**Question:** How do agents join this room? Where is room membership managed?

**See:** Topic 9 (Socket.IO Realtime)

**Uncertainty:** Whether all agents receive all events or filtered by frontend.

---

## Data Management

### Conversation.firstAgentReplyAt

**Code:** `agent.controller.js` line 418 — `firstAgentReplyAt` field set on first reply.

**Observation:** Field tracked but not returned in API responses.

**Question:** Is this used for analytics or metrics?

**Uncertainty:** Where this field is used.

---

### Agent Deletion vs Deactivation

**Observation:** Agents have `isActive` field but no deletion visible.

**Question:** Can agents be deleted? Or only deactivated?

**Uncertainty:** Historical conversation records referencing deleted agents.

---

## Out of Scope

The following topics are covered elsewhere:

- **Socket.IO event handling** — Topic 9
- **Conversation model schema** — Topic 12
- **ConversationMessage model schema** — Topic 12
- **Agent model schema details** — Topic 12
- **No answer detection logic** — Topic 10
- **Security hardening** — Topic 13
- **JWT security best practices** — Topic 13
- **Rate limiting strategy** — Topic 13
