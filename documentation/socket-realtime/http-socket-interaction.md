# Socket.IO Realtime — HTTP ↔ Socket Interaction

**Last Updated:** January 5, 2026

---

## How HTTP Controllers Access Socket.IO

**Pattern:** Controllers retrieve Socket.IO instance from Express app

**Code:**
```javascript
const io = req.app.get('io');
```

**Setup:** Server stores instance during startup: `app.set('io', io)` (Topic 3)

**Availability:** All route handlers can access `io` instance

---

## HTTP Actions That Trigger Socket Events

### 1. Agent Sends Reply

**Endpoint:** `POST /agent/conversations/:id/reply`

**HTTP flow:**
1. Validate request (conversation open, text not empty)
2. Send WhatsApp message via provider
3. Create `ConversationMessage` record
4. Update `Conversation` (timestamps, unread count, workflow status)
5. **Emit Socket.IO events** ← real-time propagation
6. Return HTTP response

**Socket emissions:**

**Code:** `src/controllers/agent.controller.js` lines 428-441

```javascript
const io = req.app.get('io');
if (io) {
  // Emit message:new
  io.to('agents').emit('message:new', {
    conversationId: conversation._id,
    message: await ConversationMessage.findById(message._id)
      .populate('userId', 'phone')
      .populate('agentId', 'name email')
      .lean()
  });

  // Emit conversation:updated
  io.to('agents').emit('conversation:updated', {
    conversation: await getPopulatedConversation(conversation._id)
  });
}
```

**Why two events:**
- `message:new` → Dashboard appends message to conversation view
- `conversation:updated` → Dashboard updates conversation list (last message, timestamps)

**Guarantees:** None. If socket emission fails, HTTP response still succeeds.

---

### 2. Agent Closes Conversation

**Endpoint:** `PATCH /agent/conversations/:id/close`

**HTTP flow:**
1. Load conversation and user
2. Set `conversation.status = 'closed'`
3. Set `conversation.unreadCount = 0`
4. Set `user.mode = 'bot'` (return customer to bot)
5. Clear `user.state` and `user.partDescription`
6. Save conversation and user
7. **Emit Socket.IO event**
8. Return HTTP response

**Socket emission:**

**Code:** `src/controllers/agent.controller.js` lines 515-524

```javascript
const io = req.app.get('io');
if (io) {
  io.to('agents').emit('conversation:updated', {
    conversation: await getPopulatedConversation(conversation._id)
  });
}
```

**Dashboard behavior:** Move conversation to "closed" section, stop showing in active list

---

### 3. Agent Assigns Conversation

**Endpoint:** `PATCH /agent/conversations/:id/assign`

**HTTP flow:**
1. Load conversation
2. Set `conversation.assignedAgent` to agent ID (or `null` to unassign)
3. Save conversation
4. **Emit Socket.IO event**
5. Return HTTP response

**Socket emission:**

**Code:** `src/controllers/agent.controller.js` lines 675-684

```javascript
const io = req.app.get('io');
if (io) {
  io.to('agents').emit('conversation:updated', {
    conversation: await getPopulatedConversation(conversation._id)
  });
}
```

**Dashboard behavior:** Update "assigned to" field, filter lists if agent viewing "my conversations"

---

### 4. Agent Updates Workflow Status

**Endpoint:** `PATCH /agent/conversations/:id/workflow-status`

**HTTP flow:**
1. Validate new status (allowed transitions)
2. Load conversation
3. Set `conversation.workflowStatus`
4. If setting to `'won'` or `'lost'`, also close conversation
5. Save conversation (and user if closed)
6. **Emit Socket.IO event**
7. Return HTTP response

**Socket emission:**

**Code:** `src/controllers/agent.controller.js` lines 784-793

```javascript
const io = req.app.get('io');
if (io) {
  io.to('agents').emit('conversation:updated', {
    conversation: await getPopulatedConversation(conversation._id)
  });
}
```

**Dashboard behavior:** Update workflow status badge, filter conversation based on status

---

## Common Pattern

All HTTP actions follow same pattern:

```javascript
// 1. Perform business logic
await conversation.save();

// 2. Emit Socket.IO event
const io = req.app.get('io');
if (io) {
  io.to('agents').emit('eventName', { data });
}

// 3. Return HTTP response
return res.status(200).json({ success: true, ... });
```

**Order matters:** Event emitted after database write, before HTTP response

---

## Error Handling

### If Socket.IO Not Available

**Code check:**
```javascript
const io = req.app.get('io');
if (io) {
  // Emit event
}
```

**If `io` is `null`:**
- No event emitted
- HTTP request continues normally
- No error thrown
- Logged warning: None (silent fallback)

**When would `io` be null:**
- Socket.IO initialization failed during startup
- Server misconfigured (should not happen in production)

### If Emission Fails

**No try-catch around emissions:** Errors bubble up to route handler

**If emission throws:**
- Error caught by route's try-catch
- HTTP response: 500 Internal Server Error
- Database changes already committed (not rolled back)

**Implication:** Possible state: Database updated, but agents not notified via Socket.IO

---

## Timing and Race Conditions

### Emission Before HTTP Response

**Sequence:**
1. Database write completes
2. Socket.IO event emitted
3. HTTP response sent to client

**Why this order:**
- Dashboard may receive Socket.IO event before HTTP response
- Ensures dashboard has latest data when displaying result

**Possible race:**
- Agent browser receives Socket.IO event
- Dashboard queries REST API for details
- REST API call happens before HTTP response from action completes
- Dashboard sees updated data (from socket event) before acknowledging action

**Actual behavior:** Rare edge case, dashboard designed to handle updates from either source

### Multiple Agents Acting Simultaneously

**Scenario:** Two agents close same conversation at same time

**Behavior:**
1. Both HTTP requests succeed (last write wins)
2. Both emit `conversation:updated` events
3. All agents receive two events for same conversation
4. Dashboard applies both updates (second overwrites first)
5. Final state consistent (last database write reflected in last event)

**No locking:** Database writes not serialized, Socket.IO events not deduplicated

---

## Data Consistency

### Fresh Data in Events

**Pattern:** Re-query conversation after save
```javascript
io.to('agents').emit('conversation:updated', {
  conversation: await getPopulatedConversation(conversation._id)
});
```

**Purpose:** Ensure emitted data includes all relationships (populated fields)

**Cost:** Extra database query per action

**Alternative not used:** Emit in-memory conversation object (may have stale relationships)

### Event Data vs HTTP Response Data

**Observation:** Sometimes different queries

**HTTP response:**
```javascript
return res.json({
  success: true,
  message: await ConversationMessage.findById(message._id).populate(...).lean()
});
```

**Socket event:**
```javascript
io.to('agents').emit('message:new', {
  conversationId: conversation._id,
  message: await ConversationMessage.findById(message._id).populate(...).lean()
});
```

**Difference:** Socket event includes `conversationId` wrapper, HTTP response doesn't

**Implication:** Dashboard must handle different data shapes from different sources

---

## Guarantee Summary

**What is guaranteed:**
- If HTTP response succeeds, database is updated
- If database updated, Socket.IO emission attempted
- Events emitted in order within single HTTP request

**What is NOT guaranteed:**
- Socket.IO emission success (no error handling)
- All agents receive event (depends on connection state)
- Event received before HTTP response (timing varies)
- Event emitted before concurrent HTTP request completes
- No duplicate events (multiple agents acting simultaneously)

---

## Comparison with Worker Flow

| Aspect | HTTP Controller | Worker Process |
|--------|----------------|----------------|
| **Trigger** | Agent action via REST API | Async job completion |
| **Socket.IO access** | Direct via `req.app.get('io')` | Via Redis Pub/Sub |
| **Emission** | Immediate, same process | Delayed, cross-process |
| **Reliability** | Fire-and-forget | Fire-and-forget (double) |
| **Timing** | Synchronous with HTTP | Asynchronous with job |
| **Data source** | Database query after save | Worker's in-memory data |

---

## Code Locations

**HTTP controllers with Socket.IO emissions:**
- `src/controllers/agent.controller.js`
  - `sendReply()` — lines 428-441 (2 events)
  - `closeConversation()` — lines 515-524 (1 event)
  - `assignConversation()` — lines 675-684 (1 event)
  - `updateWorkflowStatus()` — lines 784-793 (1 event)

**Socket.IO storage:**
- `src/server.js` line 24 — `app.set('io', io)`

**Helper function:**
- `getPopulatedConversation()` in `src/controllers/agent.controller.js` lines 14-44
- Re-queries conversation with all relationships populated

