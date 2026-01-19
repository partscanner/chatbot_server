# Operations & Troubleshooting — Overview

---

## Purpose

This topic documents operational aspects of the backend: how it runs in production, how failures manifest, and how to diagnose issues.

---

## Operational Components

**HTTP Server:**
- Handles webhooks, agent API, Socket.IO connections
- Entry: `src/server.js`
- Command: `npm start`

**Worker Process:**
- Processes async auto-links jobs
- Entry: `src/infrastructure/queue/worker.js`
- Command: `npm run worker`

**Dependencies:**
- MongoDB (required for both)
- Redis (required for worker, event subscriber)

---

## Logging

**Console-based logging:**
- No external logging library
- Emoji prefixes for visual scanning
- Structured JSON for messaging events
- Debug-level control via `LOG_LEVEL`

**Log locations:**
- HTTP server: stdout
- Worker: stdout
- Both write to same stream if run together

---

## Health Monitoring

**Health endpoints:**
- `GET /health` — Basic liveness (always 200)
- `GET /healthz` — Comprehensive readiness (MongoDB + Redis)
- `GET /health/env` — Environment summary (dev only)

**Worker health:**
- No HTTP endpoint
- Health check logged at startup
- Monitor via log output

---

## Common Failure Modes

**Observable failures:**
- Redis unavailable → Worker fails to start, events not published
- Worker not running → Auto-links jobs not processed
- Environment mismatch → Wrong database, wrong provider
- Socket.IO not emitting → Dashboard not updating
- Webhooks not triggered → Messages not received

Each failure has specific log patterns and symptoms.

---

## Deployment Behavior

**Production differences:**
- `SAFE_SEND` disabled (messages sent to all numbers)
- CORS restricted to configured origins
- `/health/env` endpoint blocked (403)
- Different database and Redis instances

**Environment guards:**
- Fail-fast on missing `APP_ENV`
- Fail-fast on missing JWT secret
- Fail-fast on MongoDB connection failure
- Warnings for missing optional secrets

---

## Pre-Production Verification

**Before deploying:**
- Verify required environment variables present
- Check MongoDB and Redis reachable
- Confirm worker process starts if async enabled
- Verify correct messaging provider selected
- Check `SAFE_SEND` configuration matches environment

---

## Documentation Organization

**Logging:**
- `logging.md` — Log structure, conventions, emoji prefixes

**Health:**
- `health-and-liveness.md` — Health endpoints, checks performed

**Failures:**
- `common-failures.md` — Failure modes, symptoms, log patterns

**Deployment:**
- `deployment-and-runtime.md` — Startup behavior, environment differences

**Checklist:**
- `pre-production-checklist.md` — Verification steps before deploy

**Observations:**
- `notes.md` — Operational gaps and limitations

---

## Related Topics

- Topic 3 (Runtime & Entry Points) — Startup sequence, graceful shutdown
- Topic 4 (Environment Configuration) — Environment variables, guards, `SAFE_SEND`
- Topic 10 (Async Jobs & Auto-links) — Worker processing, BullMQ
- Topic 13 (Security) — Authentication, rate limiting
- Topic 14 (Testing & QA) — Manual smoke tests, failure detection

