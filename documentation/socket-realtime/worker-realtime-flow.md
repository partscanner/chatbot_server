# Socket.IO Realtime — Worker → Realtime Flow

**Last Updated:** January 5, 2026

---

## The Problem

Worker process runs async jobs (auto-links search, Part Scanner API calls).

**Challenge:** Worker has no direct access to Socket.IO instance (separate process)

**Solution:** Redis Pub/Sub as message broker between worker and HTTP server

---

## Architecture

```
┌──────────────────┐
│ Worker Process   │
│                  │
│ 1. Job completes │
│ 2. Publish event │
│    to Redis      │
└────────┬─────────┘
         │
         │ Redis Pub/Sub
         │ Channel: 'domain:events'
         ↓
┌────────────────────────────┐
│ HTTP Server Process        │
│                            │
│  Domain Event Subscriber   │
│  3. Receives Redis message │
│  4. Emits Socket.IO event  │
│     io.to('agents').emit() │
└────────────────────────────┘
         │
         │ WebSocket
         ↓
┌────────────────┐
│ Agent Browser  │
│ 5. Receives    │
│    update      │
└────────────────┘
```

---

## Step-by-Step Flow

### 1. Worker Publishes Event

**Worker code pattern:**
```javascript
import { publishEvent } from '../infrastructure/events/publisher.js';
import { createConversationUpdatedEvent, CONVERSATION_UPDATED } from '../infrastructure/events/eventTypes.js';

// After job completion:
const event = createConversationUpdatedEvent({
  conversationId: conversation._id.toString(),
  userId: user._id.toString(),
  jobId: job.id,
  preHandoffResult: {
    status: 'success_with_results',
    results: [/* search results */],
    errorCode: null
  }
});

await publishEvent(event);
```

**Function:** `src/infrastructure/events/publisher.js` lines 27-81

**What happens:**
1. Validate event payload structure
2. Serialize event to JSON
3. Call `redis.publish(DOMAIN_EVENTS_CHANNEL, payload)`
4. Returns `{ success: true, subscriberCount: N }`

**Redis command:** `PUBLISH domain:events <json-payload>`

### 2. Redis Delivers Message

**Redis Pub/Sub behavior:**
- Ephemeral (no persistence)
- Best-effort delivery
- Delivers to all active subscribers on channel
- Returns count of subscribers that received message

**If `subscriberCount = 0`:**
- Warning logged: `"No subscribers listening (event will be lost)"`
- Event discarded by Redis
- No retry

### 3. HTTP Server Subscribes

**Startup sequence:** (Topic 3)
1. HTTP server initializes Socket.IO
2. Domain event subscriber starts: `startDomainEventSubscriber({ io })`
3. Subscriber creates dedicated Redis client for Pub/Sub
4. Subscribes to `'domain:events'` channel
5. Registers message handler

**Code:** `src/infrastructure/events/subscriber.js` lines 34-123

**Redis command:** `SUBSCRIBE domain:events`

### 4. Subscriber Receives Message

**Handler:** `src/infrastructure/events/subscriber.js` lines 131-166

**Sequence:**
1. Redis delivers message to subscriber client
2. Parse JSON payload
3. Validate event structure
4. Log event details
5. Route to event-type-specific handler

**Code:**
```javascript
subscriberClient.on('message', async (channel, message) => {
  const event = JSON.parse(message);
  
  switch (event.eventType) {
    case CONVERSATION_UPDATED:
      await handleConversationUpdated(event);
      break;
  }
});
```

### 5. Subscriber Emits Socket.IO Event

**Handler:** `src/infrastructure/events/subscriber.js` lines 175-201

**Code:**
```javascript
async function handleConversationUpdated(event) {
  const socketEventName = 'preHandoffResult';
  const socketPayload = {
    conversationId: event.conversationId,
    ...event.data.preHandoff
  };
  
  ioInstance.emit(socketEventName, socketPayload);
}
```

**Current behavior:** Emits to all sockets (not to specific room)

**Note:** Different from HTTP controller pattern (`io.to('agents').emit(...)`)

### 6. Agent Dashboard Receives Update

WebSocket delivers event to connected browsers

Dashboard processes event and updates UI

---

## Event Payload Contract

**Domain event structure:** (Defined in `src/infrastructure/events/eventTypes.js`)

```javascript
{
  eventType: 'conversation:updated',      // Required: event type constant
  conversationId: '676f1234...',          // Required: conversation ID
  userId: '676f5678...',                  // Optional: user ID
  jobId: 'autolinks:abc123',              // Optional: BullMQ job ID
  timestamp: 1703712000000,               // Required: Unix timestamp (ms)
  data: {                                 // Required: event-specific data
    status: 'success_with_results',
    resultsCount: 3,
    preHandoff: {
      status: 'success_with_results',
      results: [/* array */],
      errorCode: null
    }
  }
}
```

**Validation:** `validateEventPayload()` function checks required fields

**If invalid:** Event logged and discarded (not emitted to Socket.IO)

---

## Redis Pub/Sub vs Queue

**Why Pub/Sub (not BullMQ):**
- Lightweight, no job persistence
- Real-time delivery (no queue delay)
- One-to-many broadcast (multiple HTTP servers could subscribe)
- Fire-and-forget (no job completion tracking needed)

**Pub/Sub characteristics:**
- Ephemeral: Messages not persisted
- No acknowledgment: Subscriber can't confirm receipt
- No retry: Lost messages are lost forever
- No ordering guarantee across publishers

**BullMQ characteristics:** (Used for async jobs, not events)
- Persistent: Jobs stored in Redis
- Acknowledgment: Worker confirms completion
- Retry: Failed jobs retried automatically
- FIFO within priority

---

## Failure Scenarios

### Subscriber Not Running

**Scenario:** HTTP server not started or subscriber crashed

**Behavior:**
- Worker publishes event to Redis
- Redis reports `subscriberCount = 0`
- Worker logs warning: `"No subscribers listening (event will be lost)"`
- Event discarded

**Recovery:** None. Event lost, agents never receive update.

**Mitigation:** Ensure HTTP server running before workers start jobs

### Subscriber Crashes During Processing

**Scenario:** Subscriber receives message, crashes before emitting Socket.IO event

**Behavior:**
- Redis delivered message successfully
- Subscriber acknowledgment not required (Pub/Sub doesn't track)
- Socket.IO event never emitted

**Recovery:** None. Event lost, agents never receive update.

**Mitigation:** None currently implemented (no at-least-once delivery guarantee)

### Socket.IO Emission Fails

**Scenario:** Subscriber tries to emit, Socket.IO throws error

**Behavior:**
- Error caught and logged: `"Failed to emit Socket.IO event"`
- No retry
- Agent dashboards not updated

**Recovery:** None. Event lost.

**Mitigation:** Agents must refresh via REST API to see updates

### Redis Connection Lost

**Scenario:** Subscriber's Redis connection drops

**Behavior:**
- Subscriber automatically reconnects (ioredis retry strategy)
- Subscription restored on reconnect
- Events published during disconnection are lost

**Logging:**
```
[SUBSCRIBER] 🔌 Redis connection closed
[SUBSCRIBER] 🔄 Reconnecting to Redis...
[SUBSCRIBER] ✅ Connected to Redis
[SUBSCRIBER] ✅ Subscribed to channel
```

---

## Reliability Guarantees

**What worker knows:**
- Whether publish succeeded
- How many subscribers received message

**What worker doesn't know:**
- Whether subscriber processed message successfully
- Whether Socket.IO emission succeeded
- Whether any agents were connected

**What subscriber knows:**
- That it received a message
- Whether it emitted Socket.IO event

**What subscriber doesn't know:**
- Whether any agents received Socket.IO event
- Whether agents processed event successfully

**Overall guarantee:** None. Best-effort delivery with multiple failure points.

---

## Performance Characteristics

**Redis Pub/Sub:**
- Sub-millisecond delivery (local Redis)
- Network latency if Redis remote
- No queuing delay (immediate delivery)

**Event sizes:**
- Typical: 500-2000 bytes (JSON serialized)
- Auto-links results: Can be larger (multiple search results)
- Redis Pub/Sub: No hard size limit, but large messages impact performance

**Logging observed:**
```
[EVENTS] ✅ Event published (5ms)
[EVENTS]    Subscribers notified: 1
[EVENTS]    Payload size: 1243 bytes

[SUBSCRIBER] 📨 Message received
[SUBSCRIBER]    Size: 1243 bytes
```

---

## Subscriber Lifecycle

**Startup:**
1. HTTP server calls `startDomainEventSubscriber({ io })`
2. Create dedicated Redis client (separate from main Redis client)
3. Subscribe to `'domain:events'` channel
4. Store `io` instance for handlers
5. Ready to receive messages

**Running:**
- Automatically reconnects if Redis connection drops
- Processes messages as they arrive
- No backpressure handling (messages processed synchronously)

**Shutdown:**
1. Graceful shutdown signal received (SIGTERM/SIGINT)
2. Call `stopDomainEventSubscriber()`
3. Unsubscribe from channel
4. Close Redis connection
5. Clear stored `io` reference

**Code:** `src/infrastructure/events/subscriber.js` lines 211-235

---

## Multiple HTTP Servers (Future)

**Current design:** Single HTTP server with single subscriber

**If scaling to multiple HTTP servers:**
- Each server subscribes independently to `'domain:events'`
- Worker publishes once, all subscribers receive
- Each subscriber emits to its own Socket.IO instance
- Agents connected to different servers all receive updates

**Socket.IO adapter needed:**
- Without adapter: Each server's Socket.IO is independent
- Agent connected to server A doesn't see events from server B's controllers
- Solution: Socket.IO Redis adapter (synchronizes rooms across servers)

**Not currently configured:** System assumes single HTTP server instance

---

## Code Locations

**Worker side:**
- `src/infrastructure/events/publisher.js` — `publishEvent()` function
- `src/infrastructure/events/eventTypes.js` — Event contracts and validation

**HTTP server side:**
- `src/infrastructure/events/subscriber.js` — Subscriber and handlers
- `src/server.js` line 27 — Start subscriber during boot

**Shared:**
- `src/infrastructure/events/eventTypes.js` — Event type constants and contracts

---

## Comparison with HTTP Controller Flow

| Aspect | HTTP Controller → Socket | Worker → Redis → Socket |
|--------|-------------------------|------------------------|
| **Processes** | Single process | Two processes |
| **Coupling** | Direct (same memory) | Decoupled (message broker) |
| **Reliability** | Fire-and-forget (1 hop) | Fire-and-forget (2 hops) |
| **Latency** | Microseconds | Milliseconds |
| **Failure points** | 1 (socket emit) | 3 (publish, deliver, emit) |
| **Scalability** | Tied to HTTP server | Worker and HTTP scale independently |
| **Visibility** | Immediate | Eventual (very fast) |

