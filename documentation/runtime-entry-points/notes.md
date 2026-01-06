# Runtime & Entry Points — Open Questions

**Last Updated:** January 2, 2026

---

## Root index.js Purpose

**Observation:** `index.js` at repository root exists but does nothing.

**File Content:**
```javascript
console.log('🤖 Chatbot Part Scanner v1.0.0');
console.log('✅ Application initialized successfully');
console.log('📦 Ready to scan and manage parts');

export default {
  name: 'chatbot_partscanner',
  version: '1.0.0',
  status: 'initialized'
};
```

**Questions:**
- Why does this file exist?
- Is it used for programmatic import?
- `package.json` has `"main": "src/server.js"`, not `index.js`
- Is this legacy code?

**Current State:** Not referenced by any npm scripts or server code.

---

## MongoDB Connection Singleton

**Observation:** Two ways to connect to MongoDB:

1. `src/db/mongo.js` — `connectToMongoDB()` function
2. `src/db/conn.ts` — TypeScript connection (exists but not imported)

**Questions:**
- Why two database connection files?
- Is `conn.ts` legacy or future implementation?
- Does HTTP server use `mongo.js` and worker use direct `mongoose.connect()`?

**Current State:** HTTP server uses `mongo.js`, worker uses direct `mongoose.connect()`. Both work.

---

## Worker MongoDB Connection Pattern

**Observation:** Worker implements its own `connectMongoDB()` function instead of importing from `src/db/mongo.js`.

**Code:**
```javascript
async function connectMongoDB() {
  await mongoose.connect(config.mongodb.uri);
}
```

**Questions:**
- Why duplicate connection logic?
- Should worker reuse `src/db/mongo.js`?
- Is separation intentional for isolation?

**Current State:** Works correctly but duplicates connection logic.

---

## Express App Import Side Effects

**Observation:** `src/app.js` executes route mounting and middleware configuration when imported.

**Question:** Are there any unwanted side effects?

**Potential Issues:**
- Routes loaded before MongoDB connected
- Models imported during route loading
- If model tries to query database during import → error

**Current State:** No issues observed. Models don't query during import.

---

## Socket.IO Availability in Routes

**Observation:** Socket.IO instance stored on Express app:

```javascript
app.set('io', io);
```

**Used By Routes:**
```javascript
const io = req.app.get('io');
```

**Questions:**
- What happens if route accesses `io` before it's set?
- Is there a guard?
- Can routes assume `io` is always available?

**Current State:** Works because `app.set('io', io)` runs before `server.listen()`. No concurrent request handling until server is listening.

---

## Event Subscriber Startup Failure

**Observation:** `startDomainEventSubscriber()` called in `server.js` but no explicit error handling.

**Code:**
```javascript
await startDomainEventSubscriber({ io });
```

**Questions:**
- What happens if Redis connection fails for event subscriber?
- Does server exit or continue without events?
- Is this acceptable degradation?

**Current State:** If `startDomainEventSubscriber()` throws, startup fails (caught by top-level try/catch). Process exits.

---

## Background Jobs Error Handling

**Observation:** `startNoAnswerJob()` called without await.

**Code:**
```javascript
startNoAnswerJob();
```

**Questions:**
- Is `startNoAnswerJob()` synchronous or async?
- If async and it fails, is error caught?
- Should this be awaited?

**Current State:** Not found in code. Likely synchronous (just starts interval).

---

## Graceful Shutdown Timeout

**Observation:** HTTP server forces exit after 10 seconds.

**Code:**
```javascript
setTimeout(() => {
  console.error('❌ Forced shutdown after timeout');
  process.exit(1);
}, 10000);
```

**Questions:**
- What if active connections take longer than 10 seconds?
- Are connections forcibly closed or leaked?
- Is 10 seconds sufficient?

**Current State:** Hardcoded 10 seconds. Not configurable.

---

## Worker Graceful Shutdown Job Completion

**Observation:** Worker waits for active job to complete.

**Code:**
```javascript
await worker.close();
```

**Questions:**
- Is there a timeout?
- What if job takes hours?
- Can shutdown be stuck indefinitely?

**Current State:** No explicit timeout shown. BullMQ `worker.close()` behavior not documented here.

---

## Multiple Worker Coordination

**Observation:** Multiple workers can run simultaneously, processing from same queue.

**Questions:**
- Is there locking on database records?
- Can two workers process same record simultaneously?
- Is this a problem?

**Current State:** Concurrency set to 1 per worker. BullMQ ensures each job processed by only one worker. Safe.

---

## Health Check During Startup

**Observation:** `/healthz` endpoint checks MongoDB and Redis connectivity.

**Questions:**
- If called during startup (before MongoDB connects), what happens?
- Does it return 503 or crash?
- Should health checks wait for startup completion?

**Current State:** Health checks run when endpoint is called. If MongoDB not connected, returns 503 (correct).

---

## API_BASE_PATH Mounting

**Observation:** Routes can be mounted under prefix via `API_BASE_PATH` env variable.

**Code:**
```javascript
const basePath = config.apiBasePath || '';
const mountPath = (path) => basePath + path;
app.use(mountPath('/whatsapp'), whatsappRoutes);
```

**Questions:**
- Is `API_BASE_PATH` validated at startup?
- What if it contains invalid characters?
- Should it start with `/`?

**Current State:** No validation shown. If invalid, routes mounted incorrectly (404s).

---

## Studio Routes Body Parser Order

**Observation:** Studio routes mounted **before** global body parsers.

**Code:**
```javascript
app.use(mountPath('/studio'), studioRoutes);  // BEFORE
app.use(express.json());                       // AFTER
```

**Question:** How do other routes handle malformed JSON if Studio needs special handling?

**Current State:** Other routes use global `express.json()`, which throws on malformed JSON. Request fails with 400 (correct behavior for non-Studio routes).

---

## Unhandled Rejection Handling

**Observation:** Unhandled rejections are logged but don't exit process.

**Code:**
```javascript
process.on('unhandledRejection', (reason, promise) => {
  console.error('❌ Unhandled Rejection at:', promise, 'reason:', reason);
});
```

**Question:** Should unhandled rejections exit the process?

**Node.js 15+:** Default behavior changed to exit on unhandled rejection.

**Current State:** Process continues after unhandled rejection (old Node.js behavior). Could leave process in inconsistent state.

---

## Environment Config Module Scope

**Observation:** `src/config/runtimeEnv.js` loads and validates on import (module scope).

**Questions:**
- Can environment config be reloaded at runtime?
- Is config frozen after first import?
- What if env var changes while process is running?

**Current State:** Config loaded once at startup. No reload mechanism. Must restart process for env changes.

---

## Worker Pre-Flight Check Redundancy

**Observation:** Worker checks if `AUTO_LINKS_ASYNC_ENABLED` is true.

**Question:** Should HTTP server also check this before allowing job enqueue?

**Current State:** HTTP server can enqueue jobs even if worker is disabled. Jobs sit in queue until worker starts.

**Risk:** Jobs accumulate if worker never starts.

---

## Redis Client Singleton

**Observation:** Both HTTP server and worker use `getRedisClient()` singleton.

**Questions:**
- Do they share the same Redis connection?
- Or does each get separate connection from pool?
- Is connection pooling configured?

**Current State:** ioredis manages connection pooling internally. Safe for concurrent use.

---

## MongoDB Connection Timeouts

**Observation:** Timeouts configured:
- `serverSelectionTimeoutMS: 5000`
- `socketTimeoutMS: 45000`

**Questions:**
- Why 5 seconds for server selection?
- Why 45 seconds for socket?
- Are these values tuned for production?

**Current State:** Hardcoded values. Not configurable via env.

---

## Worker SIGTERM vs SIGINT Behavior

**Observation:** Both signals trigger same shutdown function.

**Code:**
```javascript
process.on('SIGTERM', () => shutdown(worker));
process.on('SIGINT', () => shutdown(worker));
```

**Question:** Should behavior differ?

**Convention:**
- `SIGTERM` — graceful shutdown request (production)
- `SIGINT` — user interrupt (development, Ctrl+C)

**Current State:** Same behavior for both (correct for this use case).

---

## Boot Banner Timing

**Observation:** Boot banner logged **before** MongoDB connection.

**Question:** Should banner show connection status?

**Current State:** Banner shows environment config, not connection status. Subsequent logs show connection success.

---

## Route Groups Tracking

**Observation:** `app.js` tracks route counts in `routeGroups` object.

**Code:**
```javascript
const routeGroups = {
  webhook: 0,
  auth: 0,
  agent: 0,
  // ...
};
```

**Questions:**
- Is this used for monitoring?
- Is it accurate?
- Why track manually instead of introspecting Express?

**Current State:** Used in boot banner to show route count. Manual tracking (could drift from reality).

---

## Process Exit Code Consistency

**Observation:** Both processes use code 1 for all errors.

**Questions:**
- Should different errors have different codes?
- Would help with debugging (e.g., 2 for config error, 3 for DB error)?

**Current State:** All errors exit with code 1. Process manager treats all failures the same.

