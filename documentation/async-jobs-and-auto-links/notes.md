# Async Jobs & Auto-links — Notes

**Last Updated:** January 5, 2026

---

## Socket.IO Event Propagation

**Observation:** Worker imports `emitConversationUpdated()` from `socket.service.js` and calls it (workerProcessor.js line 371)

**Current behavior:** Function checks `if (io)`, which is `null` in worker, so emission silently no-ops

**Question:** Why call Socket.IO emit function in worker if it never works?

**Alternative exists:** Redis Pub/Sub infrastructure documented in Topic 9 (`publisher.js`, `subscriber.js`) but worker doesn't use it

**Implication:** Agent dashboard updates rely on HTTP server events only, not worker events

---

## Idempotency vs Caching

**Two separate concepts conflated:**

**Idempotency (current):** Prevents duplicate job processing while job is in-flight

**Caching (not implemented):** Reuses previous results for identical requests

**Code comment (AutoLinksRequest.js lines 247-249):**
> "Terminal results should not be 'cached' via idempotency mechanism"

**Behavior:** User submits identical request after job completes → new job created, new search executed

**Question:** Should completed results be cached for some time period?

---

## Job Removal Timing

**Immediate removal:** Completed and failed jobs removed instantly from Redis

**Rationale:** Prevent deterministic job IDs from blocking future requests

**Trade-off:** Cannot inspect failed jobs in BullMQ UI

**Question:** Should failed jobs be retained longer for debugging?

**Mitigation:** All failure data stored in `AutoLinksRequest` model

---

## Message Send Idempotency

**Not idempotent:** Multiple calls to `sendAutoLinksMessage()` send multiple WhatsApp messages

**Protection:** Idempotency check in step 3 (before send) prevents most duplicates

**Edge case:** Worker crashes after send but before updating `AutoLinksRequest` → retry sends duplicate

**Question:** Should message sending use idempotency keys?

**Provider support:** WhatsApp Cloud API supports idempotency keys, not currently used

---

## Conversation Creation Timing

**After send:** Conversation created only after WhatsApp send succeeds

**Rationale:** Fail-fast if send fails, don't create conversation without message

**Implication:** If send succeeds but conversation creation fails, customer has message but agent has no visibility

**Question:** Should conversation be created first (with pending status)?

---

## Partial Failure Recovery

**Scenario:** Message sent, conversation created, but `AutoLinksRequest` update fails

**Behavior:** Job retries, idempotency check in step 3 detects terminal state, returns success

**Question:** Does idempotency check examine conversation existence?

**Code inspection:** Idempotency checks `AutoLinksRequest.status` only, not `Conversation` existence

**Implication:** If `AutoLinksRequest` stuck in `processing` but conversation exists, retry will process again

---

## n8n Failure Treatment

**Soft failure:** n8n error doesn't fail job, continues to send "agent will search" message

**Code comment (workerProcessor.js line 144):** "Phase 3 Final: n8n failure is NOT fatal"

**Result:** `AutoLinksRequest.status = 'error'` but conversation created and message sent

**Question:** Should `status` distinguish "n8n failed but message sent" from "total failure"?

**Current states:** `error` used for both scenarios, metadata distinguishes via `conversationId` presence

---

## Worker Concurrency

**Current:** Concurrency = 1 (one job at a time)

**Code comment (worker.js line 72):** "Process one job at a time for safety"

**Safety concerns:** MongoDB write races, n8n rate limits

**Question:** Could concurrency be increased with proper locking?

**Multiple workers:** Supported by BullMQ, but not configured/documented

---

## Retry Backoff Strategy

**Current:** Exponential backoff (10s, 30s, 90s)

**Total retry window:** ~130 seconds (~2 minutes)

**Question:** Is 2 minutes reasonable for customer waiting time?

**Customer experience:** Customer receives handoff acknowledgment immediately, waits up to 2 minutes for auto-links

**Agent visibility:** Conversation created on first attempt (even if retries happen), agent can assist while job retries

---

## Dead Letter Queue

**Not implemented:** Failed jobs removed after max retries

**Alternative:** Query `AutoLinksRequest.find({ status: 'error' })` for failed jobs

**Question:** Should failed jobs be re-enqueuable via admin panel?

**Manual retry:** Would need to create new `AutoLinksRequest` and job (deterministic job ID reusable after removal)

---

## Job Payload Immutability

**Observation:** Job payload includes all data needed for processing

**No database lookups during enqueue:** Vehicle details copied into payload

**Question:** What if user data changes between enqueue and processing?

**Example:** User updates vehicle after job enqueued → job processes with old data

**Current behavior:** Job uses snapshot of data at enqueue time

---

## Feature Flag Granularity

**Current:** Single flag `AUTO_LINKS_ASYNC_ENABLED` for entire async system

**Question:** Should there be separate flags for different job types?

**Future expansion:** If multiple job types added, might need per-type flags

---

## Worker Health Monitoring

**No health endpoint:** Worker is standalone process with no HTTP interface

**External monitoring needed:** Process manager must monitor worker status

**Question:** Should worker expose health endpoint or metrics?

**Alternative:** Worker could periodically write heartbeat to MongoDB

---

## Redis Connection Failure

**Worker startup:** Fails immediately if Redis unavailable (fail-fast)

**During processing:** BullMQ has built-in retry for Redis connection

**Question:** What happens if Redis goes down during job processing?

**BullMQ behavior:** Job remains in "active" state, retries connection, eventually marks job as stalled

---

## Stale Job Detection

**BullMQ feature:** Detects jobs active longer than lock duration (30 seconds default)

**Current configuration:** Not explicitly configured (uses BullMQ default)

**Question:** Should stalled job detection be tuned?

**Risk:** n8n search can take longer than 30 seconds → job marked as stalled prematurely

---

## Duplicate AutoLinksRequest Records

**Prevented by:** Idempotency check before creation

**Edge case:** Two enqueue calls racing, both pass idempotency check before either creates record

**Mitigation:** Unique index on `requestId` (second insert fails)

**Question:** Should there be unique index on `idempotencyKey + status` for active state?

**Current indexes:** `requestId` (unique), `idempotencyKey` (non-unique)

---

## Job ID Collision Risk

**Deterministic job IDs:** `autolinks:{userIdSuffix}:{hash}`

**Hash function:** Simple integer hash of normalized part description

**Collision risk:** Two different part descriptions could hash to same value

**Probability:** Low (32-bit integer space), but possible

**Question:** Should job ID use cryptographic hash (SHA-256)?

**Implication:** Collision would reuse existing request (unintended idempotency)

---

## Graceful Shutdown Timeout

**Worker:** Waits indefinitely for active job to complete

**HTTP server:** 10-second timeout

**Question:** Should worker have max shutdown timeout?

**Risk:** Worker hung on n8n call could block deployment

**Alternative:** Configurable timeout with force kill

---

## Panel URL Exposure

**Panel URL pattern:** `/panel/requests/:requestId`

**Security:** `requestId` is secure random (unguessable)

**Question:** Should panel URLs expire?

**Current behavior:** URLs valid indefinitely, anyone with URL can view request

**No authentication:** Panel not protected by agent auth

---

## Results Array Size Limit

**n8n results:** No enforced limit on result count

**Question:** Should results be truncated or paginated?

**Risk:** Very large result arrays could exceed MongoDB document size limit (16MB)

**Mitigation:** n8n likely returns reasonable count (<100)

---

## Message Text Length

**WhatsApp limit:** 4096 characters per message

**Question:** What if formatted results exceed limit?

**Current behavior:** No truncation, would fail at provider API

**Mitigation:** `formatN8nResults()` should enforce limit

---

## Timezone Handling

**Timestamps:** All stored as UTC (MongoDB Date type)

**Question:** Should agent dashboard display times in agent's timezone?

**Not async system concern:** UI layer responsibility

---

## Auto-links vs Manual Search

**Observation:** Auto-links sent before agent sees conversation

**Question:** Should agent have option to suppress auto-links?

**Use case:** Agent may want to search differently than n8n

**Current behavior:** Auto-links always sent (unless feature flag disabled globally)

---

## Correlation IDs

**Webhook request ID:** Passed from handoff to enqueue to worker

**Purpose:** Trace request across HTTP → Queue → Worker

**Question:** Are correlation IDs logged consistently?

**Logging:** Present in most logs, but not universal

---

## Worker Multiple Instances

**Supported:** BullMQ distributes jobs across workers

**Question:** How to coordinate worker deployment?

**Risk:** Worker update during active job → job fails, retries on new worker version

**No versioning:** Jobs don't track processor version

---

## BullMQ UI

**Not deployed:** No BullMQ monitoring UI mentioned

**Question:** Should BullMQ UI be deployed for production visibility?

**Alternative:** Admin panel queries `AutoLinksRequest` model

---

## Job Priority

**Not used:** All jobs same priority

**Question:** Should some jobs be prioritized?

**Use case:** VIP customers or urgent requests

**BullMQ support:** Priority supported but not configured

