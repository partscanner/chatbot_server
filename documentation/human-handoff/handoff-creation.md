# Human Handoff — Conversation Creation

**Last Updated:** January 2, 2026

---

## Function: `createHandoffConversation()`

**File:** `src/services/human.handoff.service.js`  
**Used By:** User-based (Studio) flow only

**Signature:**
```javascript
async function createHandoffConversation(user, messageBody, handoffMessage, requestId = null)
```

**Parameters:**
- `user` — User document
- `messageBody` — Part description text from user
- `handoffMessage` — Summary for agent (currently unused in code)
- `requestId` — Optional correlation ID for logging

**Returns:** `{ conversation, message }`

---

## What It Creates

### User Mode Change
Sets `user.mode = 'human'` and saves immediately.

### Conversation Record

**Checks for existing conversation:**
```javascript
Conversation.findOne({ userId: user._id, status: 'open' })
```

**If no open conversation exists:**  
Creates new `Conversation` with initial values:
- `userId`, `userPhone` — user references
- `status` — `'open'`
- `workflowStatus` — `'new'`
- `lastMessageAt`, `lastInboundAt` — current timestamp
- `lastMessagePreview` — first 100 characters of `messageBody`
- `lastMessageDirection` — `'inbound'`
- `unreadCount` — `1`
- `plate` — from `user.lastPlate`
- `vehicle` — from `user.lastVehicle`
- `partDescription` — full `messageBody` text

**If open conversation exists:**  
Updates existing conversation:
- `lastMessageAt`, `lastInboundAt` — current timestamp
- `lastMessagePreview` — first 100 characters of `messageBody`
- `lastMessageDirection` — `'inbound'`
- `unreadCount` — increments by 1
- `plate`, `vehicle` — updates from user if present

If `workflowStatus = 'no_answer'`, transitions to `'in_progress'`.

---

### ConversationMessage Record

Always creates new message:
- `conversationId` — conversation ID
- `direction` — `'inbound'`
- `text` — full `messageBody`
- `userId` — user ID

---

## Socket.IO Events Emitted

Function emits events after record creation:

**New conversation:**
```javascript
emitConversationNew(conversation, requestId)
```

**Updated conversation:**
```javascript
emitConversationUpdated(conversation, requestId)
```

**New message (always):**
```javascript
emitMessageNew(conversationId, message, requestId)
```

See Topic 15 (Real-time Updates) for implementation.

---

## Data Population

Records are re-fetched with populated references before emitting:

**Conversation:**
```javascript
.populate('userId', 'phone language')
.populate('assignedAgent', '_id name email role')
```

**Message:**
```javascript
.populate('userId', 'phone')
```

---

## Behavior Characteristics

### Not Idempotent
Multiple calls create multiple messages. Each call increments `unreadCount`. No deduplication or locking.

### Error Handling
If error occurs:
- Logs: `"Error creating handoff conversation"`
- Throws error to caller
- Caller handles (typically resets user to `'idle'`, sends error message)

---

## Session-Based Flow

Session-based handoff (`conversation.service.js`) does NOT call this function.

Session-based flow:
- Sets `session.mode = 'HUMAN'`
- Creates `PartRequest` record
- Does not create `Conversation`

Only user-based (Studio) flow uses this function.
