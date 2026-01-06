# Async Jobs & Auto-links — Enqueueing and Job Payloads

---

## Enqueue Function

File: `src/infrastructure/queue/enqueueService.js`, function `enqueueAutoLinksSend(params)` (lines 80-298).

Called from handoff service during customer-to-agent transition. Creates persistent `AutoLinksRequest` record and enqueues BullMQ job with idempotency protection.

Required parameters: `userId`, `userPhone`, `plate`, `partDescription`, `vehicle` (with `manufacturer`, `year`).

Optional: `language` (`'he'` or `'en'`, defaults `'he'`), `webhookRequestId` (correlation ID).

---

## Enqueue Sequence

Five steps (code lines 112-297):

**1. Idempotency check:** Query for existing active `AutoLinksRequest` with same idempotency key (from `userId` + normalized `partDescription`). Active states are `'queued'` or `'processing'`. If found, reuse existing request/job IDs and return immediately. If not found, proceed.

**2. Generate IDs:** 
- Request ID: secure random `req-{timestamp}-{random}` via `generatePanelRequestId()`
- Job ID: deterministic `autolinks:{userIdSuffix}:{hash}` via `generateJobId()` for BullMQ deduplication

**3. Create `AutoLinksRequest`:** MongoDB record with fields: `requestId`, `idempotencyKey`, `jobId`, `userId`, `userPhone`, `plate`, `partDescription`, `vehicle`, `language`, `status: 'queued'`, `webhookRequestId`, timestamps. Throws `EnqueueError` with code `MONGO_UNAVAILABLE` if creation fails.

**4. Create job payload:** Build payload object with all fields from params, current timestamp, validate before return. Throws `VALIDATION_ERROR` if invalid.

**5. Enqueue BullMQ job:** Add job to queue with deterministic job ID, 3 attempts, exponential backoff, immediate removal on completion/failure. Returns success result or throws `ENQUEUE_ERROR`. Duplicate job ID handled specially (see below).

---

## Duplicate Job Handling

If BullMQ rejects job because job ID exists, code checks job state (lines 268-282, `handleDuplicateJobId()` function).

Active states (`waiting`, `active`, `delayed`, `waiting-children`): find corresponding `AutoLinksRequest`, return existing request info, no retry.

Stale states (`completed`, `failed`): remove stale job, delete orphaned `AutoLinksRequest`, retry enqueue once (max 1 retry to prevent loop).

Unknown state: return error without removing job. Always deletes newly created `AutoLinksRequest` before returning or retrying.

---

## Idempotency Strategy

Two-level idempotency:

**Level 1 (MongoDB):** `idempotencyKey` field in `AutoLinksRequest`. Reuse existing request if status is `'queued'` or `'processing'`. Terminal states (`'links_found'`, `'no_links'`, `'error'`) allow new request. Code comment (AutoLinksRequest.js lines 240-249): "Terminal results should not be 'cached' via idempotency mechanism."

**Level 2 (BullMQ):** Deterministic `jobId` (same as `idempotencyKey`). BullMQ rejects duplicate `jobId` if job exists. Jobs removed immediately on completion/failure, making `jobId` available for reuse. Prevents race condition where two enqueue calls create two jobs before MongoDB record visible.

---

## Job Payload Contract

Defined in `jobTypes.js` lines 16-33 as `AutoLinksJobPayload` (JSDoc typedef).

Required: `requestId`, `userId`, `userPhone`, `plate`, `partDescription`, `vehicle` (with `manufacturer`, `year`), `timestamp`.

Optional: `language`, `webhookRequestId`, `retryReason`.

Validated via `validateJobPayload()` function.

---

## Error Handling and Return Values

Error class: `EnqueueError` with codes `MONGO_UNAVAILABLE`, `VALIDATION_ERROR`, `ENQUEUE_ERROR`, `DUPLICATE_ACTIVE`, `DUPLICATE_STALE_REMOVAL_FAILED`. Includes metadata: `requestId`, `idempotencyKey`, `jobId`, `originalError`.

Returns on success: `{ requestId, jobId, enqueued: true/false, existing: true/false }`. Throws `EnqueueError` on failure.

Called from `studio.conversation.service.js` functions `handleAwaitingPartForSavedCar()` and `handleAwaitingPartForNewCar()` (lines 403-644).

Logging prefix: `[ENQUEUE][rid:{requestId}]`. Logs idempotency check, ID generation, creation, validation, enqueue success/failure, timing.

---

## Code Locations

- `src/infrastructure/queue/enqueueService.js` — Enqueue function (lines 80-298)
- `src/infrastructure/queue/jobTypes.js` — Payload contract, validation, ID generation
- `src/models/AutoLinksRequest.js` — Persistent request state
- `src/utils/requestId.js` — Request ID generation
- `src/services/studio.conversation.service.js` — Caller (lines 403-644)

