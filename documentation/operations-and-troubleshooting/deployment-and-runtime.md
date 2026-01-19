# Operations & Troubleshooting — Deployment & Runtime

---

## HTTP Server Startup

**Command:** `npm start`

**Entry point:** `src/server.js`

**Startup sequence:**
1. Log boot banner
2. Connect to MongoDB
3. Create HTTP server
4. Initialize Socket.IO
5. Start domain event subscriber
6. Start background jobs (no-answer check)
7. Listen on port
8. Log ready message

**Duration:** Typically 2-5 seconds

**Fail-fast:** Exits on MongoDB connection failure

See Topic 3 (Runtime & Entry Points) for complete startup details.

---

## Worker Startup

**Command:** `npm run worker`

**Entry point:** `src/infrastructure/queue/worker.js`

**Startup sequence:**
1. Validate feature flag (`AUTO_LINKS_ASYNC_ENABLED`)
2. Connect to MongoDB
3. Connect to Redis
4. Create BullMQ Worker
5. Subscribe to queue
6. Log health check summary
7. Log ready message

**Duration:** Typically 2-4 seconds

**Fail-fast:** Exits if feature flag disabled, MongoDB fails, or Redis fails

See Topic 10 (Async Jobs & Auto-links) for worker details.

---

## Environment-Specific Behavior

### Development

**SAFE_SEND:** Enabled by default
- Messages only sent to allowlist numbers
- Allowlist configured via `SAFE_SEND_ALLOWLIST_DEV`
- Blocks accidental sends to real customers

**CORS:** Allows localhost
- `http://localhost:3000`
- `http://localhost:5173`
- Development frontend URLs

**Health endpoint:** `/health/env` accessible
- Returns environment metadata
- No secrets exposed
- Useful for debugging

**Database:** `chatbot_partscanner_dev`
- Separate from production data
- Suffix `_dev` enforced

**Logging:** More verbose
- Debug logs enabled in some components
- All messaging events logged

---

### Production

**SAFE_SEND:** Disabled by default
- Messages sent to all numbers
- No allowlist filtering
- Full customer reach

**CORS:** Restricted to configured origins
- No localhost allowed
- Only production frontend URLs
- Enforced by smoke tests

**Health endpoint:** `/health/env` blocked
- Returns 403 Forbidden
- Prevents information disclosure

**Database:** `chatbot_partscanner_prod`
- Production data
- Suffix `_prod` enforced

**Logging:** Standard
- Debug logs disabled by default
- Only errors and important events

---

## Runtime Guards

**Enforced at startup:**

**APP_ENV validation:**
- Must be `development` or `production`
- No default value
- Exits if missing or invalid

**JWT secret validation:**
- Must be at least 32 characters
- Environment-specific (`JWT_SECRET_DEV` or `JWT_SECRET_PROD`)
- Exits if missing or too short

**MongoDB URI validation:**
- Must be set
- Environment-specific (`MONGODB_URI_DEV` or `MONGODB_URI_PROD`)
- Exits if missing

**Database suffix validation:**
- Development: Must end with `_dev`
- Production: Must end with `_prod`
- Warning logged if mismatch (not fail-fast)

See Topic 4 (Environment Configuration) for complete guard details.

---

## Process Management

**Single process per component:**
- HTTP server: One process
- Worker: One or more processes (can scale horizontally)

**No process manager in code:**
- Application does not fork
- No clustering
- No automatic restart

**External process management:**
- Handled by deployment platform (Render, PM2, systemd, etc.)
- Platform responsible for restart on crash
- Platform responsible for log aggregation

---

## Graceful Shutdown

**HTTP Server:**

**Signals handled:** SIGTERM, SIGINT

**Shutdown sequence:**
1. Stop background jobs
2. Stop domain event subscriber
3. Close HTTP server
4. Wait for active connections to finish
5. Exit with code 0

**Timeout:** 10 seconds
- Forces exit if shutdown takes longer
- Exits with code 1

**Location:** `src/server.js` (lines 46-66)

---

**Worker:**

**Signals handled:** SIGTERM, SIGINT

**Shutdown sequence:**
1. Stop accepting new jobs
2. Wait for active job to complete
3. Close Redis connection
4. Close MongoDB connection
5. Exit with code 0

**No timeout:** Waits indefinitely for active job

**Location:** `src/infrastructure/queue/worker.js`

---

## Port Configuration

**HTTP Server:**
- Environment variable: `PORT`
- Default: 3000
- Configurable per deployment

**Worker:**
- No port (background process)
- Does not bind to network port

---

## Deployment Platforms

**Render (documented):**
- Web Service for HTTP server
- Background Worker for worker process
- Separate services, separate scaling
- Health check: `/healthz`

**Configuration visible in:**
- `docs/auto-links/phase-4/`
- `docs/auto-links/phase-5/`

**Other platforms:**
- No platform-specific code
- Standard Node.js application
- Requires MongoDB and Redis

---

## Scaling Considerations

**HTTP Server:**
- Stateless (can run multiple instances)
- Socket.IO uses Redis adapter (not implemented)
- Session affinity not required for REST API
- Session affinity may be needed for Socket.IO

**Worker:**
- Can run multiple instances
- BullMQ handles job distribution
- Concurrency: 1 per worker (configured)
- Horizontal scaling supported

**Database:**
- MongoDB connection per process
- Connection pooling handled by Mongoose
- No application-level connection sharing

**Redis:**
- Redis connection per process
- No connection pooling in application
- Pub/sub subscriptions per process

---

## Environment Variable Loading

**Method:** `dotenv` package

**File:** `.env` at project root

**Loading:** Automatic at startup

**Validation:** `envalid` package

**Fail-fast:** Exits if validation fails

**No runtime reload:** Changes require restart

See Topic 4 (Environment Configuration) for complete details.

---

## Background Jobs

**No-answer check job:**
- Runs every 15 minutes (configurable)
- Checks for conversations without agent response
- Sends reminder to agents
- Started automatically with HTTP server

**Location:** `src/jobs/noAnswerJob.js`

**Configuration:** `NO_ANSWER_CHECK_INTERVAL_MINUTES`

**No other scheduled jobs:** Only this one background job

---

## Feature Flags

**AUTO_LINKS_ASYNC_ENABLED:**
- Controls async vs sync auto-links processing
- Environment-specific (`_DEV` or `_PROD`)
- Default: false (sync mode)
- Worker only runs if enabled

**No other feature flags:** Only this one flag

See Topic 4 (Environment Configuration) for feature flag details.

---

## Deployment Differences

**Local development:**
- Single process (HTTP server only)
- Worker optional
- Uses local MongoDB and Redis
- SAFE_SEND enabled

**Staging:**
- Not explicitly configured in code
- Would use same pattern as production
- Separate database and Redis instances

**Production:**
- Two processes (HTTP server + worker)
- Separate Render services
- Production MongoDB and Redis
- SAFE_SEND disabled

---

## Cold Start Behavior

**HTTP Server:**
- MongoDB connection established at startup
- Redis connection established at startup
- First request not delayed by connection setup

**Worker:**
- MongoDB connection established at startup
- Redis connection established at startup
- BullMQ worker ready before processing jobs

**No lazy initialization:** All connections eager

---

## Hot Reload

**Not supported:**
- No automatic code reload
- No configuration reload
- Changes require process restart

**Development:**
- Use `npm run dev` for auto-restart on file changes
- Uses Node.js `--watch` flag

---

## Deployment Checklist

See `pre-production-checklist.md` for complete checklist.

---

## Monitoring Hooks

**No built-in monitoring:**
- No metrics export
- No tracing instrumentation
- No APM integration

**Monitoring via:**
- Health endpoints (`/health`, `/healthz`)
- Log aggregation
- Platform monitoring (Render, etc.)

---

## Restart Behavior

**HTTP Server:**
- Restarts cleanly
- No state persisted between restarts
- Socket.IO connections dropped
- Clients reconnect automatically

**Worker:**
- Restarts cleanly
- Active job may be retried
- BullMQ handles job recovery
- No state lost

---

## Deployment Artifacts

**No build step:**
- JavaScript files used directly
- No compilation
- No bundling

**Dependencies:**
- Installed via `npm install`
- `node_modules/` not committed
- Installed at deployment time

**Configuration:**
- Environment variables only
- No configuration files deployed
- `.env` file not committed (local only)

