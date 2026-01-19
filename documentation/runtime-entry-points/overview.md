# Runtime & Entry Points — Overview

**Last Updated:** January 2, 2026

---

## What This Covers

**Two separate runtime processes:**
- HTTP server
- Worker process

**Documented:** Startup sequence, initialization order, dependencies, fail-fast behavior.

---

## Two Separate Runtimes

The backend runs as **two independent processes**:

### 1. HTTP Server Process
**Entry Point:** `src/server.js`  
**Start Command:** `npm start` (defined in package.json as `node src/server.js`)

**Current Behavior:**
- Handles incoming HTTP requests (webhooks, API calls)
- Serves agent dashboard API
- Manages real-time Socket.IO connections
- Runs scheduled background jobs (e.g., no-answer alerts)

### 2. Worker Process
**Entry Point:** `src/infrastructure/queue/worker.js`  
**Start Command:** `npm run worker` (defined in package.json as `node src/infrastructure/queue/worker.js`)

**Current Behavior:**
- Processes async jobs from BullMQ queue
- Executes auto-links workflow
- Does not handle HTTP, Socket.IO, or scheduled jobs

---

## What Gets Initialized

### HTTP Server Initializes

**Required:**
1. Environment configuration
2. MongoDB connection
3. Express app with routes and middleware
4. HTTP server (for Socket.IO)
5. Socket.IO server
6. Domain event subscriber (Redis pub/sub)
7. Scheduled background jobs

**Optional (dev only):**
- Debug routes

### Worker Initializes

**Required:**
1. Environment configuration
2. MongoDB connection
3. Redis connection
4. BullMQ Worker instance

**Does NOT initialize:**
- Express app
- HTTP server
- Socket.IO
- Routes or middleware
- Scheduled jobs

---

## Startup Sequence Matters

**Initialization order is enforced in code:**

### HTTP Server
1. Environment config must load first (everything depends on it)
2. MongoDB must connect before any database operations
3. HTTP server must exist before Socket.IO can attach
4. Socket.IO must exist before domain event subscriber starts

**Observed Behavior:** Changing initialization order causes crashes at startup with reference errors or connection failures.

### Worker
1. Environment config must load first
2. Pre-flight checks run before connections (fail-fast)
3. MongoDB connects before worker starts (models need DB)
4. Redis connects before worker starts (queue needs Redis)

**Observed Behavior:** Without proper order, worker fails to process jobs or crashes on first job attempt.

---

## Fail-Fast Philosophy

Both runtimes follow **fail-fast on critical errors**:

**Critical failures exit immediately:**
- Missing required environment variables
- MongoDB connection failure
- Redis connection failure (worker only)
- Invalid configuration

**Current Behavior:** Process exits immediately on critical failures rather than running in broken state.

**Process exit codes:**
- `0` — Clean shutdown
- `1` — Fatal error

---

## Graceful Shutdown

Both processes support graceful shutdown via `SIGTERM` or `SIGINT` (Ctrl+C):

**HTTP Server:**
1. Stop accepting new requests
2. Stop scheduled jobs
3. Stop domain event subscriber
4. Close existing connections
5. Exit (10-second timeout enforced)

**Worker:**
1. Stop accepting new jobs
2. Wait for active job to complete
3. Close MongoDB connection
4. Close Redis connections
5. Exit

**Current Behavior:** Graceful shutdown allows completion of in-progress work before exit.

---

## What This Topic Does NOT Cover

**Deferred to other topics:**

- **Environment variables and configuration** → Topic 4 (Environment Configuration)
- **What routes/middleware do** → Topic 2 (Architecture & Codebase Map)
- **How webhooks are processed** → Topic 5 (Webhooks & Inbound Flow)
- **What background jobs do** → Topic 10 (Async Jobs & Auto-links)
- **Socket.IO event handling** → Topic 9 (Socket.IO Realtime)
- **MongoDB schema details** → Topic 12 (Data Models)

This topic only covers **startup mechanics**, not application behavior.

---

## Files in This Topic

- **`http-server-startup.md`** — How the HTTP server boots step-by-step
- **`worker-startup.md`** — How the worker boots step-by-step
- **`startup-order-and-failures.md`** — Dependency order and failure handling
- **`notes.md`** — Open questions about startup behavior

---

## Quick Reference

### HTTP Server Boot Sequence
```
Environment config → MongoDB → Express app → HTTP server → Socket.IO 
→ Event subscriber → Background jobs → Listen on port
```

### Worker Boot Sequence
```
Environment config → Pre-flight checks → MongoDB → Redis 
→ BullMQ Worker → Listen for jobs
```

### Common Startup Failure Modes

**MongoDB connection fails:**
- Code path: `connectToMongoDB()` throws error
- Process exits with code 1
- Logs: "❌ Failed to connect to MongoDB"

**Redis connection fails (worker):**
- Code path: `getRedisClient().ping()` throws error
- Worker process exits with code 1
- Logs: "❌ FATAL: Redis URL is not configured"

**Port already in use:**
- Code path: `httpServer.listen()` throws `EADDRINUSE`
- Process exits via top-level catch
- Exit code: 1

**Worker exits on feature flag:**
- Code path: Pre-flight check `if (!config.autoLinks.asyncEnabled)` → `process.exit(1)`
- Logs: "❌ FATAL: AUTO_LINKS_ASYNC is disabled"

