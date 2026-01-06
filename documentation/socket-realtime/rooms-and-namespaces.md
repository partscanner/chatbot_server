# Socket.IO Realtime — Rooms and Namespaces

**Last Updated:** January 5, 2026

---

## Namespace

**Single namespace:** Default namespace `/`

**No custom namespaces:** All Socket.IO communication happens on the root namespace

**Code:** Socket.IO server created without namespace specification (default behavior)

---

## Rooms

Rooms provide scoped broadcasting. Events emitted to a room are received only by sockets in that room.

**Current rooms:**
1. `'agents'` — All authenticated agents
2. `'conversation:<conversationId>'` — Agents viewing specific conversation (not currently used)

---

## The `'agents'` Room

**Purpose:** Broadcast updates to all connected agents

**Membership:** Every authenticated agent automatically joins on connection

### Automatic Join

**Code:** `src/services/socket.service.js` line 77

```javascript
io.on('connection', (socket) => {
  socket.join('agents');
});
```

**Timing:** Immediately after successful authentication

**No explicit client action required:** Agent dashboard doesn't need to request room membership

### Broadcasting to `'agents'`

**Pattern used throughout codebase:**
```javascript
io.to('agents').emit('conversation:updated', payload);
```

**Who receives:**
- All currently connected agent sockets
- Includes the agent who triggered the action (no sender exclusion)

**Who doesn't receive:**
- Disconnected agents (obvious)
- Unauthenticated sockets (rejected before reaching room)
- Customer-facing connections (not part of this system)

---

## Conversation-Specific Rooms

**Pattern:** `'conversation:<conversationId>'`

**Purpose:** Agents viewing a specific conversation can subscribe to granular updates

### Subscribe to Conversation

**Client sends:**
```javascript
socket.emit('agent:subscribeConversation', {
  conversationId: '676f1234567890abcdef1234'
});
```

**Server handler:** `src/services/socket.service.js` lines 87-96

```javascript
socket.on('agent:subscribeConversation', (data) => {
  const { conversationId } = data;
  socket.join(`conversation:${conversationId}`);
  socket.emit('agent:subscribed', { conversationId, success: true });
});
```

**Result:** Socket added to room, acknowledged to client

### Unsubscribe from Conversation

**Client sends:**
```javascript
socket.emit('agent:unsubscribeConversation', {
  conversationId: '676f1234567890abcdef1234'
});
```

**Server handler:** `src/services/socket.service.js` lines 100-109

```javascript
socket.on('agent:unsubscribeConversation', (data) => {
  const { conversationId } = data;
  socket.leave(`conversation:${conversationId}`);
  socket.emit('agent:unsubscribed', { conversationId, success: true });
});
```

**Result:** Socket removed from room, acknowledged to client

### Current Usage

**Subscription implemented:** Client can subscribe/unsubscribe

**Emission NOT implemented:** Server always emits to `'agents'` room, never to conversation-specific rooms

**Code observation:** All `io.to()` calls use `'agents'` room:
- `src/services/socket.service.js` — All emit functions use `io.to('agents')`
- `src/controllers/agent.controller.js` — All emit calls use `io.to('agents')`

**Implication:** Conversation-specific rooms are prepared for future use but currently unused

---

## Room Membership Lifecycle

### On Connect
1. Socket authenticated
2. Immediately joined to `'agents'` room
3. Ready to receive all agent-wide broadcasts

### During Session
- Agent can subscribe to conversation-specific rooms (optional)
- Agent remains in `'agents'` room for entire session
- No automatic cleanup of conversation rooms (happens on disconnect)

### On Disconnect
- Socket.IO automatically removes socket from all rooms
- No manual cleanup required
- `'agents'` room membership revoked automatically

---

## Broadcasting Patterns

### Broadcast to All Agents

**Code:**
```javascript
io.to('agents').emit('eventName', payload);
```

**Receivers:** All authenticated agents

**Use cases:**
- New conversation created
- Any conversation updated
- New message in any conversation
- Worker job completed

### Broadcast to Specific Conversation (Not Used)

**Pattern (prepared but unused):**
```javascript
io.to(`conversation:${conversationId}`).emit('eventName', payload);
```

**Would send to:** Only agents subscribed to that conversation

**Current reality:** Not used, all broadcasts go to `'agents'`

### Broadcast to Everyone (Not Used)

**Pattern:**
```javascript
io.emit('eventName', payload);
```

**Would send to:** All connected sockets in default namespace

**Current reality:** Not used (no difference from `'agents'` room currently)

---

## Why Use `'agents'` Room?

**Purpose:** Explicit scoping even though all sockets are agents

**Benefits:**
1. Clear intent in code (`io.to('agents')` is self-documenting)
2. Future-proof (could add admin-only or customer-facing sockets)
3. Explicit membership (agents must authenticate first)

**Alternative (not used):**
```javascript
io.emit('eventName', payload); // Would work but less clear
```

---

## Room Membership Validation

**No validation:** Server doesn't verify agent has permission to view conversation before allowing subscription

**Current behavior:**
- Any authenticated agent can subscribe to any conversation room
- Server emits to `'agents'` room regardless (conversation rooms unused)
- Client-side filtering determines which updates agent sees

**Security note:** Authorization happens in REST API (get conversation endpoint), not in Socket.IO room subscriptions

---

## Scaling Considerations

**Single server:** Current setup works without adapter

**Multiple servers (future):** Would require Redis adapter for room synchronization
- `'agents'` room exists independently on each server
- Emit to `'agents'` only reaches sockets connected to that server
- Solution: Socket.IO Redis adapter (not currently configured)

**Current architecture:** Assumes single HTTP server instance

---

## Code Locations

**Room definitions:**
- `'agents'` — Hardcoded string throughout codebase
- `'conversation:<id>'` — Template string in subscribe/unsubscribe handlers

**Join/leave operations:**
- `src/services/socket.service.js` lines 77, 92, 105

**Emission to rooms:**
- `src/services/socket.service.js` lines 174, 194, 214, 255
- `src/controllers/agent.controller.js` lines 430, 438, 517, 677, 786

---

## Open Questions

**Documented in `notes.md`:**
1. Why prepare conversation-specific rooms if never used?
2. Should conversation rooms be used for efficiency?
3. Should room subscription be permission-checked?
4. How would multi-server scaling work with current design?

