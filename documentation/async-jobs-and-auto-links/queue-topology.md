# Async Jobs & Auto-links — Queue Topology

---

## Queue and Job Types

Single queue: `'auto-links'` (constant `QUEUE_NAME` in `src/infrastructure/queue/jobTypes.js` line 45).

Single job type: `'auto-links-send'` (constant `JOB_TYPES.AUTO_LINKS_SEND` line 39).

BullMQ prefixes Redis keys with `bull:auto-links:`.

---

## Queue Instance

File: `src/infrastructure/queue/autoLinksQueue.js`. Lazy singleton via `getAutoLinksQueue()`. Only available when `AUTO_LINKS_ASYNC_ENABLED` is `true`.

Configuration (lines 33-64):
- Queue name: `'auto-links'`
- Redis connection from `REDIS_URL` (host, port, maxRetriesPerRequest, connectTimeout)
- Default job options: `removeOnComplete: false`, `removeOnFail: false` (overridden per-job)

Monitored events: `error` (queue errors), `waiting` (job entered waiting state).

---

## Worker Entry Point

File: `src/infrastructure/queue/worker.js`. Standalone process started via `npm run worker`.

Worker created via `createWorker()` (lines 53-105) with configuration:
- Queue name: `'auto-links'`
- Processor: `processAutoLinksJob` (from `workerProcessor.js`)
- Redis connection: parsed from `REDIS_URL`
- Concurrency: 1 (code comment line 72: "Process one job at a time for safety")

Monitored events: `ready`, `active`, `completed` (distinguishes idempotent skips), `failed` (logs error and attempt count), `error`.

---

## Job Processor

File: `src/infrastructure/queue/workerProcessor.js`, function `processAutoLinksJob(job)` (lines 61-477).

Steps: validate payload, load `AutoLinksRequest`, check idempotency, execute n8n search, send WhatsApp message, create `Conversation`, update `AutoLinksRequest`, emit Socket.IO events (currently no-op).

Returns: success object, idempotent skip result, or throws error (BullMQ retries).

---

## Job Configuration

File: `src/infrastructure/queue/jobTypes.js`, `JOB_OPTIONS` (lines 62-75).

Retry: 3 attempts, exponential backoff (10s, 30s, 90s calculated as `delay * attemptNumber^2`).

Retention: `removeOnComplete: true`, `removeOnFail: true` (both removed immediately).

Rationale from code comment (lines 50-60): Deterministic job IDs (from userId + partDescription) must not block future requests. If jobs not removed, same user requesting same part later would be blocked. All failure data stored in `AutoLinksRequest` model.

---

## Redis Connection

Source: `config.redis.url` from `runtimeEnv.js` (`REDIS_URL_DEV` or `REDIS_URL_PROD`). Same Redis instance as HTTP server. Queue and Worker create separate BullMQ clients.

Connection options: `maxRetriesPerRequest`, `connectTimeout` (see Topic 4).

---

## Worker Startup Dependencies

Pre-flight checks (worker.js lines 145-183): `AUTO_LINKS_ASYNC_ENABLED` must be `true`, `config.redis.url` and `config.mongodb.uri` must be set. Exits if any validation fails.

Initialization order: environment config → pre-flight checks → MongoDB connection → Redis connection → worker registration → shutdown handlers → ready.

See Topic 3 for detailed worker startup.

---

## Graceful Shutdown

Signals: `SIGTERM`, `SIGINT`. Handler `shutdown(worker)` (lines 110-139) stops accepting new jobs, waits for active job to complete (no timeout, unlike HTTP server's 10 seconds), closes MongoDB and Redis connections, exits.

---

## Scaling and Monitoring

Multiple workers supported by BullMQ (jobs distributed automatically, no coordination needed). `AutoLinksRequest` idempotency prevents duplicate processing across workers. Not currently configured; manual start required for each instance.

No health endpoint. Monitor worker logs (`✅ Worker ready`, job activity) and process status via process manager.

---

## Code Locations

- `src/infrastructure/queue/autoLinksQueue.js` — Queue singleton
- `src/infrastructure/queue/worker.js` — Worker entry point
- `src/infrastructure/queue/workerProcessor.js` — Job processing logic
- `src/infrastructure/queue/jobTypes.js` — Job definitions, retry config
- `src/infrastructure/queue/enqueueService.js` — Enqueueing with idempotency
- `src/models/AutoLinksRequest.js` — Persistent request state

