# Human Handoff — Message Routing After Handoff

**Last Updated:** January 2, 2026

---

## User-Based Message Routing

**Service:** `src/services/studio.conversation.service.js`

### Mode Check

In `handleStudioMessage()`, after reset command check:
```javascript
if (user.mode === 'human') {
  // Route to human handoff service
}
```

### Routing Logic

**Step 1: Check for open conversation**
```javascript
const openConversation = await Conversation.findOne({
  userId: user._id,
  status: 'open'
});
```

**Step 2a: No open conversation (defensive recovery)**
If `user.mode = 'human'` but no open conversation:
- Log warning
- Reset `user.mode = 'bot'`
- Reset `user.state = 'idle'`
- Clear `user.partDescription`
- Save user
- Continue with bot flow

**Step 2b: Open conversation exists**
Route message to:
```javascript
handleHumanModeMessage(user, messageBody, requestId)
```

---

## Function: `handleHumanModeMessage()`

**File:** `src/services/human.handoff.service.js`

**Purpose:** Process incoming messages when user already in human mode.

**Signature:**
```javascript
async function handleHumanModeMessage(user, messageBody, requestId = null)
```

---

### What It Does

**Step 1: Find or create conversation**
```javascript
let conversation = await Conversation.findOne({
  userId: user._id,
  status: 'open'
});
```

If not found (shouldn't happen, but defensive), creates new conversation with:
- `status: 'open'`
- `workflowStatus: 'new'`
- `unreadCount: 1`
- Initial message metadata

**Step 2: Update conversation metadata**

Always updates:
- `lastMessageAt` — current timestamp
- `lastInboundAt` — current timestamp
- `lastMessagePreview` — first 100 characters
- `lastMessageDirection` — `'inbound'`
- `unreadCount` — increments by 1

**Workflow status transition:**
If `workflowStatus = 'no_answer'`, transitions to `'in_progress'`.

**Step 3: Create message record**
```javascript
ConversationMessage.create({
  conversationId: conversation._id,
  direction: 'inbound',
  text: messageBody,
  userId: user._id
});
```

**Step 4: Emit Socket.IO events**
- `emitConversationUpdated()` if conversation already existed
- `emitConversationNew()` if conversation just created
- `emitMessageNew()` always

---

### Return Value

Returns to Studio webhook:
```javascript
{
  reply: '',           // Empty - agent will respond via dashboard
  handoff: false,      // NOT a new handoff (already in human mode)
  handoff_message: null
}
```

**Important:** `handoff: false` because handoff already occurred. This is a continuation of existing human mode conversation.

---

### Error Handling

If error occurs:
- Log error
- Return fallback response:
```javascript
{
  reply: 'תודה על הודעתך. נציג שירות יחזור אליך בהקדם.',
  handoff: false,
  handoff_message: null
}
```

Does not throw. Always returns valid response structure for Studio webhook.

---

## Session-Based Message Routing

**Service:** `src/services/conversation.service.js`

### Mode Check

In `handleIncomingTextMessage()`:
```javascript
if (session.mode === 'HUMAN') {
  // Save message, do not process with bot
}
```

### What Happens

**Step 1: Update session timestamp**
```javascript
session.lastInteractionAt = new Date();
await session.save();
```

**Step 2: Save inbound message**
Calls `saveInboundMessage()` which creates `Message` record:
- `session` — session ID
- `direction` — `'inbound'`
- `type` — `'text'`
- `body` — message text
- `whatsappMessageId` — provider message ID
- `from` — user phone

**Step 3: Return early**
```javascript
return {
  userId: user._id,
  sessionId: session._id,
  state: session.state,
  mode: 'HUMAN',
  actions: ['message_saved_for_human']
};
```

**No further processing.** Bot state handlers not invoked. No response sent to user.

---

## Key Differences

| Aspect | User-Based | Session-Based |
|--------|------------|---------------|
| Service | `human.handoff.service.js` | `conversation.service.js` |
| Storage | `ConversationMessage` | `Message` |
| Conversation | Creates/updates `Conversation` | Does not create `Conversation` |
| Socket.IO | Emits events | No Socket.IO events |
| Agent dashboard | Messages appear immediately | Not visible in code |
| Response | Returns empty reply | Returns metadata only |
| Auto-recovery | Resets to bot if no conversation | No auto-recovery |

---

## Message Storage Models

### ConversationMessage (User-Based)
**File:** `src/models/ConversationMessage.js`

**Fields:**
- `conversationId` — reference to `Conversation`
- `direction` — `'inbound'` | `'outbound'`
- `text` — message content
- `userId` — customer reference
- `agentId` — agent reference (for outbound)
- `source` — `'agent'` | `'worker'` | `'system'`
- `providerMessageId` — Twilio SID or Meta message ID
- `metadata` — flexible object
- `timestamps` — `createdAt`, `updatedAt`

### Message (Session-Based)
**File:** `src/models/Message.js`

**Fields:** (inferred from code usage)
- `session` — reference to `Session`
- `direction` — `'inbound'` | `'outbound'`
- `type` — `'text'` (and likely other types)
- `body` — message content
- `whatsappMessageId` — provider message ID
- `from` / `to` — phone numbers
- `rawPayload` — webhook data

---

## Agent Dashboard Updates

### User-Based
Socket.IO events push updates to dashboard in real-time:
1. New conversation appears in agent's conversation list
2. New messages appear in conversation thread
3. Unread count updates
4. Last message preview updates

### Session-Based
Dashboard behavior not visible in backend code. Likely requires separate mechanism or does not integrate with same dashboard.

---

## Defensive Recovery

### User-Based Only
If `user.mode = 'human'` but no open conversation found:
- System auto-recovers by resetting to bot mode
- User's next message processed as bot flow
- Prevents stuck state

### Session-Based
No defensive recovery mechanism shown in code. If `session.mode = 'HUMAN'`, messages saved indefinitely without agent interaction pathway visible in code.

