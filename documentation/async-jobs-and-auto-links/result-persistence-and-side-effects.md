# Async Jobs & Auto-links — Result Persistence and Side Effects

---

## Result Storage

Results persisted in three MongoDB collections: `AutoLinksRequest`, `Conversation`, `ConversationMessage`.

---

## AutoLinksRequest Model

File: `src/models/AutoLinksRequest.js`. Single source of truth for job state and results.

Status lifecycle: `queued` → `processing` → (`links_found` | `no_links` | `error`).

Methods: `setProcessing()`, `setLinksFound(results, metadata)`, `setNoLinks(metadata)`, `setError(errorCode, errorMessage, metadata)`, `isTerminal()`, `isActive()`.

Fields populated by worker on completion:
- Success: `status`, `results` (array or empty), `completedAt`, `n8nDurationMs`, `sendDurationMs`, `conversationId`, `providerMessageId`
- Error: `status`, `errorCode`, `errorMessage`, `completedAt`, `n8nDurationMs` (if available), `conversationId` (if created)

Timing: `enqueuedAt` (at creation), `processingStartedAt` (worker starts), `completedAt` (worker finishes), `n8nDurationMs`, `sendDurationMs`.

---

## Conversation Model

File: `src/models/Conversation.js`. Created by worker after successful WhatsApp send.

**`preHandoff` field** (Mixed type, populated at lines 270-284): Stores complete n8n search results for agent reference. Structure: `{ n8n: { status, results, errorCode, errorMessage, meta } }`. Agent dashboard displays auto-links results badge.

**`automation` field** (populated at lines 286-292): Derived flags for agent dashboard filtering (`n8nStatus`, `autoResultsSent`, `failure`, `linksSentAt`, `linksJobId`). Code comment (Conversation.js lines 127-129): "Redundant by design for simpler UI queries."

**`agentSummary` field** (line 294): Single-line status built by `buildAutomationStatusLine()`. Examples: "Automation: success_with_results (sent_to_user=YES, count=3)" or "Automation: failed (N8N_TIMEOUT) (sent_to_user=NO)".

Worker also updates: `lastMessageAt`, `lastMessagePreview`, `lastMessageDirection`.

Handoff service (before worker) sets: `userId`, `status`, `workflowStatus`, `partDescription`, `vehicle`, `unreadCount`.

---

## ConversationMessage Model

File: `src/models/ConversationMessage.js`. Created by worker (lines 303-319). Permanent record of outbound auto-links message.

Fields: `conversationId`, `direction: 'outbound'`, `text`, `userId`, `source: 'worker'`, `providerMessageId`, `metadata: { origin, jobId, requestId, n8nStatus, resultsCount }`, `createdAt`.

---

## Side Effects

**WhatsApp message send:** Triggered at worker step 8 via `sendAutoLinksMessage()`. Happens before conversation creation (fail-fast if send fails). Provider from config (Meta or Twilio). Message types: results (formatted links), no results ("Agent will search"), n8n failure ("Agent will search"). Not idempotent; idempotency check in step 3 (before send) prevents most duplicates.

**Conversation creation:** Triggered at worker step 9 via `createHandoffConversation()`. Side effects: creates `Conversation`, updates `User.mode = 'agent'`, `User.state = 'idle'`, preserves vehicle/plate data. Conversation created unassigned with `workflowStatus: 'new'`. See Topic 7.

**Socket.IO events:** Triggered at worker step 13 via `emitConversationUpdated()`. Silently no-ops (worker doesn't have Socket.IO instance). Redis Pub/Sub infrastructure exists (Topic 9) but worker doesn't use it. Agent dashboard must poll REST API or rely on HTTP server events.

---

## Ordering and Guarantees

No enforced ordering. Actual sequence: send WhatsApp message → create conversation → update conversation with results → create message record → update conversation timestamps → update AutoLinksRequest → attempt Socket.IO emit. If step fails, subsequent steps not executed, worker throws error, BullMQ retries.

No transactions. Partial completion possible: message sent but conversation not created (customer has message, agent has no visibility), conversation created but AutoLinksRequest not updated (request stuck in `processing`), AutoLinksRequest updated but Socket.IO not emitted (dashboard not updated). Idempotency check in step 3 prevents duplicate processing if job retried.

---

## Result Visibility and Cleanup

Agent dashboard queries `Conversation` collection, filters by `automation.n8nStatus` or `automation.autoResultsSent`. Displays `agentSummary` in list, `preHandoff` full results in details. Real-time updates require polling or HTTP server Socket.IO events.

Admin panel queries `AutoLinksRequest` collection, filters by `status`, `enqueuedAt`, `userId`. URL: `/panel/requests/:requestId` (not accessible to customers).

BullMQ jobs removed immediately after completion/failure. MongoDB records (`AutoLinksRequest`, `Conversation`, `ConversationMessage`) retained indefinitely, no automatic cleanup.

---

## Code Locations

- `src/infrastructure/queue/workerProcessor.js` (lines 268-359) — Result persistence
- `src/models/AutoLinksRequest.js` — Status methods and fields
- `src/models/Conversation.js` — Schema (lines 111-150 for `preHandoff` and `automation`)
- `src/models/ConversationMessage.js` — Message schema
- `src/services/outbound.message.service.js` — WhatsApp send
- `src/services/human.handoff.service.js` — Conversation creation
- `src/services/socket.service.js` — Socket.IO emit (no-op in worker)

