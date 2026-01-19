# Operations & Troubleshooting — Logging

---

## Logging Approach

**No external logging library:**
- Uses `console.log`, `console.error`, `console.warn`
- Writes to stdout/stderr
- No file-based logging in application code

**Log aggregation:**
- Handled by deployment platform (Render, Docker, etc.)
- Application only writes to console

---

## Emoji Conventions

**Visual prefixes for log scanning:**

| Emoji | Meaning | Usage |
|-------|---------|-------|
| 🚀 | Starting | Process initialization |
| ✅ | Success | Successful operations |
| ❌ | Error/Failure | Errors, failures, exceptions |
| ⚠️  | Warning | Non-fatal issues, degraded state |
| 📝 | Info/Debug | General information, debug output |
| 📡 | Network/Port | Server listening, port binding |
| 🌍 | Environment | Environment configuration |
| 🔧 | Configuration | Config values, settings |
| 🔗 | URLs | Endpoint URLs, links |
| 🔌 | Socket.IO | WebSocket connections, events |
| ⏰ | Scheduled Jobs | Background job execution |
| 🤖 | Ready | System ready message |
| 🔄 | Processing | Active job processing |
| 📨 | Webhook | Incoming webhook requests |
| 💬 | Message | Message content, text |
| 🚗 | Vehicle | Vehicle-related operations |
| 🔍 | Search/Debug | Detailed debugging, inspection |
| 📊 | Database | Database operations, stats |

**Consistency:**
- Used throughout codebase
- Makes logs scannable
- No formal standard documented

---

## Log Structure Patterns

### HTTP Server Boot

**Pattern:**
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

**Location:** `src/server.js`

---

### Worker Boot

**Pattern:**
```
[WORKER] 🚀 Starting Auto-Links Worker...
[WORKER]    Environment: production
[WORKER]    Feature Flag: AUTO_LINKS_ASYNC_ENABLED_PROD=true
[WORKER]    MongoDB URI: ***configured***
[WORKER]    Redis URL: redis://...

[WORKER] ✅ MongoDB connected
[WORKER]    Database: chatbot_partscanner_prod

[WORKER] ✅ Worker ready - listening for jobs...

🔍 HEALTH CHECK SUMMARY:
   Environment:      production
   MongoDB:          ✅ Connected
   Redis:            ✅ Connected
   Queue:            ✅ Subscribed

[WORKER] 🤖 Auto-Links Worker is ready!
```

**Location:** `src/infrastructure/queue/worker.js`

---

### Webhook Requests

**Pattern:**
```
[StudioWebhook][rid:abc123] 📨 Extracted - From: "972501234567", Body: "שלום..."
[StudioWebhook][rid:abc123] 📨 User: 972501234567
[StudioWebhook][rid:abc123] 💬 Message text (15 chars): "שלום"
[StudioWebhook][rid:abc123] 🔀 Flow SID: FWxxx
[StudioWebhook][rid:abc123] 📍 Execution SID: FNxxx
```

**Location:** `src/controllers/studio.controller.js`

**Request ID:** Short ID (`rid:abc123`) for request correlation

---

### Job Processing

**Pattern:**
```
[WORKER] 🔄 Job active: 123
[WORKER] 🔄 Processing job: 507f1f77bcf86cd799439011
[WORKER]    User: 972501234567
[WORKER]    Part: "בלם קדמי"
[WORKER] ✅ Job completed: 123
[WORKER]    Result: {"status":"links_found","count":3}
```

**Location:** `src/infrastructure/queue/worker.js`, `src/infrastructure/queue/workerProcessor.js`

---

### Socket.IO Events

**Pattern:**
```
[SOCKET] ✅ Agent connected: 507f191e810c19729de860ea
[SOCKET]    Rooms: agent_507f191e810c19729de860ea
[EVENTS] ✅ Event published: new_message
[EVENTS]    Channel: domain-events
[EVENTS]    Rooms: conversation_507f1f77bcf86cd799439011
```

**Location:** `src/services/socket.service.js`, `src/infrastructure/events/publisher.js`

---

### Error Logging

**Pattern:**
```
❌ [Component] Error description
❌ [Component]    Details: specific error message
❌ [Component]    Context: additional context
```

**Example:**
```
❌ [WORKER] Job failed: 123
❌ [WORKER]    Error: n8n request timeout
❌ [WORKER]    Attempts: 2 of 3
```

---

## Structured Logging

### Messaging Events

**Format:** JSON structured logs

**Pattern:**
```javascript
{
  "ts": "2026-01-06T10:30:00.000Z",
  "env": "production",
  "provider": "meta",
  "phoneId": "***1234",
  "recipient": "***4567",
  "messageKey": "welcome",
  "safeSend": "off",
  "allowed": true,
  "reason": "production mode",
  "success": true
}
```

**Location:** `src/config/runtimeEnv.js` (`logMessagingSend`)

**When logged:**
- Debug level: All sends
- Non-debug: Failures only

---

### Translation Events

**Format:** JSON structured logs

**Pattern:**
```javascript
{
  "action": "translate",
  "source": "he",
  "target": "en",
  "text": "בלם קדמי",
  "result": "front brake",
  "provider": "google",
  "cached": false,
  "durationMs": 245
}
```

**Location:** `src/reports/i18n/providers/google.js`

**When logged:**
- Debug level: All translations
- Non-debug: Errors and retries only

---

## Log Levels

**Environment variable:** `LOG_LEVEL`

**Values:**
- `debug` — Verbose logging (all operations)
- `info` — Standard logging (default)
- Not formally implemented across all components

**Components respecting LOG_LEVEL:**
- Messaging guard service
- Translation service
- Some structured logging

**Most logging:** Always emitted regardless of level

---

## Component-Specific Prefixes

**Prefixes used:**

| Prefix | Component | File |
|--------|-----------|------|
| `[WORKER]` | Worker process | `worker.js`, `workerProcessor.js` |
| `[QUEUE]` | Queue operations | `enqueueService.js`, `autoLinksQueue.js` |
| `[SOCKET]` | Socket.IO | `socket.service.js` |
| `[EVENTS]` | Domain events | `publisher.js`, `subscriber.js` |
| `[StudioWebhook]` | Studio webhook | `studio.controller.js` |
| `[PreHandoff]` | Pre-handoff automation | `preHandoff.service.js` |
| `[MSG]` | Messaging | `runtimeEnv.js` |
| `[PlateDebug]` | Plate extraction | `studio.conversation.service.js` |
| `[Bot]` | Bot service | `bot.service.js` |
| `[Handoff]` | Handoff service | `human.handoff.service.js` |

**No consistent prefix standard:** Different components use different formats

---

## Request Correlation

**Request ID:**
- Generated for webhook requests
- Passed through processing chain
- Logged as `[rid:abc123]`

**Format:** Short ID (6-8 characters)

**Usage:**
- Studio webhook controller
- Pre-handoff service
- Allows tracing single request through logs

**Not universal:** Not all components use request IDs

---

## Boot Banner

**Logged at startup:**
- Environment configuration
- Provider selection
- Feature flags
- Database names
- No secrets logged

**Location:** `src/config/runtimeEnv.js` (`logBootBanner`)

**Example:**
```
╔══════════════════════════════════════════════════════════════════╗
║                   CHATBOT PART SCANNER                            ║
║                    BOOT CONFIGURATION                             ║
╚══════════════════════════════════════════════════════════════════╝

Environment:           development
Node Environment:      development
Messaging Provider:    meta
Database:              chatbot_partscanner_dev
SAFE_SEND:             ON (3 numbers in allowlist)
Auto-Links Async:      ENABLED
```

---

## Graceful Shutdown Logging

**Pattern:**
```
⚠️  Received SIGTERM, starting graceful shutdown...
✅ Domain event subscriber stopped
🔌 HTTP server closed
```

**Timeout:**
```
❌ Forced shutdown after timeout
```

**Location:** `src/server.js`, `src/infrastructure/queue/worker.js`

---

## Debugging Patterns

**Verbose debugging:**
- Plate extraction: `[PlateDebug]` prefix with step-by-step logging
- Pre-handoff: Normalized payload logged
- Studio webhook: Message content logged (truncated)

**Debug mode:**
- Set `LOG_LEVEL=debug`
- More verbose output in some components
- Not consistently implemented

---

## Log Aggregation

**Application responsibility:**
- Write to stdout/stderr only
- No log rotation
- No log file management

**Platform responsibility:**
- Log collection (Render, Docker, etc.)
- Log storage
- Log retention
- Log search

---

## Limitations

**No structured logging library:**
- Inconsistent formats
- No log levels enforcement
- No automatic context injection

**No log sampling:**
- All logs emitted
- No rate limiting on log output

**No correlation IDs:**
- Request IDs used in some places
- Not universal across all components

**No centralized logging config:**
- Each component logs independently
- No single place to configure logging behavior

