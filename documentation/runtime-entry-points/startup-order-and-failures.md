# Runtime & Entry Points — Startup Order and Failures

**Last Updated:** January 2, 2026

---

## HTTP Server Startup Order

**Strict dependency chain:**

```
1. Environment Config
   ↓
2. Boot Banner
   ↓
3. MongoDB Connection
   ↓
4. Express App Import (with routes/middleware)
   ↓
5. HTTP Server Creation
   ↓
6. Socket.IO Initialization
   ↓
7. Domain Event Subscriber
   ↓
8. Background Jobs
   ↓
9. HTTP Server Listen
```

---

## HTTP Server Dependency Chain

### Environment Config (First)
**Code Path:** Config module imported first in `server.js` (line 3).

**Current Behavior:**
- MongoDB URI loaded from config
- Redis URL loaded from config
- Port number loaded from config
- Feature flags loaded from config

**On Failure:** `envalid` throws error, process exits via top-level catch.

---

### MongoDB Before Express App
**Code Path:** `await connectToMongoDB()` (line 15) executes before `import app from './app.js'` (line 2).

**Current Behavior:**
- Models imported when routes load in `app.js`
- No explicit guard prevents model usage before connection
- Connection established before any request handling begins

---

### HTTP Server Before Socket.IO
**Code Path:**
```javascript
const httpServer = http.createServer(app);  // line 18
const io = initializeSocketIO(httpServer);   // line 21
```

**Current Behavior:** Socket.IO receives HTTP server instance as parameter.

---

### Socket.IO Before Event Subscriber
**Code Path:**
```javascript
await startDomainEventSubscriber({ io });  // line 27
```

**Current Behavior:** Event subscriber receives `io` instance as parameter.

---

### Listen Last
**Code Path:** `httpServer.listen()` called after all initialization (line 32).

**Current Behavior:** All routes and middleware configured before server accepts connections.

---

## Worker Startup Order

**Strict dependency chain:**

```
1. Environment Config
   ↓
2. Boot Banner
   ↓
3. Pre-Flight Checks (fail-fast)
   ↓
4. MongoDB Connection
   ↓
5. Redis Connection Test
   ↓
6. BullMQ Worker Creation
   ↓
7. Shutdown Handler Registration
   ↓
8. Ready Banner
```

---

## Worker Dependency Chain

### Environment Config (First)
**Code Path:** Config module imported first in `worker.js` (line 27).

### Pre-Flight Checks (After Config)
**Code Path:** Lines 154-171 in `worker.js`.

**Checks (in order):**
1. `if (!config.autoLinks.asyncEnabled)` → `process.exit(1)` (lines 155-159)
2. `if (!config.redis.url)` → `process.exit(1)` (lines 161-165)
3. `if (!config.mongodb.uri)` → `process.exit(1)` (lines 167-171)

**Current Behavior:** Process exits before attempting connections if configuration invalid.

---

### MongoDB Before Worker Creation
**Code Path:** `await connectMongoDB()` (line 175) before `createWorker()` (line 184).

**Current Behavior:** Models imported in `workerProcessor.js` assume MongoDB connected.

---

### Redis Test Before Worker Creation
**Code Path:**
```javascript
const redis = getRedisClient();      // line 179
const pong = await redis.ping();     // line 180
```

**Current Behavior:** Ping test throws error if Redis unavailable. Worker exits via top-level catch before creating BullMQ instance.

---

### Shutdown Handlers (After Worker)
**Code Path:**
```javascript
process.on('SIGTERM', () => shutdown(worker));  // line 187
process.on('SIGINT', () => shutdown(worker));   // line 188
```

**Current Behavior:** Signal handlers registered after worker creation, before ready banner.

---

## Shared Dependencies

Both HTTP server and worker depend on:

### 1. Environment Configuration
**File:** `src/config/runtimeEnv.js`

**Loaded:** On first import (module scope)

**Validates:**
- `APP_ENV` is set (development | production)
- Required variables based on `APP_ENV`
- MongoDB URI
- Redis URL (for worker or if event system enabled)

**On Failure:** Throws error, process exits.

---

### 2. MongoDB Connection

**HTTP Server:**
- Connects via `connectToMongoDB()` from `src/db/mongo.js`
- Uses Mongoose connection singleton

**Worker:**
- Connects via `mongoose.connect()` directly in worker.js
- Uses same Mongoose singleton

**Behavior:**
- Connection pooling handled by Mongoose
- Multiple `mongoose.connect()` calls to same URI reuse connection
- Not an issue if both processes run (different Node.js processes)

**Timeout:** 5 seconds for server selection

**On Failure:** Process exits with code 1.

---

### 3. Redis Connection

**HTTP Server:**
- Connects via `getRedisClient()` for event subscriber
- Uses ioredis singleton from `src/infrastructure/redis/client.js`

**Worker:**
- Connects via `getRedisClient()` for ping test
- BullMQ creates separate connection for queue

**Behavior:**
- Different Redis purposes:
  - HTTP server: pub/sub for events
  - Worker: queue for jobs
- Both use same Redis instance (different connections)

**On Failure:**
- HTTP server: Event subscriber fails, process exits
- Worker: Pre-flight check fails, process exits

---

## Failure Modes

### Critical Failures (Immediate Exit)

**HTTP Server:**
1. Environment config invalid → exit code 1
2. MongoDB connection fails → exit code 1
3. Port already in use → exit code 1
4. Event subscriber fails to start → exit code 1 (thrown error)

**Worker:**
1. Environment config invalid → exit code 1
2. Pre-flight check fails → exit code 1
3. MongoDB connection fails → exit code 1
4. Redis connection fails → exit code 1
5. Worker creation fails → exit code 1

**Pattern:** All critical failures exit immediately with code 1.

---

### Non-Critical Failures

**HTTP Server:**
- Background job error → logged, job skipped, server continues
- Socket.IO client connection error → logged, client disconnected, server continues
- Event subscriber receives invalid event → logged, event ignored, continues

**Worker:**
- Job processing fails → logged, job retried, worker continues
- Job fails after max retries → logged, job moved to "failed", worker continues
- Worker-level error → logged, worker continues

**Pattern:** Runtime errors logged, process continues running.

---

## Dependency Diagram

```
HTTP Server Dependencies:

                    Environment Config
                            ↓
                    MongoDB Connection
                            ↓
                    ┌───────┴───────┐
                    ↓               ↓
            Express App      HTTP Server
                    ↓               ↓
                Routes        Socket.IO
                                    ↓
                            Event Subscriber
                                    ↓
                            Background Jobs
                                    ↓
                               Listen


Worker Dependencies:

                    Environment Config
                            ↓
                    Pre-Flight Checks
                            ↓
                    ┌───────┴───────┐
                    ↓               ↓
            MongoDB Connection  Redis Connection
                    └───────┬───────┘
                            ↓
                    BullMQ Worker
                            ↓
                    Shutdown Handlers
```

---

## Startup Timing

**Not Measured:** No explicit timing logs.

**Observed Behavior:**
- Local dev: ~2-3 seconds (MongoDB connection dominates)
- Production: Varies based on database latency

**Bottlenecks:**
- MongoDB connection (waits for network + auth)
- Redis connection (usually fast)

**No Timeout on Overall Startup:** Only per-connection timeouts.

---

## Graceful Shutdown Dependency Order

### HTTP Server Shutdown

```
1. Stop Accepting Requests (server.close())
   ↓
2. Stop Background Jobs
   ↓
3. Stop Event Subscriber (unsubscribe from Redis)
   ↓
4. Wait for Active Connections to Close
   ↓
5. Exit (10-second timeout enforced)
```

**Code Path:** New requests rejected first, then background jobs stopped, then event subscriber closed.

---

### Worker Shutdown

```
1. Stop Accepting New Jobs (worker.close())
   ↓
2. Wait for Active Job to Complete
   ↓
3. Close MongoDB Connection
   ↓
4. Close Redis Connections
   ↓
5. Exit
```

**Code Path:** New jobs rejected first, active job completes, then connections close.

---

## Error Propagation

**All startup functions are async:**
```javascript
async function startServer() {
  // ... initialization
}

startServer().catch((error) => {
  console.error('❌ Failed to start server:', error);
  process.exit(1);
});
```

**Pattern:**
- Any `throw` or `reject` in startup chain bubbles up
- Caught by top-level `.catch()`
- Process exits with code 1

**Example:**
```javascript
await connectToMongoDB(); // throws if connection fails
  ↓
startServer() rejects
  ↓
.catch() logs and exits
```

---

## Circular Dependencies

**Risk:** Module A imports B, B imports A → deadlock or undefined.

**Current State:**
- No circular dependencies in startup chain
- Config imported by everything (unidirectional)
- Models imported by services (unidirectional)
- Services imported by routes (unidirectional)

**Observed Behavior:** No circular dependencies in startup chain. If introduced, would cause "Cannot access before initialization" error.

---

## Race Conditions

**HTTP Server:**
- Sequential async/await (no races)
- Each step waits for previous to complete

**Worker:**
- Sequential async/await (no races)
- Pre-flight checks run before connections

**Current Behavior:**
- Job enqueued before worker starts → job waits in queue
- Event published before subscriber starts → event lost
- HTTP server and worker start independently without coordination

---

## Process Manager Considerations

**systemd, PM2, Docker:**
- Expect process to exit with code 1 on failure
- Will restart crashed processes
- Rely on graceful shutdown (SIGTERM) for restarts

**Current Implementation:**
- Exits with code 1 on startup failure ✅
- Handles SIGTERM for graceful shutdown ✅
- Handles SIGINT for development (Ctrl+C) ✅

**Observed Usage:** Compatible with systemd, PM2, Docker.

---

## Health Check During Startup

**HTTP Server:**
- No health endpoint until server is listening
- Cannot check "is startup complete?" externally
- Must wait for "✅ Server started" log

**Worker:**
- No health endpoint (no HTTP)
- Must wait for "[WORKER] ✅ Worker ready" log

**Workaround for Monitoring:**
- HTTP server: `/healthz` endpoint checks MongoDB and Redis connectivity
- Worker: No equivalent (relies on process monitoring)

---

## Startup Idempotency

**HTTP Server:**
- Calling `startServer()` twice would crash (port already in use)
- Not designed to be restarted in same process
- Must exit and restart process

**Worker:**
- Calling `main()` twice would create duplicate workers
- Not designed to be restarted in same process
- Must exit and restart process

**Current Behavior:** Single initialization run, no in-process restart capability.

---

## Environment-Specific Differences

**Development vs. Production:**

**HTTP Server:**
- Dev: Mounts `/debug` routes
- Prod: Debug routes skipped

**Worker:**
- No differences (same initialization)

**Both:**
- Different environment variables (MONGODB_URI_DEV vs _PROD, etc.)
- Same startup logic

---

## Unhandled Edge Cases

**Question:** What if MongoDB connects but becomes unavailable during startup?

**Current Behavior:**
- Connection event handlers registered after connect
- Subsequent operations fail
- Process continues (no automatic exit)

**Observed Behavior:** Process continues if MongoDB disconnects after startup.

---

**Question:** What if Redis connects for event subscriber but disconnects before jobs are processed?

**Current Behavior:**
- Event subscriber logs error
- Events lost
- Process continues

**Observed Behavior:** Events lost if Redis disconnects.

---

**Question:** What if two worker processes start simultaneously?

**Current Behavior:**
- Both connect to same queue
- BullMQ distributes jobs between them
- Safe (queue handles coordination)

**Current Behavior:** BullMQ handles job distribution across workers.

