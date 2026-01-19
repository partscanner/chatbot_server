# Socket.IO Realtime — Overview

**Last Updated:** January 5, 2026

---

## What Socket.IO Provides

Real-time bidirectional communication between the backend and agent dashboard frontend using WebSocket connections.

**Purpose:** Push conversation updates, new messages, and workflow changes to agents instantly without polling.

---

## Why Real-Time Is Needed

**Agent UX Requirements:**
- Agents see new conversations appear immediately when customers request human help
- Message counters update in real-time as customers reply
- Conversation list updates when other agents assign/close conversations
- Workflow status changes reflect instantly across all connected agents

**Without WebSocket:** Dashboard would need to poll REST API every few seconds, causing:
- Delayed updates (2-5 second lag)
- Unnecessary HTTP requests
- Increased server load
- Poor user experience

---

## System Components

**Socket.IO Server:**
- Runs on same HTTP server as REST API
- Managed by `src/services/socket.service.js`
- Initialized during server startup (before listen)

**Socket.IO Clients:**
- Agent dashboard browsers
- Connect with JWT authentication
- Subscribe to real-time event streams

**Event Sources:**
- HTTP controllers (agent actions: reply, close, assign)
- Worker process (async job completions)
- Background jobs (no-answer detection)

---

## Architecture Pattern

```
┌─────────────────┐
│  Agent Browser  │
│   (Dashboard)   │
└────────┬────────┘
         │ WebSocket
         │ (Socket.IO)
         ↓
┌────────────────────────────┐
│   HTTP Server Process      │
│                            │
│  ┌──────────────────────┐ │
│  │  Socket.IO Server    │ │
│  │  (Express app.io)    │ │
│  └──────────────────────┘ │
│           ↑                │
│           │ emits events   │
│  ┌────────┴─────────┐     │
│  │  HTTP Controllers│     │
│  └──────────────────┘     │
│           ↑                │
│  ┌────────┴─────────┐     │
│  │  Domain Event    │     │
│  │  Subscriber      │     │
│  └──────────────────┘     │
└────────────────────────────┘
         ↑ Redis Pub/Sub
┌────────┴────────┐
│ Worker Process  │
│ (Async Jobs)    │
└─────────────────┘
```

---

## Two Communication Paths

### Path 1: HTTP Controller → Socket.IO

**Sequence:**
1. Agent performs action via REST API (e.g., send reply)
2. Controller updates database
3. Controller retrieves `io` instance from `req.app.get('io')`
4. Controller emits event: `io.to('agents').emit('message:new', ...)`
5. All connected agents receive update instantly

**Examples:**
- Agent sends message → `message:new` event
- Agent closes conversation → `conversation:updated` event
- Agent assigns conversation → `conversation:updated` event

### Path 2: Worker → Redis → Socket.IO

**Sequence:**
1. Worker completes async job (e.g., auto-links search)
2. Worker publishes event to Redis Pub/Sub channel
3. HTTP server's domain event subscriber receives Redis message
4. Subscriber emits Socket.IO event to connected agents
5. Agent dashboard updates with job results

**Purpose:** Decouples worker process from HTTP server (no shared memory, can scale independently).

---

## Socket.IO Server Lifecycle

**Initialization (startup):**
```
1. HTTP server created with Express app
2. Socket.IO attached to HTTP server
3. Authentication middleware registered
4. Connection handlers registered
5. Socket.IO instance stored in Express: app.set('io', io)
6. Domain event subscriber started (receives io instance)
7. HTTP server begins listening
```

**Code:** `src/server.js` lines 18-27

**Shutdown (graceful):**
- Domain event subscriber stops
- HTTP server closes (Socket.IO closes automatically)
- Active WebSocket connections terminated within 10-second timeout

---

## CORS Configuration

**Socket.IO CORS:** Uses same allowed origins as REST API

**Source:** `src/config/cors.js`

**Behavior:**
- `origin`: Array of allowed origins from `ALLOWED_ORIGINS_DEV`/`ALLOWED_ORIGINS_PROD`
- `methods`: `['GET', 'POST']`
- `credentials`: `false` (no cookies)

**If frontend origin not in allowlist:** Socket.IO connection rejected during handshake.

---

## Connection Flow

**Agent dashboard connects:**
1. Browser loads dashboard
2. Dashboard retrieves JWT from login response
3. Dashboard initiates Socket.IO connection with `auth: { token }`
4. Server validates JWT (same validation as REST API)
5. Server loads agent from database
6. Server checks `agent.isActive === true`
7. Connection succeeds, agent joins `'agents'` room
8. Dashboard ready to receive real-time updates

**Connection rejected if:**
- No token provided
- Invalid or expired token
- Agent not found in database
- Agent inactive (`isActive = false`)

---

## Event Model

**Server-to-Client Events:**
- `conversation:new` — New conversation created (handoff)
- `conversation:updated` — Conversation state changed
- `message:new` — New message created
- `conversation:n8n_results` — Auto-links job completed
- `preHandoffResult` — (Legacy event name for auto-links)

**Client-to-Server Events:**
- `agent:join` — Agent identifies self (acknowledged with `agent:joined`)
- `agent:subscribeConversation` — Subscribe to specific conversation updates
- `agent:unsubscribeConversation` — Unsubscribe from conversation

**No business logic in Socket.IO handlers:** Client events only manage room membership. Business logic stays in REST API.

---

## Out of Scope

**Not documented here:**
- Socket.IO client implementation (frontend)
- Message queuing and retry (Socket.IO handles this internally)
- Load balancing multiple HTTP servers with sticky sessions
- Socket.IO adapter configuration

**Covered elsewhere:**
- Agent authentication (JWT) — Topic 8
- HTTP API endpoints — Topic 8
- Worker process architecture — Topic 10
- Redis configuration — Topic 4

