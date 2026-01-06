# Async Jobs & Auto-links — Worker Processing

---

## Processing Entry Point

File: `src/infrastructure/queue/workerProcessor.js`, function `processAutoLinksJob(job)` (lines 61-477). Invoked by BullMQ Worker when job becomes active.

---

## Processing Steps

13-step sequence wrapped in try-catch (lines 143-476):

**Steps 1-3: Validation and idempotency**
- Validate payload (`validateJobPayload()`, lines 76-84). Throws if invalid.
- Load `AutoLinksRequest` by `requestId` (lines 87-96). Throws if not found.
- Check if terminal state via `request.isTerminal()` (lines 99-113). If terminal, return idempotent skip result.

**Steps 4-5: State transition and user load**
- Transition to `processing` status, increment attempts, record start time (lines 118-121).
- Load `User` by `userId` (lines 124-134). Throws `USER_NOT_FOUND` if missing.

**Steps 6-7: n8n search and message formatting**
- Execute n8n search via `executePreHandoff()` (lines 143-176). If n8n fails, catch error, convert to controlled failure result, log as non-fatal. Code comment line 144: "Phase 3 Final: n8n failure is NOT fatal". Processing continues (customer still handed off to agent).
- Format message (lines 179-204): Use `getMessage('humanWillSearch')` if n8n failed or zero results, use formatted results via `formatN8nResults()` if results found, or use `preHandoffResult.customerMessageText` for NO_RESULTS fallback.
- Safety validation (lines 209-219): Check for `localhost`, private IPs, or `/requests/req-` patterns. Throws `SAFETY VIOLATION` if found. Code comment line 208: "CRITICAL SAFETY VALIDATION: Never send panel/tracking URLs to customers".

**Steps 8-9: Send message and create conversation**
- Send WhatsApp message via `sendAutoLinksMessage()` with `conversationId: null` (lines 222-246). Conversation not created yet. Throws `SEND_FAILED` if fails.
- Create handoff conversation via `createHandoffConversation()` (lines 252-265). Automation status line built by `buildAutomationStatusLine()`.

**Steps 10-12: Persist results**
- Update `conversation.preHandoff` with n8n results, `conversation.automation` with derived flags, `conversation.agentSummary` with status line (lines 268-298).
- Create `ConversationMessage` with `source: 'worker'`, update conversation timestamps (lines 301-325).
- Update `AutoLinksRequest` final status: `setLinksFound()`, `setNoLinks()`, or `setError()` (lines 328-359). Note: if n8n failed, status is `'error'` but message was sent and conversation created.

**Step 13: Socket.IO events**
- Attempt `emitConversationUpdated()` (lines 362-377). Silently no-ops (worker doesn't have Socket.IO instance). Redis Pub/Sub infrastructure exists but worker doesn't use it.

**Success return** (lines 395-406): Returns object with `success: true`, `result` containing `requestId`, `conversationId`, `n8nStatus`, `resultsCount`, `messageSent`, `messageId`, `totalDurationMs`.

---

## Error Handling and Retry

Entire processing wrapped in try-catch (lines 143-476). On error (lines 408-476): attempt to create error conversation (allows agent visibility), update `AutoLinksRequest` with error (if not terminal), re-throw error (triggers BullMQ retry).

BullMQ handles retries: 3 max attempts, exponential backoff (10s, 30s, 90s). After 3 failures, job removed from queue, final error state in `AutoLinksRequest`.

---

## Logging and Worker Lifecycle

Logging prefix: `[WORKER]`. Banner at start with job details (box-drawing), numbered steps, success/warning/error indicators (✅ ⚠️ ❌), comprehensive summary with timings at end.

Worker events (defined in `worker.js` lines 77-102): `ready` (connected to Redis), `active` (job starts), `completed` (distinguishes idempotent skips), `failed` (logs error and attempt count), `error` (worker-level errors).

Worker startup documented in Topic 3. Pre-flight checks: `AUTO_LINKS_ASYNC_ENABLED`, `REDIS_URL`, `MONGODB_URI` must be set.

---

## Code Locations

- `src/infrastructure/queue/workerProcessor.js` (lines 61-477) — Main processing logic
- `src/infrastructure/queue/worker.js` — Worker lifecycle and event handlers
- `src/services/preHandoff.service.js` — n8n search execution
- `src/services/outbound.message.service.js` — WhatsApp message sending
- `src/services/human.handoff.service.js` — Conversation creation
- `src/utils/formatN8nResults.js` — Results formatting

