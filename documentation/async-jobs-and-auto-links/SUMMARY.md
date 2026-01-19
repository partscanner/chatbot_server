# Async Jobs & Auto-links — Summary

---

## What This Topic Documents

Async job processing system using BullMQ and Redis for tasks that cannot complete within webhook timeout windows. Current use case is auto-links search (n8n parts lookup) during customer handoff to agents.

Covers: job enqueueing, queue topology, worker processing, result persistence, idempotency strategy.

---

## Files

- `overview.md` — System responsibilities, when async is used, delivery guarantees
- `queue-topology.md` — Queue and worker configuration, Redis connection, retry settings
- `enqueueing-and-job-payloads.md` — How jobs are enqueued, idempotency strategy, payload contracts
- `worker-processing.md` — 13-step processing sequence, error handling
- `result-persistence-and-side-effects.md` — Where results are stored, side effects
- `notes.md` — 27 open questions

---

## Async Jobs Purpose

WhatsApp and Twilio Studio webhooks expect responses within seconds. External n8n parts search can take 10-30 seconds or longer. HTTP server enqueues job and responds immediately to webhook. Worker processes job asynchronously, sends results to customer when ready.

Triggered by customer handoff to agent after bot collects part details. Feature flag: `AUTO_LINKS_ASYNC_ENABLED`.

---

## Worker Responsibilities

Worker polls BullMQ queue for jobs. Processing sequence (13 steps):

1-3. Validate payload, load `AutoLinksRequest`, check idempotency
4-5. Transition to processing state, load user
6-7. Execute n8n search, format message
8-9. Send WhatsApp message, create handoff conversation
10-12. Update conversation with results, create message record, update `AutoLinksRequest` status
13. Emit Socket.IO events (currently no-op)

n8n failure is not fatal; worker continues to send "agent will search" message. 3 automatic retries with exponential backoff (10s, 30s, 90s).

---

## Result Persistence

Three models updated:

**`AutoLinksRequest`**: Single source of truth for job state. Status: `queued` → `processing` → (`links_found` | `no_links` | `error`). Fields: request metadata, status/timing, results array, error details, durations, related IDs.

**`Conversation`**: Created after successful WhatsApp send. Fields: `preHandoff.n8n` (complete search results), `automation` (derived flags for dashboard filtering), `agentSummary` (single-line status), timestamps.

**`ConversationMessage`**: Outbound message record with `source: 'worker'`, metadata (job/request IDs, n8n status, result count).

---

## Side Effects

**WhatsApp send**: Performed before conversation creation (fail-fast if send fails). Not idempotent; duplicate sends possible on retry. Provider from config (Meta or Twilio).

**Conversation creation**: Updates `User.mode = 'agent'`, creates `Conversation` with `status = 'open'`, `workflowStatus = 'new'`.

**Socket.IO events**: Worker calls `emitConversationUpdated()` but silently no-ops (worker doesn't have Socket.IO instance). Redis Pub/Sub infrastructure exists but unused by worker.

---

## Idempotency

Two-level strategy:

**Application-level (MongoDB)**: Query for existing active request by `idempotencyKey`. Active states (`queued`, `processing`) reused. Terminal states (`links_found`, `no_links`, `error`) not reused.

**Queue-level (BullMQ)**: Deterministic job IDs (`autolinks:{userIdSuffix}:{hash}`). BullMQ rejects duplicate job IDs. Jobs removed immediately after completion to free ID.

**Worker-level**: Checks `request.isTerminal()` before processing. Returns idempotent skip if already completed.

---

## Failure Handling

BullMQ retries failed jobs (max 3 attempts). n8n failure sets `status = 'error'` but conversation still created. Send failure triggers retry. After 3 failures, job removed, request status = `'error'`. Worker attempts to create conversation even on error (for agent visibility). No dead-letter queue.

---

## Configuration

Feature flag: `AUTO_LINKS_ASYNC_ENABLED_DEV` / `AUTO_LINKS_ASYNC_ENABLED_PROD`. Redis: same instance as HTTP server. Worker concurrency: 1. Max attempts: 3. Backoff: exponential (base 10s). Remove jobs immediately on complete/fail. Worker command: `npm run worker`.

---

## Out of Scope

n8n integration details (Topic 11), Socket.IO architecture (Topic 9), webhook handling (Topic 5), human handoff logic (Topic 7), environment configuration (Topic 4), data model schemas (Topic 12).

