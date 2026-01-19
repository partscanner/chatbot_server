# Operations & Troubleshooting — Summary

---

## Topic Overview

Documentation of operational aspects: logging, health monitoring, common failures, and deployment behavior.

---

## Files

**Overview:**
- `overview.md` — Operational components, logging, health monitoring

**Logging:**
- `logging.md` — Console-based logging, emoji conventions, log patterns, structured logs

**Health:**
- `health-and-liveness.md` — Health endpoints (`/health`, `/healthz`, `/health/env`), monitoring

**Failures:**
- `common-failures.md` — 8 common failure modes with symptoms and causes

**Deployment:**
- `deployment-and-runtime.md` — Startup sequences, environment differences, scaling

**Checklist:**
- `pre-production-checklist.md` — Configuration requirements before production

**Observations:**
- `notes.md` — Operational gaps and limitations

---

## Operational Components

**HTTP Server:**
- Entry: `src/server.js`, Command: `npm start`

**Worker:**
- Entry: `src/infrastructure/queue/worker.js`, Command: `npm run worker`

**Dependencies:**
- MongoDB (required), Redis (required for worker)

---

## Logging

**Console-based:**
- Emoji prefixes (🚀, ✅, ❌, ⚠️, 📝, 🔌, etc.)
- Component prefixes (`[WORKER]`, `[SOCKET]`, `[EVENTS]`)
- Structured JSON for messaging events

---

## Health Monitoring

**Endpoints:**
- `GET /health` — Basic liveness (always 200)
- `GET /healthz` — Readiness check (MongoDB + Redis)
- `GET /health/env` — Environment summary (dev only)

**Worker:** No HTTP endpoint, monitor via logs

---

## Common Failures

**8 documented:**
1. Redis not available
2. Worker not running
3. MongoDB not available
4. Environment variables missing
5. Environment mismatch
6. Socket.IO not emitting
7. Webhooks not triggered
8. SAFE_SEND blocking messages

---

## Environment Differences

**Development:**
- SAFE_SEND enabled, CORS allows localhost, `/health/env` accessible, database suffix `_dev`

**Production:**
- SAFE_SEND disabled, CORS restricted, `/health/env` blocked (403), database suffix `_prod`

---

## Related Topics

- Topic 3 (Runtime & Entry Points) — Startup sequence, shutdown
- Topic 4 (Environment Configuration) — Environment variables, guards
- Topic 10 (Async Jobs & Auto-links) — Worker processing
- Topic 13 (Security) — Authentication, rate limiting
- Topic 14 (Testing & QA) — Smoke tests, failure detection
