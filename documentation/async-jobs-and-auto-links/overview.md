# Async Jobs & Auto-links — Overview

---

## What This System Handles

Async job processing for tasks that cannot complete within webhook timeout windows.

Current use case is auto-links search (n8n parts lookup) triggered during customer handoff to human agents.

Uses BullMQ (Redis-backed queue) with standalone worker process separate from HTTP server.

---

## Why Async Processing Exists

WhatsApp and Twilio Studio webhooks expect responses within seconds. External n8n parts search can take 10-30 seconds or longer.

HTTP server enqueues job, responds immediately to webhook. Worker processes job asynchronously, sends results to customer when ready.

---

## System Responsibilities

HTTP server enqueues jobs:
- Creates `AutoLinksRequest` record in MongoDB
- Enqueues BullMQ job with request details
- Returns immediately (webhook receives 200 OK)
- Enforces idempotency to prevent duplicate jobs

Worker processes jobs:
- Executes n8n parts search
- Sends WhatsApp message to customer with results
- Creates handoff `Conversation` for agent dashboard
- Updates `AutoLinksRequest` with final status
- Retries failures automatically (3 attempts)

---

## Out of Scope

Not responsible for:
- Webhook parsing (covered in Topic 5)
- Bot state machine (Topic 6)
- Handoff logic (Topic 7)
- n8n integration details (Topic 11)
- Scheduled jobs (run in HTTP server, not worker)
- Agent dashboard API (Topic 8)

---

## Request Lifecycle

```
1. Customer requests part via WhatsApp
2. Bot collects details (plate, vehicle, part description)
3. Bot triggers handoff
4. Handoff service enqueues auto-links job
   ↓
5. Webhook responds 200 OK immediately
   ↓
6. Worker picks up job from queue
7. Worker executes n8n search
8. Worker sends WhatsApp message to customer
9. Worker creates Conversation for agents
10. Worker updates AutoLinksRequest status
```

Steps 1-5 complete in under 2 seconds (within webhook timeout). Steps 6-10 take 10-60 seconds.

---

## When Async Is Used

Triggered by customer handoff to human agent after bot collects part details.

Not triggered for:
- Initial WhatsApp messages (handled synchronously)
- Agent replies (handled synchronously via HTTP API)
- System messages or notifications

Feature flag: `AUTO_LINKS_ASYNC_ENABLED_DEV` / `AUTO_LINKS_ASYNC_ENABLED_PROD`. If disabled, system falls back to synchronous processing (not recommended for production due to timeout risk).

---

## Redis Usage

BullMQ stores jobs, state tracking (waiting, active, completed, failed), and retry metadata in Redis.

Not used for real-time Socket.IO events (Pub/Sub infrastructure exists but worker doesn't use it), caching, or session storage.

Same Redis instance as HTTP server (see Topic 4).

---

## Delivery Guarantees

Job processed once if successful, retried on failure. Idempotency enforced: multiple enqueue attempts for same request reuse existing `AutoLinksRequest` if job still active.

If all retries fail, customer doesn't receive auto-links message. Worker attempts Socket.IO events but silently fails if HTTP server not running.

---

## Failure Handling

3 automatic retries with exponential backoff (10s, 30s, 90s).

Terminal states:
- `links_found` — n8n returned results, message sent
- `no_links` — n8n returned zero results, message sent
- `error` — Processing failed after all retries

All requests (success or failure) create `Conversation` for agent dashboard. No dead-letter queue; failed jobs removed immediately after final retry (state preserved in `AutoLinksRequest`).

---

## Related Topics

Dependencies: Topic 4 (Environment Configuration), Topic 5 (Webhooks & Inbound Flow), Topic 7 (Human Handoff), Topic 11 (External Integrations).

Related: Topic 9 (Socket.IO Realtime), Topic 12 (Data Models).

---

## Constraints

Only auto-links jobs currently supported. Worker concurrency is 1 (processes one job at a time for safety).

Completed and failed jobs removed immediately from Redis (state in MongoDB only).

Worker must be started manually (`npm run worker`), does not auto-start with HTTP server.

