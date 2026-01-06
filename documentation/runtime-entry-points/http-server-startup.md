# Runtime & Entry Points — HTTP Server Startup

**Last Updated:** January 2, 2026

---

## Entry Point

**File:** `src/server.js`  
**Command:** `npm start` (executes `node src/server.js` per package.json line 8)  
**Package.json:** `"main": "src/server.js"` (line 5)

---

## Startup Sequence

The HTTP server initializes in this exact order:

### 1. Environment Configuration
**File:** `src/config/runtimeEnv.js`  
**Import:** Happens automatically when `server.js` imports config

**What Happens:**
- Loads `.env` file via `dotenv`
- Validates required environment variables via `envalid`
- Enforces `APP_ENV` presence (development | production)
- Sets runtime guards (SAFE_SEND mode, etc.)

**On Failure:**
- Process exits with code 1
- Logs missing variables

See Topic 4 (Environment Configuration) for variable details.

---

### 2. Boot Banner
**Function:** `logBootBanner()` from `config/runtimeEnv.js`

**What Happens:**
- Logs ASCII art banner with environment info
- Shows `APP_ENV`, `NODE_ENV`, messaging provider
- No secrets logged (safe for logs)

**Example Output:**
```
╔══════════════════════════════════════════════════════════════════╗
║                   CHATBOT PART SCANNER API                        ║
╟──────────────────────────────────────────────────────────────────╢
║  AppEnv:       development                                        ║
║  NodeEnv:      development                                        ║
║  ...
```

---

### 3. MongoDB Connection
**Function:** `connectToMongoDB()` from `src/db/mongo.js`

**What Happens:**
- Connects to MongoDB via Mongoose
- Uses `MONGODB_URI_DEV` or `MONGODB_URI_PROD` based on `APP_ENV`
- Sets connection timeouts (5s server selection, 45s socket)
- Registers error and disconnect event handlers

**Logging:**
```
✅ MongoDB connected successfully
📊 Database: chatbot_partscanner_dev
```

**On Failure:**
- Logs error message: `❌ Failed to connect to MongoDB`
- Suggests checking `MONGODB_URI` in `.env`
- **Process exits with code 1** (fail-fast)

**Code Path:** Database connection established before routes/services access models.

---

### 4. Express App Import
**File:** `src/app.js`  
**Import:** `import app from './app.js'`

**What Happens When `app.js` is Imported:**

#### Trust Proxy Configuration
```javascript
app.set('trust proxy', 1);
```
Must run before rate limiting. Enables correct `req.ip` behind reverse proxy (Render, etc.).

#### CORS Middleware
Applied before all routes. Allows agent dashboard to communicate with API.

#### Studio Routes (Critical Order)
Mounted **before** global body parsers:
```javascript
app.use(mountPath('/studio'), studioRoutes);
```

**Code Comment (app.js line 58-66):** "Twilio Studio sometimes sends malformed JSON (raw newlines in body field). If express.json() runs first, it throws 'SyntaxError: Bad control character'... By mounting Studio routes here, BEFORE express.json(), requests to /studio/bot-webhook bypass the global JSON parser."

#### Global Body Parsers
```javascript
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
```
Applied **after** Studio routes, so they don't affect `/studio/*`.

#### Health Endpoints
- `GET /health` — Basic health check (always at root)
- `GET /healthz` — Comprehensive check with MongoDB and Redis connectivity
- `GET /health/env` — Environment summary (dev only)

#### Application Routes
All routes mounted with optional `API_BASE_PATH` prefix:
- `/whatsapp` — WhatsApp webhook
- `/webhooks/twilio/whatsapp` — Alias for Twilio
- `/studio` — Twilio Studio webhook
- `/auth` — Agent authentication
- `/agent` — Agent dashboard API
- `/admin/part-requests` — Admin part request management
- `/admin/reports` — Admin reports
- `/api/human` — Human agent replies
- `/debug` — Debug endpoints (dev only)

#### Error Handlers
- 404 handler for unknown routes
- 500 handler for unhandled errors

**Side Effects:** All route modules and middleware loaded into memory. No connections established during import.

---

### 5. HTTP Server Creation
**Code:**
```javascript
const httpServer = http.createServer(app);
```

**What Happens:**
- Creates Node.js HTTP server wrapping Express app
- Does NOT start listening yet
- Required for Socket.IO attachment

**Code Path:** Socket.IO attaches to raw HTTP server instance.

---

### 6. Socket.IO Initialization
**Function:** `initializeSocketIO(httpServer)` from `src/services/socket.service.js`

**What Happens:**
- Attaches Socket.IO to HTTP server
- Configures CORS for agent dashboard
- Sets up connection handlers (authentication via JWT)
- Returns `io` instance

**Result:**
```javascript
app.set('io', io);
```
Socket.IO instance stored on Express app for use by routes.

**Code Path:** Socket.IO attaches before `httpServer.listen()` is called.

---

### 7. Domain Event Subscriber
**Function:** `startDomainEventSubscriber({ io })` from `src/infrastructure/events/subscriber.js`

**What Happens:**
- Connects to Redis pub/sub
- Subscribes to domain events
- Forwards events to Socket.IO for real-time dashboard updates

**Code Path:** Subscriber receives `io` instance as parameter: `startDomainEventSubscriber({ io })`

**Note:** Worker publishes events, HTTP server subscribes and broadcasts to agents.

---

### 8. Background Jobs
**Function:** `startNoAnswerJob()` from `src/jobs/noAnswerJob.js`

**What Happens:**
- Starts interval-based job checking for unanswered conversations
- Runs every N minutes (configurable via env)
- **Not** queue-based (runs in HTTP process)

**Code Path:** Job requires MongoDB connection and models to query conversations.

---

### 9. HTTP Server Listen
**Code:**
```javascript
const server = httpServer.listen(config.port, () => {
  console.log('✅ Server started successfully!');
  // ...
});
```

**What Happens:**
- HTTP server binds to port from `PORT` env variable
- Server starts accepting connections
- Success banner logged with:
  - Port number
  - AppEnv and NodeEnv
  - Health check URL
  - Socket.IO status
  - No-answer job interval

**On Failure:**
- Port already in use → throws `EADDRINUSE` error
- Process exits via try/catch wrapper

---

## Graceful Shutdown

**Registered Signals:**
```javascript
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
```

**Shutdown Sequence:**
1. Log shutdown signal received
2. Stop background jobs (`stopNoAnswerJob()`)
3. Stop domain event subscriber (`stopDomainEventSubscriber()`)
4. Close HTTP server (`server.close()`)
5. Exit with code 0

**Timeout:** 10 seconds
- If shutdown takes longer, force exit with code 1

**Current Behavior:** Process completes shutdown sequence before exiting.

---

## Error Handlers

### Unhandled Rejection
```javascript
process.on('unhandledRejection', (reason, promise) => {
  console.error('❌ Unhandled Rejection at:', promise, 'reason:', reason);
});
```
Logs unhandled promise rejections but does NOT exit.

### Uncaught Exception
```javascript
process.on('uncaughtException', (error) => {
  console.error('❌ Uncaught Exception:', error);
  process.exit(1);
});
```
Exits immediately with code 1.

**Current Behavior:** Uncaught exceptions cause immediate exit with code 1.

---

## Startup Failure Handling

**Try/Catch Wrapper:**
```javascript
startServer().catch((error) => {
  console.error('❌ Failed to start server:', error);
  process.exit(1);
});
```

**Any error in startup sequence:**
- Logged with error message
- Process exits with code 1
- No partial startup (all-or-nothing)

**Common Failures:**
- MongoDB connection timeout
- Port already in use
- Missing environment variables
- Redis connection failure (event subscriber)

---

## What Happens Next

Once server is listening:
1. Webhooks can send requests → routed to controllers
2. Agent dashboard can connect via Socket.IO
3. Background jobs run on schedule
4. Domain events flow from worker → HTTP server → agents

See Topic 5 (Webhooks & Inbound Flow) for request handling.

---

## Health Checks

### Basic Health Check
**Endpoint:** `GET /health`

**Always Returns 200:**
```json
{
  "status": "healthy",
  "timestamp": "2026-01-02T...",
  "service": "chatbot-partscanner",
  "version": "1.0.0",
  "apiBasePath": "/"
}
```

**Usage:** Liveness probe

### Comprehensive Health Check
**Endpoint:** `GET /healthz`

**Tests Connectivity:**
- Process status (always ok)
- MongoDB ping
- Redis ping

**Returns 200 if all healthy, 503 if any fail:**
```json
{
  "status": "healthy|unhealthy",
  "checks": {
    "process": "ok",
    "mongodb": "ok|error: ...",
    "redis": "ok|error: ..."
  }
}
```

**Usage:** Readiness probe

### Environment Summary
**Endpoint:** `GET /health/env`

**Dev Only** (403 in production)

**Returns:**
- Environment metadata
- No secrets
- Configuration summary

**Usage:** Environment verification in development

---

## Logging During Boot

**Emoji Conventions:**
- 🚀 Starting
- ✅ Success
- ❌ Error/failure
- 📡 Port/network
- 🌍 Environment
- 🔧 Configuration
- 🔗 URLs
- 🔌 Socket.IO
- ⏰ Background jobs
- 🤖 Ready message

**Example Boot Log:**
```
🚀 Starting Chatbot Part Scanner Server...

[Boot banner with config]

✅ MongoDB connected successfully
📊 Database: chatbot_partscanner_dev

✅ Server started successfully!
📡 Port: 3000
🌍 AppEnv: development
🔧 NodeEnv: development
🔗 Health check: http://localhost:3000/health
🔍 Env summary: http://localhost:3000/health/env
🔌 Socket.IO ready for agent connections
⏰ No-answer job running (every 15 min)

🤖 Chatbot Part Scanner is ready!
```

