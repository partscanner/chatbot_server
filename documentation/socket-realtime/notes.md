# Socket.IO Realtime — Notes

**Last Updated:** January 5, 2026

---

## Non-Obvious Behavior

### 1. Conversation Rooms Prepared But Unused

**Code:** Subscribe/unsubscribe handlers implemented in `socket.service.js`

**Observation:** All emissions use `io.to('agents')`, never `io.to('conversation:...')`

**Question:** Why implement subscription handlers if rooms never used?

**Possible reasons:**
- Prepared for future optimization (reduce broadcast scope)
- Legacy from earlier design
- Incremental implementation (handlers first, emissions later)

**Impact:** All agents receive all events regardless of conversation subscription

---

### 2. Subscriber Emits Without Room

**HTTP controllers:** `io.to('agents').emit(...)`

**Subscriber:** `ioInstance.emit(...)` (no `.to()` call)

**Code:** `subscriber.js` line 192

**Difference:** Subscriber broadcasts to all sockets in default namespace, not to `'agents'` room

**Result:** Same effect currently (all sockets are agents), but inconsistent pattern

**Question:** Intentional or oversight?

---

### 3. Agent Receives Own Actions

**Pattern:** Agent A sends message → Agent A also receives `message:new` event

**Cause:** Events broadcast to all agents, including sender

**No sender exclusion:** Socket.IO supports `socket.broadcast.to()`, but not used

**Dashboard must handle echoes:** Frontend filters or deduplicates own actions

**Why not exclude sender:**
- Simpler server logic
- Dashboard needs confirmation anyway
- Multiple tabs/devices for same agent would miss updates

---

### 4. Two Different `preHandoff` Event Names

**Worker publishes:** `conversation:updated` with `preHandoff` data

**Subscriber emits:** `preHandoffResult` event (renamed)

**Also emits:** `conversation:n8n_results` (new name)

**Code:** `subscriber.js` line 184, `socket.service.js` line 255

**Question:** Why rename event when re-emitting? Why two event names?

**Possible reason:** Dashboard expects different event name than worker uses internally

---

### 5. No Idempotency

**Redis Pub/Sub:** Fire-and-forget, no message deduplication

**If worker publishes twice:** Agents receive duplicate events

**If subscriber processes twice:** Agents receive duplicate events

**No client-side deduplication:** Dashboard must handle duplicate events

**Question:** Should events include unique ID for deduplication?

---

### 6. Token Expiration Doesn't Disconnect

**Observed:** Socket stays connected after JWT expires

**Reason:** Token verified only during handshake, not per-event

**Implication:** Agent can receive events while token expired (REST API calls fail)

**Edge case:** Agent refreshes page with expired token → reconnect fails, REST works after re-login, but socket disconnected

**Dashboard must handle:** Socket disconnected while REST API authenticated

---

### 7. No Transactional Guarantees

**HTTP flow:**
1. Database write committed
2. Socket.IO emission attempted
3. HTTP response sent

**If emission fails:** Database updated but agents not notified

**No rollback:** Database changes not reverted on emission failure

**No retry:** Failed emissions not queued for retry

**Question:** Should emissions be tracked and retried?

---

### 8. Fresh Query Per Emission

**Pattern:**
```javascript
io.to('agents').emit('conversation:updated', {
  conversation: await getPopulatedConversation(conversation._id)
});
```

**Cost:** Extra database query per event

**Alternative:** Emit in-memory object after save

**Why fresh query:** Ensure populated relationships (assignedAgent, userId) are current

**Question:** Could relationships be populated once and reused?

---

### 9. `agent:join` Event Is No-Op

**Code:** `socket.service.js` lines 80-84

**Handler:**
```javascript
socket.on('agent:join', (data) => {
  console.log(`Agent ${agentEmail} joined with data:`, data);
  socket.emit('agent:joined', { success: true });
});
```

**Behavior:** Logs data, sends acknowledgment, does nothing else

**Agent already in `'agents'` room:** Joined automatically on connection

**Question:** Why does client send this event? Legacy from earlier design?

---

### 10. Domain Event Subscriber Uses Separate Redis Client

**Main Redis client:** Used by BullMQ, cache, etc.

**Subscriber client:** Separate instance created in `subscriber.js`

**Why separate:** ioredis requires dedicated client for Pub/Sub mode

**Reason:** Client in Pub/Sub mode can't execute other Redis commands

**Implication:** Two TCP connections to Redis from HTTP server

---

## Important Invariants

### 1. All Authenticated Sockets in `'agents'` Room

**Enforced by:** Connection handler (`socket.join('agents')` immediately after auth)

**Must not break:** All emissions assume every authenticated socket is in this room

**If broken:** Agents won't receive events

---

### 2. Socket.IO Instance Stored Before Domain Event Subscriber Starts

**Order:** (Topic 3)
1. `io = initializeSocketIO(httpServer)`
2. `app.set('io', io)`
3. `await startDomainEventSubscriber({ io })`

**Why critical:** Subscriber stores `io` reference, uses it to emit events

**If broken:** Subscriber can't emit events (no access to Socket.IO)

---

### 3. Redis Pub/Sub Events Are Ephemeral

**No persistence:** Events not stored in Redis

**No replay:** Subscriber can't retrieve missed events

**Implication:** Agent dashboard must load initial state from REST API, then apply real-time updates

**Must not break:** Dashboard can't rely on Socket.IO for initial data load

---

### 4. Event Emission Doesn't Block HTTP Response

**Pattern:** Emission happens synchronously but doesn't `await`

**If emission slow:** HTTP response still sent quickly

**If emission throws:** Error caught by route handler's try-catch

**Implication:** HTTP response success doesn't guarantee event delivered

---

### 5. Subscriber Processes Messages Synchronously

**Handler:** `async function handleMessage(channel, message)`

**Blocking:** Next message not processed until current completes

**No concurrency:** One message at a time

**If handler slow:** Messages queue in Redis Pub/Sub buffer

**Question:** Should message processing be parallelized?

---

### 6. Socket.IO Uses Same CORS as REST API

**Source:** `socketCorsConfig` from `cors.js`

**Must match:** Frontend origin allowed in both REST API and Socket.IO

**If mismatched:** REST API works but Socket.IO connection fails

**Enforced by:** Single source of truth (`config.cors.allowedOrigins`)

---

## Security Considerations

### 1. No Room-Level Authorization

**Observation:** Any authenticated agent can subscribe to any conversation room

**Code:** No permission check in `agent:subscribeConversation` handler

**Current impact:** None (rooms not used for emission)

**Future risk:** If conversation rooms used, agents could subscribe to conversations they shouldn't see

**Mitigation needed:** Check agent permissions before allowing subscription

---

### 2. Socket.IO Doesn't Validate `isActive` Per-Event

**Check location:** Only during connection handshake

**If agent deactivated during session:** Socket remains connected, continues receiving events

**REST API:** Validates `isActive` on every request

**Inconsistency:** Agent can receive Socket.IO events while REST API rejects requests

**Question:** Should Socket.IO periodically re-validate agent status?

---

### 3. No Rate Limiting on Client Events

**Observation:** Agent can spam `agent:subscribeConversation` events

**No throttling:** Server processes all events

**Possible abuse:** Agent subscribes to thousands of conversation rooms (memory exhaustion)

**Current mitigation:** None

**Question:** Should client events be rate-limited?

---

### 4. Event Payloads Include Full Conversation Objects

**Observation:** All agents receive full conversation data

**Security assumption:** All agents can see all conversations

**If role-based access added:** Would need to filter events or use conversation-specific rooms

**Current behavior:** Broadcast-all assumes no sensitive data separation

---

## Edge Cases

### 1. Agent Opens Multiple Tabs

**Scenario:** Same agent account, multiple browser tabs

**Behavior:**
- Each tab creates separate Socket.IO connection
- Each connection in `'agents'` room
- Agent receives same event multiple times (once per tab)
- Each connection has separate socket ID

**Dashboard must handle:** Deduplicate events across tabs (via localStorage or broadcast channel)

---

### 2. Agent Reconnects During Event Emission

**Scenario:** Network hiccup, Socket.IO reconnects

**Socket.IO behavior:**
- Buffers events during disconnection
- Replays after reconnection
- Event order preserved

**Question:** How long does Socket.IO buffer? (Default: 60 seconds)

---

### 3. Worker Publishes Event Before Subscriber Ready

**Timing:** Worker starts, immediately publishes event, subscriber not yet subscribed

**Result:** `subscriberCount = 0`, event lost

**Mitigation:** Start HTTP server before starting workers

**Current setup:** Manual process coordination (no automatic check)

---

### 4. Large Event Payloads

**Observation:** Auto-links results can include many search results

**Socket.IO:** No hard message size limit

**WebSocket frame limit:** 64 KB default (configurable)

**If exceeded:** Message fragmented across multiple frames (transparent to app)

**Question:** Should large payloads be truncated or paginated?

---

### 5. Subscriber Receives Message While Emitting Previous Message

**Scenario:** High message rate, handler processing one message, next arrives

**Behavior:** Second message waits (handler is async but processes sequentially)

**Redis Pub/Sub:** Buffers messages in TCP buffer

**Question:** Could subscriber fall behind under high load?

---

## Maintenance Warnings

### 1. Don't Change Event Names Without Frontend Coordination

**Impact:** Frontend won't receive events (listening for old name)

**Required:** Deploy backend and frontend simultaneously

**Alternative:** Support both old and new names during transition

---

### 2. Don't Remove `socket.join('agents')` Call

**Location:** `socket.service.js` line 77

**Impact:** Agents won't receive any events (not in room)

**Easy to forget:** Looks like redundant code (auth already succeeded)

---

### 3. Don't Move Socket.IO Initialization After Subscriber Start

**Critical order:** Socket.IO → `app.set('io')` → Subscriber start

**If reversed:** Subscriber receives `null` for `io` parameter

---

### 4. Don't Use `io.emit()` Without `.to()` Unintentionally

**Pattern collision:**
- `io.to('agents').emit()` — Broadcast to room
- `io.emit()` — Broadcast to default namespace

**Current result:** Same (all sockets in namespace are agents)

**Future risk:** If adding non-agent connections, `io.emit()` would send to them too

---

### 5. Don't Forget to Start Domain Event Subscriber

**Not automatic:** Must explicitly call `startDomainEventSubscriber()`

**If forgotten:** Worker events never reach agents

**REST API still works:** Only worker-triggered updates affected

---

## Open Questions

### Architecture

1. Why prepare conversation-specific rooms if never used?
2. Should conversation rooms be used to reduce broadcast scope?
3. Should subscriber emit to `'agents'` room for consistency?
4. Why rename `conversation:updated` to `preHandoffResult` when re-emitting?
5. Should Socket.IO Redis adapter be configured for multi-server support?

### Reliability

6. Should event emissions be tracked and retried on failure?
7. Should events include unique IDs for client-side deduplication?
8. Should subscriber process messages in parallel for higher throughput?
9. Should there be monitoring/metrics for event delivery?
10. Should there be a dead-letter queue for failed event processing?

### Security

11. Should room subscriptions check agent permissions?
12. Should Socket.IO re-validate agent `isActive` periodically?
13. Should client events (subscribe/unsubscribe) be rate-limited?
14. Should event payloads be filtered based on agent role?

### Performance

15. Should conversation objects be reused instead of re-queried per emission?
16. Should large event payloads be truncated or paginated?
17. What is the expected event rate under high load?
18. Could subscriber fall behind under high message rate?

### User Experience

19. Why does client send `agent:join` event if it's a no-op?
20. Should agent receive own actions via Socket.IO (current: yes)?
21. How should dashboard handle agent with multiple tabs open?
22. Should Socket.IO buffer duration be configurable?

### Operations

23. How to monitor Socket.IO connection health in production?
24. Should there be a health check endpoint for subscriber status?
25. How to coordinate HTTP server and worker startup order?
26. Should there be a way to replay missed events?

