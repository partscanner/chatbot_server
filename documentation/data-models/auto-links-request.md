# Data Models — AutoLinksRequest

---

## Purpose

Async auto-links job tracking and idempotency. Created at enqueue time, updated by worker with results. Provides stable state for panel UI.

---

## Key Fields

| Field | Type | Purpose |
|-------|------|---------|
| `requestId` | String | Public identifier (random, URL-safe) |
| `idempotencyKey` | String | Deterministic key (userId + normalized part) |
| `jobId` | String | BullMQ job ID (same as idempotencyKey) |
| `userId` | ObjectId | Reference to User |
| `userPhone` | String | Denormalized phone |
| `plate` | String | Vehicle plate |
| `vehicle.manufacturer` | String | Vehicle make |
| `vehicle.year` | String | Year |
| `vehicle.model` | String | Model (optional) |
| `vehicle.color` | String | Color (optional) |
| `partDescription` | String | Part description |
| `language` | String | `'he'` or `'en'` |
| `status` | String | Job status (enum) |
| `results[]` | Array | Search results (0-3 items) |
| `results[].url` | String | Product URL |
| `results[].title` | String | Product title |
| `results[].price` | String | Product price |
| `results[].source` | String | Source platform |
| `errorCode` | String | Error code (if failed) |
| `errorMessage` | String | Error message (if failed) |
| `enqueuedAt` | Date | Queue timestamp |
| `processingStartedAt` | Date | Worker start timestamp |
| `completedAt` | Date | Completion timestamp |
| `n8nDurationMs` | Number | n8n execution duration |
| `sendDurationMs` | Number | Message send duration |
| `attempts` | Number | Processing attempt count |
| `conversationId` | ObjectId | Reference to Conversation |
| `providerMessageId` | String | WhatsApp message ID |
| `webhookRequestId` | String | Correlation ID |

---

## Relationships

**References:**
- User (`autoLinksRequest.userId`)
- Conversation (`autoLinksRequest.conversationId`)

**Referenced by:** None

---

## Lifecycle

**Creation:** Async job enqueued  
**Deletion:** No automatic deletion logic observed in codebase  
**Status flow:** `'queued'` → `'processing'` → `'links_found'` | `'no_links'` | `'error'`

**Status enum:** `'queued'`, `'processing'`, `'links_found'`, `'no_links'`, `'error'`

**Terminal states:** `'links_found'`, `'no_links'`, `'error'`  
**Active states:** `'queued'`, `'processing'`

---

## Idempotency

Three IDs serve different purposes:

**`requestId`:** Random, unguessable, used in panel URL `/panel/requests/:requestId`

**`idempotencyKey`:** Deterministic (`userId + normalized partDescription`), prevents duplicate jobs

**`jobId`:** BullMQ job ID, same as `idempotencyKey` for correlation

Idempotency rule: Reuse only if status is active (`'queued'` or `'processing'`). Terminal states never reused (ensures fresh search on retry).

---

## Methods

- `setProcessing()` — Update to processing status
- `setLinksFound(results, metadata)` — Update with results
- `setNoLinks(metadata)` — Update with no results
- `setError(errorCode, errorMessage, metadata)` — Update with error
- `isTerminal()` — Check if in terminal state
- `isActive()` — Check if still processing

**Static methods:**
- `findByRequestId(requestId)` — Find by public ID
- `findByUserId(userId, limit)` — Find user's requests
- `findActiveByIdempotencyKey(key)` — Find reusable active request
- `findByIdempotencyKey(key)` — Find any request by key

---

## Indexes

- `requestId` (unique)
- `idempotencyKey`
- `jobId`
- `userId` + `createdAt` (descending)
- `status` + `enqueuedAt`
- `userPhone` + `createdAt` (descending)
- `idempotencyKey` + `createdAt` (descending)

---

## Used By

- **Topic 10** (Async Jobs) — Job lifecycle and worker processing
- **Topic 11** (n8n Integration) — Results persistence

---

## Notes

Request persisted before job enqueued (panel shows `'queued'` status immediately).

Worker updates request during processing (`'processing'` → terminal state).

`conversationId` populated after Conversation created. Links AutoLinksRequest to resulting conversation.

