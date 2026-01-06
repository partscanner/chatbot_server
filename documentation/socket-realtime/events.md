# Socket.IO Realtime — Events

**Last Updated:** January 5, 2026

---

## Event Categories

**Server-to-Client:** Backend pushes updates to agent dashboard

**Client-to-Server:** Agent dashboard controls room subscriptions

---

## Server-to-Client Events

### `conversation:new`

**Purpose:** Notify agents of new conversation created (customer requested human)

**Emitted by:**
- Handoff service (when bot hands off to human)
- Not currently emitted by HTTP controllers

**Payload:**
```javascript
{
  conversation: {
    _id: '676f1234567890abcdef1234',
    userId: { _id: '...', phone: '+9725...' },
    status: 'open',
    workflowStatus: 'new',
    unreadCount: 1,
    lastMessageDirection: 'inbound',
    createdAt: '2024-01-05T10:30:00.000Z',
    // ... full conversation object
  },
  meta: {
    requestId: 'abc123' // Optional correlation ID
  }
}
```

**Function:** `emitConversationNew()` in `src/services/socket.service.js` lines 163-176

**Room:** `'agents'` (all agents receive)

**Dashboard behavior:** Add conversation to list, show notification

---

### `conversation:updated`

**Purpose:** Notify agents of conversation state changes

**Emitted by:**
- HTTP controllers (agent actions: assign, close, update workflow status)
- Domain event subscriber (worker job completed)
- Handoff service (workflow transitions)

**Payload:**
```javascript
{
  conversation: {
    _id: '676f1234567890abcdef1234',
    status: 'open', // or 'closed'
    workflowStatus: 'in_progress', // or 'new', 'no_answer', 'won', 'lost'
    assignedAgent: { _id: '...', name: '...', email: '...' },
    unreadCount: 0,
    lastOutboundAt: '2024-01-05T10:35:00.000Z',
    // ... full conversation object
  },
  meta: {
    requestId: 'xyz789' // Optional
  }
}
```

**Function:** `emitConversationUpdated()` in `src/services/socket.service.js` lines 183-196

**Room:** `'agents'` (all agents receive)

**HTTP emission locations:**
- `src/controllers/agent.controller.js` lines 438, 517, 677, 786

**Dashboard behavior:** Update conversation in list, refresh details view if open

---

### `message:new`

**Purpose:** Notify agents of new message (inbound from customer or outbound from agent)

**Emitted by:**
- HTTP controllers (agent sends reply)
- Handoff service (customer sends message after handoff)
- Not emitted by worker (worker doesn't create messages)

**Payload:**
```javascript
{
  conversationId: '676f1234567890abcdef1234',
  message: {
    _id: '676f5678901234567890abcd',
    conversationId: '676f1234567890abcdef1234',
    userId: { _id: '...', phone: '+9725...' },
    agentId: { _id: '...', name: '...', email: '...' }, // null for inbound
    text: 'Message text',
    direction: 'outbound', // or 'inbound'
    whatsappMessageId: 'wamid.abc123...',
    createdAt: '2024-01-05T10:35:00.000Z'
  },
  meta: {
    requestId: 'def456' // Optional
  }
}
```

**Function:** `emitMessageNew()` in `src/services/socket.service.js` lines 204-216

**Room:** `'agents'` (all agents receive)

**HTTP emission location:**
- `src/controllers/agent.controller.js` line 430

**Dashboard behavior:** Append message to conversation, increment unread if not viewing

---

### `conversation:n8n_results`

**Purpose:** Notify agents of auto-links search results (worker job completed)

**Emitted by:**
- Domain event subscriber (receives from worker via Redis)

**Payload:**
```javascript
{
  conversationId: '676f1234567890abcdef1234',
  status: 'success_with_results', // or 'no_results', 'error', etc.
  results: [
    { title: 'Part Name', price: 100, url: '...' },
    // ... array of search results
  ],
  urls: ['https://...', 'https://...'],
  resultsCount: 3,
  urlsCount: 2,
  errorCode: null, // or 'TIMEOUT', 'INVALID_RESPONSE', etc.
  errorMessage: null,
  customerNotified: true,
  customerMessageKey: 'success_with_results',
  normalized: {
    searchline: 'part description',
    car_type: 'Honda Civic 2020'
  },
  meta: {
    requestId: 'worker-job-123' // Optional
  }
}
```

**Function:** `emitPreHandoffResult()` in `src/services/socket.service.js` lines 224-257

**Room:** `'agents'` (all agents receive)

**Worker publish location:**
- Worker publishes to Redis → subscriber emits this event

**Dashboard behavior:** Show results badge, update automation status

---

### `preHandoffResult` (Legacy)

**Purpose:** Same as `conversation:n8n_results` (older event name)

**Status:** Legacy event name, possibly still used by older dashboard versions

**Emitted by:** Domain event subscriber

**Payload:** Same as `conversation:n8n_results`

**Code reference:** `src/infrastructure/events/subscriber.js` line 184

---

## Client-to-Server Events

### `agent:join`

**Purpose:** Agent identifies self after connection (legacy acknowledgment)

**Client sends:**
```javascript
socket.emit('agent:join', { /* optional data */ });
```

**Server handler:** `src/services/socket.service.js` lines 80-84

**Server response:**
```javascript
socket.emit('agent:joined', { success: true });
```

**Current behavior:** No-op, agent already in `'agents'` room after authentication

**Purpose unclear:** Possible legacy from earlier design

---

### `agent:subscribeConversation`

**Purpose:** Subscribe to conversation-specific updates (prepared for future use)

**Client sends:**
```javascript
socket.emit('agent:subscribeConversation', {
  conversationId: '676f1234567890abcdef1234'
});
```

**Server handler:** `src/services/socket.service.js` lines 87-96

**Server behavior:**
- Joins socket to `'conversation:<conversationId>'` room
- Responds: `socket.emit('agent:subscribed', { conversationId, success: true })`

**Current reality:** Room not used for emissions (all go to `'agents'`)

---

### `agent:unsubscribeConversation`

**Purpose:** Unsubscribe from conversation-specific updates

**Client sends:**
```javascript
socket.emit('agent:unsubscribeConversation', {
  conversationId: '676f1234567890abcdef1234'
});
```

**Server handler:** `src/services/socket.service.js` lines 100-109

**Server behavior:**
- Removes socket from `'conversation:<conversationId>'` room
- Responds: `socket.emit('agent:unsubscribed', { conversationId, success: true })`

---

## Event Normalization

### Conversation Normalization

**Function:** `normalizeConversation()` in `src/services/socket.service.js` lines 139-156

**Purpose:** Defensive normalization for legacy data

**Behavior:**
- Defaults `workflowStatus` to `'new'` if undefined
- Includes `automation` object if present
- Logs warning if `workflowStatus` missing

**Applied to:**
- `conversation:new` events
- `conversation:updated` events

**Why needed:** Legacy conversations created before `workflowStatus` field added

---

## Event Metadata

**Optional `requestId` field:**
- Included in `meta` object if provided to emit function
- Purpose: Correlate Socket.IO event with originating HTTP request or worker job
- Used for debugging and tracing
- Not required, events work without it

**Example:**
```javascript
emitConversationUpdated(conversation, requestId);
// Results in: { conversation, meta: { requestId } }
```

---

## Emission Timing

**HTTP controllers:**
- Emit after database write succeeds
- Emit before HTTP response sent to client
- If socket emission fails, HTTP response still succeeds (fire-and-forget)

**Domain event subscriber:**
- Emits immediately upon receiving Redis message
- No database query (data already in event payload)
- Fire-and-forget (no retry if emission fails)

---

## Who Receives Events

**All events broadcast to `'agents'` room:**
- Every connected authenticated agent socket
- No filtering by agent ID or conversation assignment
- Client-side filtering determines what to display

**Implication:**
- Agent A closing conversation → Agent B receives `conversation:updated`
- Agent A sending message → Agent A also receives `message:new` (echo)
- Worker job completing → All agents receive results

**Why broadcast to all:**
- Simpler implementation (no need to track which agents viewing which conversations)
- Dashboard list updated for all agents (collaborative visibility)
- Client filters events to show only relevant conversations

---

## Event Reliability

**Socket.IO guarantees:**
- Events delivered in order within a connection
- Events buffered if connection temporarily drops (Socket.IO reconnection)
- Events lost if client disconnected longer than buffer timeout

**No persistence:**
- If agent disconnected when event emitted, they miss the update
- Dashboard must load current state from REST API on reconnect
- No event history or replay mechanism

**Redis Pub/Sub (worker events):**
- Best-effort delivery (ephemeral)
- If no subscriber listening, event lost
- If subscriber crashes during processing, event lost
- No retry or dead-letter queue

---

## Logging

**Emission logged:**
```
[AgentSocket] Emitting conversation:updated for: 676f1234567890abcdef1234
[AgentSocket] Emitting message:new for conversation: 676f1234567890abcdef1234
```

**Client events logged:**
```
[AgentSocket] Agent agent@example.com subscribing to conversation: 676f1234...
[AgentSocket] Agent agent@example.com unsubscribing from conversation: 676f1234...
```

---

## Code Locations

**Emit functions:** `src/services/socket.service.js`
- `emitConversationNew()` — lines 163-176
- `emitConversationUpdated()` — lines 183-196
- `emitMessageNew()` — lines 204-216
- `emitPreHandoffResult()` — lines 224-257

**HTTP controller emissions:** `src/controllers/agent.controller.js`
- Lines 430, 438 (send reply)
- Line 517 (close conversation)
- Line 677 (assign conversation)
- Line 786 (update workflow status)

**Client event handlers:** `src/services/socket.service.js`
- Lines 80-84 (`agent:join`)
- Lines 87-96 (`agent:subscribeConversation`)
- Lines 100-109 (`agent:unsubscribeConversation`)

**Domain event subscriber:** `src/infrastructure/events/subscriber.js`
- Lines 175-201 (receives Redis, emits Socket.IO)

