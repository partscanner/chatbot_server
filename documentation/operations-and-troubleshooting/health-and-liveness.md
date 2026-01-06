# Operations & Troubleshooting — Health & Liveness

---

## Health Endpoints

Three health endpoints exist for the HTTP server.

---

## GET /health

**Purpose:** Basic liveness check

**Always returns 200 OK:**
```json
{
  "status": "healthy",
  "timestamp": "2026-01-06T10:30:00.000Z",
  "service": "chatbot-partscanner",
  "version": "1.0.0",
  "apiBasePath": "/"
}
```

**Checks performed:** None (always healthy if endpoint responds)

**Usage:**
- Liveness probe for orchestrators
- Quick check that process is running
- Does not verify dependencies

**Location:** `src/app.js` (lines 84-92)

---

## GET /healthz

**Purpose:** Comprehensive readiness check

**Tests connectivity:**
1. Process status (always ok if endpoint responds)
2. MongoDB ping
3. Redis ping

**Response when healthy (200 OK):**
```json
{
  "status": "healthy",
  "timestamp": "2026-01-06T10:30:00.000Z",
  "service": "chatbot-partscanner-web",
  "environment": "production",
  "checks": {
    "process": "ok",
    "mongodb": "ok",
    "redis": "ok"
  }
}
```

**Response when unhealthy (503 Service Unavailable):**
```json
{
  "status": "unhealthy",
  "timestamp": "2026-01-06T10:30:00.000Z",
  "service": "chatbot-partscanner-web",
  "environment": "production",
  "checks": {
    "process": "ok",
    "mongodb": "error: connection timeout",
    "redis": "ok"
  }
}
```

**MongoDB check:**
- Verifies `mongoose.connection.readyState === 1` (connected)
- Executes `mongoose.connection.db.admin().ping()`
- Returns "ok" if successful
- Returns "disconnected" if not connected
- Returns "error: <message>" if ping fails

**Redis check:**
- Executes `redis.ping()` command
- Verifies response is "PONG"
- Returns "ok" if successful
- Returns "error: <message>" if fails

**HTTP status codes:**
- 200 — All checks passed
- 503 — Any check failed

**Usage:**
- Readiness probe for load balancers
- Deployment health verification
- Monitoring alerts

**Location:** `src/app.js` (lines 99-150)

---

## GET /health/env

**Purpose:** Environment metadata summary

**Dev only:** Returns 403 Forbidden in production

**Response (dev only):**
```json
{
  "environment": "development",
  "nodeEnv": "development",
  "messagingProvider": "meta",
  "database": "chatbot_partscanner_dev",
  "safeSend": {
    "enabled": true,
    "allowlistCount": 3
  },
  "autoLinksAsync": true,
  "features": {
    "socketIO": true,
    "backgroundJobs": true
  }
}
```

**No secrets exposed:**
- Database name only (not URI)
- Provider name only (not credentials)
- Allowlist count only (not phone numbers)

**Usage:**
- Quick environment verification in development
- Debugging environment mismatches
- Smoke testing configuration

**Location:** `src/app.js` (lines 152-157+)

---

## Worker Health

**No HTTP endpoint:**
- Worker is background process
- Does not expose HTTP server

**Health check at startup:**
- Logged to console
- Verifies MongoDB connection
- Verifies Redis connection
- Confirms queue subscription

**Boot log pattern:**
```
🔍 HEALTH CHECK SUMMARY:
   Environment:      production
   MongoDB:          ✅ Connected
   Redis:            ✅ Connected
   Queue:            ✅ Subscribed
```

**Location:** `src/infrastructure/queue/worker.js`

**Monitoring:**
- Check logs for "WORKER READY" message
- Watch for job processing logs
- Monitor for error logs

**No runtime health endpoint:**
- Cannot query worker health after startup
- Must rely on log output
- Must monitor job processing activity

---

## Health Check Configuration

**Render (example):**
```
Health Check Path: /healthz
Expected Status Code: 200
Check Interval: 30 seconds
Failure Threshold: 3 consecutive failures
```

**Kubernetes (example):**
```yaml
livenessProbe:
  httpGet:
    path: /health
    port: 3000
  initialDelaySeconds: 10
  periodSeconds: 30

readinessProbe:
  httpGet:
    path: /healthz
    port: 3000
  initialDelaySeconds: 5
  periodSeconds: 10
```

---

## Health Check Behavior

**Startup:**
- Health endpoints available immediately after Express app initialization
- MongoDB and Redis checks may fail until connections established
- `/health` always returns 200 (liveness)
- `/healthz` returns 503 until dependencies ready (readiness)

**Runtime:**
- Health checks execute on every request
- MongoDB ping adds latency (~10-50ms)
- Redis ping adds latency (~5-20ms)
- No caching of health status

**Shutdown:**
- Health endpoints stop responding when server closes
- Graceful shutdown does not update health status
- Load balancers detect via failed health checks

---

## Health Check Failures

**MongoDB disconnected:**
```json
{
  "status": "unhealthy",
  "checks": {
    "process": "ok",
    "mongodb": "disconnected",
    "redis": "ok"
  }
}
```

**Redis connection error:**
```json
{
  "status": "unhealthy",
  "checks": {
    "process": "ok",
    "mongodb": "ok",
    "redis": "error: Connection timeout"
  }
}
```

**Both failed:**
```json
{
  "status": "unhealthy",
  "checks": {
    "process": "ok",
    "mongodb": "disconnected",
    "redis": "error: ECONNREFUSED"
  }
}
```

---

## Monitoring Strategy

**HTTP Server:**
- Poll `/healthz` every 30 seconds
- Alert on 3 consecutive 503 responses
- Alert on endpoint timeout (>5 seconds)

**Worker:**
- Monitor logs for "WORKER READY" at startup
- Monitor logs for job processing activity
- Alert if no "[WORKER] 🔄 Processing job" logs for >10 minutes (when jobs expected)
- Alert on "[WORKER] ❌ Job failed" logs

**Database:**
- Monitor MongoDB connection logs
- Alert on "❌ MongoDB connection failed"
- Alert on "mongodb: disconnected" in health checks

**Redis:**
- Monitor Redis connection logs
- Alert on "❌ Redis connection failed"
- Alert on "redis: error" in health checks

---

## Health Check Limitations

**No queue depth check:**
- `/healthz` does not check BullMQ queue size
- Cannot detect job backlog via health endpoint

**No Socket.IO check:**
- `/healthz` does not verify Socket.IO connections
- Cannot detect Socket.IO issues via health endpoint

**No external service checks:**
- Does not ping WhatsApp providers
- Does not check n8n availability
- Does not verify government API

**No performance metrics:**
- No response time tracking
- No request rate monitoring
- No error rate reporting

**Synchronous checks:**
- Health checks block request thread
- Multiple simultaneous health checks may impact performance
- No timeout on MongoDB/Redis pings

