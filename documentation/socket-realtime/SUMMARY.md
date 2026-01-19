# Socket.IO Realtime — Summary

---

## What This Topic Covers

Real-time bidirectional communication architecture using Socket.IO, enabling instant updates between backend and agent dashboard without polling.

**Scope:** WebSocket server initialization, authentication, room management, event emission patterns, worker-to-dashboard event propagation via Redis Pub/Sub.

---

## Files in This Topic

1. **`overview.md`** — Purpose, architecture, lifecycle, CORS configuration
2. **`authentication.md`** — JWT-based Socket.IO authentication, connection handshake
3. **`rooms-and-namespaces.md`** — Room structure, membership, broadcasting patterns
4. **`events.md`** — Server-to-client and client-to-server events, payloads, emission locations
5. **`http-socket-interaction.md`** — How HTTP controllers emit Socket.IO events
6. **`worker-realtime-flow.md`** — Worker → Redis Pub/Sub → Subscriber → Socket.IO chain
7. **`troubleshooting.md`** — Common production issues, diagnostic procedures, recovery steps
8. **`notes.md`** — Non-obvious behavior, invariants, security considerations, open questions

---

## Architecture Overview

### Components

**Socket.IO Server:**
- Runs on same HTTP server as REST API
- Initialized before HTTP server starts listening
- Stored in Express app: `app.set('io', io)`

**Authentication:**
- JWT token required in connection handshake
- Same verification as REST API (`verifyToken()` from `jwt.js`)
- Agent loaded from database, `isActive` checked
- Connection rejected if auth fails

**Rooms:**
- `'agents'` — All authenticated agents (auto-join on connect)
- `'conversation:<id>'` — Per-conversation rooms (prepared but unused)

---

## Event Flow Paths

### Path 1: HTTP Controller → Socket.IO

**Sequence:**
1. Agent action via REST API (send reply, close, assign)
2. Controller updates database
3. Controller retrieves `io` from `req.app.get('io')`
4. Controller emits event: `io.to('agents').emit('eventName', payload)`
5. All connected agents receive update

**Examples:**
- Send reply → `message:new` + `conversation:updated`
- Close conversation → `conversation:updated`
- Assign conversation → `conversation:updated`
- Update workflow status → `conversation:updated`

### Path 2: Worker → Redis → Subscriber → Socket.IO

**Sequence:**
1. Worker completes async job (auto-links search)
2. Worker publishes event to Redis Pub/Sub channel `'domain:events'`
3. HTTP server's domain event subscriber receives message
4. Subscriber parses event and emits Socket.IO event
5. All connected agents receive update

**Purpose:** Decouple worker from HTTP server (separate processes)

**Reliability:** Best-effort (ephemeral, no persistence)

---

## Server-to-Client Events

**Event types:**
- `conversation:new` — New conversation created (handoff)
- `conversation:updated` — Conversation state changed
- `message:new` — New message created
- `conversation:n8n_results` — Auto-links results available
- `preHandoffResult` — Legacy name for auto-links results

**All broadcast to:** `'agents'` room (all authenticated agents)

**Payload pattern:**
```javascript
{
  conversation: { /* full conversation object */ },
  meta: { requestId: 'optional-correlation-id' }
}
```

---

## Client-to-Server Events

**Event types:**
- `agent:join` — Agent identifies self (no-op, acknowledged)
- `agent:subscribeConversation` — Subscribe to conversation room
- `agent:unsubscribeConversation` — Unsubscribe from conversation room

**Current usage:** Subscribe/unsubscribe implemented but conversation rooms not used for emissions

---

## Domain Event Subscriber

**Purpose:** Bridge worker process and Socket.IO via Redis Pub/Sub

**Startup:**
1. Create dedicated Redis client for Pub/Sub
2. Subscribe to `'domain:events'` channel
3. Store Socket.IO instance reference
4. Register message handler

**Operation:**
- Receives events from workers
- Validates event payload
- Routes to event-type handler
- Emits Socket.IO event to agents

**Shutdown:**
- Unsubscribe from channel
- Close Redis connection
- Graceful within 10-second timeout

---

## Observed Behavior

**Authentication:**
- Token checked only during handshake, not per-event
- Expired token doesn't disconnect active socket
- Agent deactivation during session doesn't disconnect

**Room membership:**
- All agents auto-join `'agents'` room on connect
- Conversation rooms prepared but emissions don't use them
- All events broadcast to all agents

**Event emission:**
- HTTP controllers: Direct via `req.app.get('io')`
- Workers: Indirect via Redis Pub/Sub
- Fire-and-forget (no retry, no guarantee)
- Emitted after database write, before HTTP response

**Reliability:**
- Socket.IO buffers events during brief disconnections
- Redis Pub/Sub is ephemeral (no persistence)
- If subscriber not listening, worker events lost
- No deduplication (same event can be emitted multiple times)

**Data freshness:**
- Conversations re-queried after save for emissions
- Full objects with populated relationships sent
- No filtering by agent role or permissions

**Subscriber behavior:**
- Processes messages sequentially (not parallel)
- Automatic reconnection if Redis connection drops
- Emits to all sockets (not to `'agents'` room, inconsistent)

---

## Common Issues

**Socket connected but no updates:**
- Socket.IO instance not stored in Express
- Agent not in `'agents'` room
- Events emitted to wrong room
- Frontend not listening to correct event names

**Authentication failures:**
- Token not sent in `auth` object
- Token expired
- CORS rejection (origin not in allowlist)
- Agent inactive in database

**Worker events not delivering:**
- Worker can't connect to Redis
- HTTP server subscriber not running
- Subscriber Redis connection lost
- No subscribers listening (count = 0)

---

## Scaling Considerations

**Single server:** Current design assumes single HTTP server instance

**Multiple servers (not configured):**
- Each server's Socket.IO independent
- Requires Socket.IO Redis adapter for room synchronization
- Domain event subscriber works (each server subscribes to Redis)

---

## Invariants Developers Must Not Break

1. **Socket.IO initialization before subscriber start:** Subscriber receives `io` instance as parameter
2. **All authenticated sockets in `'agents'` room:** All emissions assume this
3. **Redis Pub/Sub is ephemeral:** Dashboard must load initial state from REST API
4. **Event emission doesn't block HTTP response:** Fire-and-forget pattern
5. **Same CORS config for REST and Socket.IO:** Single source of truth

---

## Out of Scope

The following are documented in other topics:

- Agent authentication (JWT generation, password hashing) — Topic 8
- HTTP API endpoints and controllers — Topic 8
- Worker process architecture and job processing — Topic 10
- Redis configuration and connection management — Topic 4
- Environment variables and CORS setup — Topic 4
- Conversation and Message models — Topic 12

---

## Related Topics

- **Topic 3** — Runtime & Entry Points (Socket.IO initialization order)
- **Topic 4** — Environment Configuration (CORS, Redis URL)
- **Topic 8** — Agent API (JWT authentication, controller actions)
- **Topic 10** — Async Jobs & Auto-links (Worker publishing events)
- **Topic 12** — Data Models (Conversation, ConversationMessage)

