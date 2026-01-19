# Runtime & Entry Points — Worker Startup

**Last Updated:** January 2, 2026

---

## Entry Point

**File:** `src/infrastructure/queue/worker.js`  
**Command:** `npm run worker` (executes `node src/infrastructure/queue/worker.js` per package.json line 10)  
**Shebang:** `#!/usr/bin/env node` (line 1)

**Current Behavior:** Standalone process that consumes async jobs from BullMQ queue.

---

## Separate Process Design

Worker runs independently from HTTP server.

**Code Comment (worker.js lines 5-12):**
"Phase 2: Standalone worker process for consuming auto-links jobs. This worker: Connects to MongoDB, Creates BullMQ Worker instance, Registers job processor, Logs health check on boot, Supports graceful shutdown."

**Current Behavior:**
- Worker process can restart without affecting HTTP server
- Multiple worker instances can run concurrently
- BullMQ distributes jobs across worker instances

---

## Startup Sequence

Worker initializes in this exact order:

### 1. Environment Configuration
**File:** `src/config/runtimeEnv.js`  
**Import:** Happens automatically when `worker.js` imports config

**What Happens:**
- Same as HTTP server: loads `.env`, validates, sets guards
- Uses same `APP_ENV` value (development | production)

See Topic 4 (Environment Configuration) for details.

---

### 2. Boot Banner
**Code:**
```javascript
console.log('╔══════════════════════════════════════════════════════════════════╗');
console.log('║              AUTO-LINKS WORKER                                   ║');
console.log('╚══════════════════════════════════════════════════════════════════╝');
```

**Displays:**
- Worker name
- Environment
- Async enabled flag
- Redis URL (masked)

---

### 3. Pre-Flight Checks
**Run before any connections**

Worker performs fail-fast validation:

#### Check: AUTO_LINKS_ASYNC_ENABLED
```javascript
if (!config.autoLinks.asyncEnabled) {
  console.error('❌ FATAL: AUTO_LINKS_ASYNC is disabled');
  process.exit(1);
}
```

**Code Path:** `if (!config.autoLinks.asyncEnabled)` → logs error → `process.exit(1)`

#### Check: Redis URL
```javascript
if (!config.redis.url) {
  console.error('❌ FATAL: Redis URL is not configured');
  process.exit(1);
}
```

**Code Path:** `if (!config.redis.url)` → logs error → `process.exit(1)`

#### Check: MongoDB URI
```javascript
if (!config.mongodb.uri) {
  console.error('❌ FATAL: MongoDB URI is not configured');
  process.exit(1);
}
```

**Code Path:** `if (!config.mongodb.uri)` → logs error → `process.exit(1)`

**Pattern:** All pre-flight checks exit with code 1 if failed. No partial startup.

---

### 4. MongoDB Connection
**Function:** `connectMongoDB()` (local to worker.js, not shared)

**What Happens:**
```javascript
await mongoose.connect(config.mongodb.uri);
```

**Logging:**
```
[WORKER] Connecting to MongoDB...
[WORKER]    Environment: development
[WORKER]    MongoDB URI: ***configured***
[WORKER] ✅ MongoDB connected
[WORKER]    Database: chatbot_partscanner_dev
```

**On Failure:**
- Logs error: `❌ MongoDB connection failed`
- Throws error (caught by main try/catch)
- Process exits with code 1

**Code Path:** Database connects before worker starts processing jobs that access models.

---

### 5. Redis Connection Test
**Code:**
```javascript
const redis = getRedisClient();
const pong = await redis.ping();
console.log(`[WORKER] ✅ Redis PING: ${pong}`);
```

**What Happens:**
- Gets Redis client from singleton
- Pings to verify connectivity
- Logs response (should be "PONG")

**On Failure:**
- Throws error
- Process exits with code 1

**Code Path:** Redis ping test runs before `new Worker()` call. Throws error if Redis unavailable.

---

### 6. BullMQ Worker Creation
**Function:** `createWorker()`

**What Happens:**
```javascript
const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    return await processAutoLinksJob(job);
  },
  {
    connection: {
      host: new URL(config.redis.url).hostname,
      port: parseInt(new URL(config.redis.url).port || '6379', 10),
      maxRetriesPerRequest: config.redis.maxRetriesPerRequest,
      connectTimeout: config.redis.connectTimeout,
    },
    concurrency: 1, // Process one job at a time
  }
);
```

**Parameters:**
- **Queue Name:** `auto-links` (from `jobTypes.js`)
- **Processor Function:** `processAutoLinksJob()` handles job logic
- **Redis Connection:** Parsed from `REDIS_URL_DEV/PROD`
- **Concurrency:** 1 (single job at a time for safety)

**Event Handlers Registered:**
- `ready` — Worker connected to Redis and ready
- `active` — Job started processing
- `completed` — Job finished successfully
- `failed` — Job failed (logs error, attempt count)
- `error` — Worker-level error (connection issues, etc.)

**Logging:**
```
[WORKER] Creating BullMQ Worker...
[WORKER]    Queue: auto-links
[WORKER]    Redis URL: redis://...
[WORKER]    Concurrency: 1
[WORKER] ✅ Worker ready - listening for jobs...
```

**Code Comment (worker.js line 72):** "Process one job at a time for safety"

---

### 7. Shutdown Handler Registration
**Code:**
```javascript
process.on('SIGTERM', () => shutdown(worker));
process.on('SIGINT', () => shutdown(worker));
```

**What Happens:**
- Registers graceful shutdown handlers
- Both `SIGTERM` (from process manager) and `SIGINT` (Ctrl+C) trigger same shutdown logic

See "Graceful Shutdown" section below.

---

### 8. Ready Banner
**Output:**
```
╔══════════════════════════════════════════════════════════════════╗
║  ✅ WORKER READY                                                 ║
║                                                                  ║
║  The worker is now listening for jobs in the auto-links queue.  ║
║  Press Ctrl+C to shutdown gracefully.                           ║
╚══════════════════════════════════════════════════════════════════╝

🔍 HEALTH CHECK SUMMARY:
   Environment:      development
   Async Enabled:    true
   MongoDB:          ✅ Connected (chatbot_partscanner_dev)
   Redis:            ✅ Connected (redis://...)
   Queue:            ✅ Subscribed (auto-links)
   Concurrency:      1
```

**Meaning:** Worker is now waiting for jobs. HTTP server can enqueue jobs and worker will process them.

---

## What Worker Does NOT Initialize

**Unlike HTTP server, worker does NOT start:**

- Express app (no HTTP handling)
- HTTP server (not needed)
- Socket.IO (no real-time connections)
- CORS middleware (no HTTP requests)
- Routes (no endpoints)
- Domain event subscriber (worker publishes, doesn't subscribe)
- Scheduled background jobs (only in HTTP process)

**Worker Only Initializes:**
- Environment config
- MongoDB connection
- Redis connection
- BullMQ Worker

**Current Behavior:** Worker initializes only components required for job processing.

---

## Graceful Shutdown

**Function:** `shutdown(worker)`

**Triggered By:**
- `SIGTERM` — Process manager (e.g., systemd, Docker)
- `SIGINT` — Ctrl+C

**Shutdown Sequence:**

### 1. Close Worker
```javascript
await worker.close();
```

**What Happens:**
- Worker stops accepting new jobs
- Waits for active job to complete (if any)
- Does NOT cancel in-progress job

**Logging:**
```
[WORKER] 🛑 Shutting down gracefully...
[WORKER] Closing worker...
[WORKER] ✅ Worker closed
```

**Current Behavior:** `worker.close()` waits for active job completion before proceeding.

### 2. Close MongoDB
```javascript
if (mongoose.connection.readyState === 1) {
  await mongoose.connection.close();
}
```

**What Happens:**
- Gracefully closes MongoDB connection
- Only if currently connected

**Logging:**
```
[WORKER] Closing MongoDB connection...
[WORKER] ✅ MongoDB closed
```

### 3. Close Redis
```javascript
await closeRedis();
```

**What Happens:**
- Closes all Redis connections
- BullMQ connection and any others

**Logging:**
```
[WORKER] Closing Redis connections...
```

### 4. Exit
```javascript
console.log('[WORKER] ✅ Shutdown complete');
process.exit(0);
```

**Exit Code:** 0 (clean shutdown)

**On Error During Shutdown:**
```javascript
catch (err) {
  console.error('[WORKER] ❌ Error during shutdown:', err.message);
  process.exit(1);
}
```

**Exit Code:** 1 (error during shutdown)

---

## Job Processing

**When Job Arrives:**

### 1. Active Event
```
[WORKER] 🔄 Job active: <job-id>
```
Worker picked up job from queue and started processing.

### 2. Processing
**Function:** `processAutoLinksJob(job)` from `workerProcessor.js`

**What Happens:**
- Loads PartRequest from database
- Calls n8n workflow
- Saves results
- Sends message to user
- Publishes domain event

See Topic 10 (Async Jobs & Auto-links) for job processing details.

### 3. Completion Event

**Success:**
```
[WORKER] ✅ Job completed: <job-id>
[WORKER]    Result: { success: true, ... }
```

**Idempotent Skip:**
```
[WORKER] ✅ Job completed: <job-id>
[WORKER]    Result: Idempotent skip (already sent)
```
Job already processed (safety mechanism).

### 4. Failure Event

**On Error:**
```
[WORKER] ❌ Job failed: <job-id>
[WORKER]    Error: <error message>
[WORKER]    Attempts: 2 of 3
```

**Retry Behavior:**
- BullMQ automatically retries failed jobs
- Max attempts configured in job options
- Exponential backoff between retries

**Final Failure:**
- After max attempts, job moved to "failed" state
- Worker logs final failure but continues running
- Failed jobs can be inspected via BullMQ UI or Redis

---

## Startup Failure Handling

**Try/Catch Wrapper:**
```javascript
try {
  // ... all initialization
} catch (err) {
  console.error('╔══════════════════════════════════════════════════════════════════╗');
  console.error('║  ❌ WORKER FAILED TO START                                       ║');
  console.error('╚══════════════════════════════════════════════════════════════════╝');
  console.error(err.stack || err.message);
  process.exit(1);
}
```

**Any error during startup:**
- Logs error banner
- Logs error stack trace
- **Process exits with code 1**

**Common Failures:**
- Pre-flight check failed (env var missing)
- MongoDB connection timeout
- Redis connection timeout
- Invalid Redis URL

**No Partial Startup:** Worker either fully initializes or exits.

---

## Running Multiple Workers

**Allowed:** Yes
- Multiple worker processes can run simultaneously
- All connect to same Redis and MongoDB
- BullMQ distributes jobs across workers

**Concurrency Per Worker:** 1
- Each worker processes one job at a time
- Safe for database updates

**Total Concurrency:** Number of workers
- 3 workers = up to 3 jobs processing simultaneously
- Scales linearly

**Observed Usage:** Multiple workers for increased throughput

---

## Worker vs. HTTP Server

| Aspect | HTTP Server | Worker |
|--------|-------------|--------|
| **Entry Point** | `src/server.js` | `src/infrastructure/queue/worker.js` |
| **Command** | `npm start` | `npm run worker` |
| **HTTP Handling** | ✅ Yes | ❌ No |
| **Socket.IO** | ✅ Yes | ❌ No |
| **MongoDB** | ✅ Yes | ✅ Yes |
| **Redis** | ✅ Yes (pub/sub) | ✅ Yes (queue) |
| **Routes** | ✅ Yes | ❌ No |
| **Background Jobs** | ✅ Yes (scheduled) | ❌ No |
| **Queue Processing** | ❌ No | ✅ Yes |
| **Event Publishing** | ❌ No | ✅ Yes (to HTTP) |
| **Event Subscribing** | ✅ Yes (from worker) | ❌ No |
| **Can Scale** | ✅ Yes | ✅ Yes (independently) |

---

## Logging During Boot

**Prefix:** `[WORKER]` on all logs

**Emoji Conventions:**
- ✅ Success
- ❌ Error/failure
- 🔄 Job processing
- 🛑 Shutdown

**Example Boot Log:**
```
╔══════════════════════════════════════════════════════════════════╗
║              AUTO-LINKS WORKER                                   ║
╚══════════════════════════════════════════════════════════════════╝

Environment:        development
Async Enabled:      true
Redis URL:          redis://localhost:6379

[WORKER] Connecting to MongoDB...
[WORKER]    Environment: development
[WORKER]    MongoDB URI: ***configured***
[WORKER] ✅ MongoDB connected
[WORKER]    Database: chatbot_partscanner_dev
[WORKER] Testing Redis connectivity...
[WORKER] ✅ Redis PING: PONG
[WORKER] Creating BullMQ Worker...
[WORKER]    Queue: auto-links
[WORKER]    Redis URL: redis://localhost:6379
[WORKER]    Concurrency: 1
[WORKER] ✅ Worker ready - listening for jobs...

╔══════════════════════════════════════════════════════════════════╗
║  ✅ WORKER READY                                                 ║
║                                                                  ║
║  The worker is now listening for jobs in the auto-links queue.  ║
║  Press Ctrl+C to shutdown gracefully.                           ║
╚══════════════════════════════════════════════════════════════════╝

🔍 HEALTH CHECK SUMMARY:
   Environment:      development
   Async Enabled:    true
   MongoDB:          ✅ Connected (chatbot_partscanner_dev)
   Redis:            ✅ Connected (redis://localhost:6379)
   Queue:            ✅ Subscribed (auto-links)
   Concurrency:      1
```

