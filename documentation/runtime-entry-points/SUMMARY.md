# Topic 3 Summary — Runtime & Entry Points

**Date Completed:** January 2, 2026  
**Status:** ✅ Complete

---

## What This Topic Covers

How the backend starts and initializes. Two separate processes (HTTP server and worker), their startup sequences, dependency chains, and failure modes.

---

## Files in This Topic

### 1. `overview.md`
High-level mental model of the two runtimes, what each initializes, startup order importance, fail-fast behavior, graceful shutdown.

**Start here** if you're new to the runtime architecture.

### 2. `http-server-startup.md`
Complete HTTP server boot sequence (9 steps). Environment config → MongoDB → Express → HTTP server → Socket.IO → Event subscriber → Background jobs → Listen.

**Use this** when debugging HTTP server startup or adding new initialization steps.

### 3. `worker-startup.md`
Complete worker boot sequence (8 steps). Environment config → Pre-flight checks → MongoDB → Redis → BullMQ Worker → Ready.

**Use this** when debugging worker startup or understanding worker initialization.

### 4. `startup-order-and-failures.md`
Dependency chains for both runtimes, why order matters, failure modes (critical vs non-critical), graceful shutdown sequences, error propagation.

**Use this** when changing initialization order or handling startup failures.

### 5. `notes.md`
Open questions about startup behavior, all factual observations (23 items).

**Use this** to see what's unclear or uncertain in the startup code.

---

## Reading Order

**For new developers:**
1. Read `overview.md` for the big picture
2. Read either `http-server-startup.md` or `worker-startup.md` depending on which process you're working with
3. Skim `startup-order-and-failures.md` for dependency details

**When debugging startup:**
1. Check `overview.md` → "Common Startup Failure Modes"
2. Read the specific startup file (HTTP or worker)
3. Check `notes.md` for known issues

**When adding initialization steps:**
1. Read `startup-order-and-failures.md` to understand dependency chains
2. Read the specific startup file to see current sequence
3. Add your step in the correct order

---

## What Was Documented

**Entry points verified:**
- HTTP server: `src/server.js` (npm start)
- Worker: `src/infrastructure/queue/worker.js` (npm run worker)

**Initialization sequences:**
- 9-step HTTP server sequence
- 8-step worker sequence
- Pre-flight checks for worker
- Graceful shutdown for both

**Failure modes:**
- Critical failures that exit with code 1
- Non-critical failures that log and continue
- Dependency chain violations

**Code verified:**
- All line numbers verified in source files
- All commands verified in package.json
- All code comments referenced where present

---

## What Was NOT Documented

Deferred to other topics:
- Environment variable details → Topic 4
- Route/middleware behavior → Topics 2, 5
- Socket.IO event handling → Topic 9
- Background job logic → Topic 10
- MongoDB schemas → Topic 12

This topic covers **only startup mechanics**, not application behavior.

---

## Verification

All information strictly code-based:
- `src/server.js` (85 lines)
- `src/app.js` (298 lines)
- `src/infrastructure/queue/worker.js` (226 lines)
- `src/db/mongo.js` (57 lines)
- `package.json` scripts

No speculation. No "why" unless explicitly in code comments. Only "current behavior" and "code path" statements.
