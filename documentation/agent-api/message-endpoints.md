# Agent API — Message Endpoints

**Last Updated:** January 5, 2026

---

## Send Reply

**Route:** `POST /agent/conversations/:id/reply`

**Authentication:** Required

**Path Parameter:**
- `:id` — Conversation MongoDB ObjectId

**Request Body:**
```json
{
  "text": "Message text to send to customer"
}
```

---

## Request Validation

**Code (agent.controller.js lines 361-366):**

**Checks:**
1. `text` field exists
2. `text.trim()` is not empty

**Error Response (400):**
```json
{
  "success": false,
  "error": "Message text is required"
}
```

---

## Conversation Validation

**Code (agent.controller.js lines 369-384):**

**Checks:**
1. Conversation exists
2. `conversation.status === 'open'`

**Error Responses:**

**404 — Conversation Not Found:**
```json
{
  "success": false,
  "error": "Conversation not found"
}
```

**400 — Conversation Closed:**
```json
{
  "success": false,
  "error": "Cannot reply to closed conversation"
}
```

---

## Message Sending Flow

### Step 1: Send WhatsApp Message

**Code (agent.controller.js line 387):**
```javascript
const sendResult = await sendAgentReply(conversation.userPhone, text);
```

**Service:** `src/services/agent.messaging.service.js`

**Current Behavior:**
- Delegates to messaging provider (Meta or Twilio)
- Blocks until message sent
- Returns `{ success: boolean, messageId?: string, error?: string }`

**Error Handling:**

**Code (agent.controller.js lines 389-395):**
```javascript
if (!sendResult.success) {
  console.error('[AgentAPI] Failed to send WhatsApp message:', sendResult.error);
  return res.status(500).json({
    success: false,
    error: 'Failed to send WhatsApp message'
  });
}
```

**Current Behavior:** If WhatsApp send fails, API returns 500 and does not create message record.

### Step 2: Create Message Record

**Code (agent.controller.js lines 398-404):**
```javascript
const message = await ConversationMessage.create({
  conversationId: conversation._id,
  direction: 'outbound',
  text: text.trim(),
  userId: conversation.userId,
  agentId: agent._id
});
```

**Fields Stored:**
- `conversationId` — Parent conversation
- `direction` — `'outbound'` (from agent to customer)
- `text` — Trimmed message text
- `userId` — Customer ID
- `agentId` — Authenticated agent ID (from `req.agent`)

**Current Behavior:** Message persisted after successful WhatsApp send.

### Step 3: Update Conversation

**Code (agent.controller.js lines 406-422):**

**Updated Fields:**
- `conversation.lastMessageAt = now`
- `conversation.lastOutboundAt = now`
- `conversation.lastMessagePreview = text.trim().substring(0, 100)`
- `conversation.lastMessageDirection = 'outbound'`
- `conversation.unreadCount = 0`

**Workflow Status Transition:**

**Code (agent.controller.js lines 416-420):**
```javascript
if (conversation.workflowStatus === 'new') {
  conversation.workflowStatus = 'in_progress';
  conversation.firstAgentReplyAt = now;
}
```

**Current Behavior:** First agent reply transitions from `'new'` to `'in_progress'`.

### Step 4: Emit Socket.IO Events

**Code (agent.controller.js lines 428-441):**

**Events Emitted:**
1. `message:new` — New message created
2. `conversation:updated` — Conversation state changed

**Target Room:** `'agents'`

**Payload:**
- Populated message object
- Populated conversation object

**Current Behavior:** Events emitted if Socket.IO instance available (`req.app.get('io')`).

---

## Success Response (200)

```json
{
  "success": true,
  "message": {
    "_id": "507f1f77bcf86cd799439015",
    "conversationId": "507f1f77bcf86cd799439011",
    "direction": "outbound",
    "text": "I can help you with that. What year is your Toyota?",
    "userId": {
      "_id": "507f191e810c19729de860ea",
      "phone": "972557700847"
    },
    "agentId": {
      "_id": "507f1f77bcf86cd799439012",
      "name": "John Doe",
      "email": "john@example.com"
    },
    "createdAt": "2024-11-25T10:16:00.000Z",
    "updatedAt": "2024-11-25T10:16:00.000Z"
  }
}
```

**Current Behavior:** Returns created message with populated fields.

---

## Error Responses

**400 — Missing Text:**
```json
{
  "success": false,
  "error": "Message text is required"
}
```

**400 — Closed Conversation:**
```json
{
  "success": false,
  "error": "Cannot reply to closed conversation"
}
```

**404 — Conversation Not Found:**
```json
{
  "success": false,
  "error": "Conversation not found"
}
```

**500 — WhatsApp Send Failed:**
```json
{
  "success": false,
  "error": "Failed to send WhatsApp message"
}
```

**500 — Database Error:**
```json
{
  "success": false,
  "error": "Failed to send reply"
}
```

---

## Messaging Provider Selection

**Service:** `src/services/agent.messaging.service.js`

**Provider Determination:**

**Code (agent.messaging.service.js lines 20-21):**
```javascript
const providerName = config.messagingProvider || 'meta';
```

**Current Behavior:** Uses same provider as bot messages (configured at startup via `MESSAGING_PROVIDER` env var).

---

## Meta Provider Message Sending

**Code (agent.messaging.service.js lines 46-84):**

**API Endpoint:**
```
POST https://graph.facebook.com/v21.0/{phoneNumberId}/messages
```

**Authorization:** `Bearer {accessToken}`

**Payload:**
```json
{
  "messaging_product": "whatsapp",
  "recipient_type": "individual",
  "to": "972557700847",
  "type": "text",
  "text": {
    "body": "Message text"
  }
}
```

**Current Behavior:**
- Uses `fetch()` to call Meta Graph API
- Returns message ID from response
- Throws error on non-2xx response

---

## Twilio Provider Message Sending

**Code (agent.messaging.service.js lines 89-132):**

**SDK:** `twilio` npm package

**Phone Number Formatting:**
- **From:** `whatsapp:+{twilioWhatsappNumber}`
- **To:** `whatsapp:+{customerPhone}`

**Code (agent.messaging.service.js lines 100-111):**
```javascript
const twilioFrom = whatsappNumber.startsWith('whatsapp:')
  ? whatsappNumber
  : `whatsapp:+${whatsappNumber}`;
  
const phoneWithPlus = recipientPhone.startsWith('+')
  ? recipientPhone
  : `+${recipientPhone}`;
const twilioTo = phoneWithPlus.startsWith('whatsapp:')
  ? phoneWithPlus
  : `whatsapp:${phoneWithPlus}`;
```

**API Call:**
```javascript
const message = await client.messages.create({
  from: twilioFrom,
  to: twilioTo,
  body: messageText
});
```

**Current Behavior:** Returns Twilio message SID.

---

## Message Persistence

**Model:** `ConversationMessage`

**Schema Fields (from code):**
- `conversationId` — ObjectId reference to Conversation
- `direction` — `'inbound'` or `'outbound'`
- `text` — Message content
- `userId` — ObjectId reference to User
- `agentId` — ObjectId reference to Agent (nullable)
- `createdAt` — Timestamp
- `updatedAt` — Timestamp

**Current Behavior:** All messages stored regardless of provider.

---

## Unread Count Reset

**Code (agent.controller.js line 413):**
```javascript
conversation.unreadCount = 0; // Reset unread - agent has responded to all messages
```

**Current Behavior:** Agent reply resets unread counter to zero (agent's response acknowledges all previous customer messages).

---

## lastOutboundAt Tracking

**Code (agent.controller.js line 410):**
```javascript
conversation.lastOutboundAt = now; // Track when agent last replied
```

**Purpose:** Used for "no answer" detection (Topic 10).

**Current Behavior:** Updated on every agent reply.

---

## First Reply Tracking

**Code (agent.controller.js lines 416-420):**
```javascript
if (conversation.workflowStatus === 'new') {
  conversation.workflowStatus = 'in_progress';
  conversation.firstAgentReplyAt = now;
  console.log(`[AgentAPI] 📊 First agent reply - workflowStatus: 'new' → 'in_progress'`);
}
```

**Fields Set:**
- `conversation.firstAgentReplyAt` — Timestamp of first agent message
- `conversation.workflowStatus` — Transitions from `'new'` to `'in_progress'`

**Current Behavior:** Only set once (subsequent replies do not overwrite).

---

## Message Preview Truncation

**Code (agent.controller.js line 411):**
```javascript
conversation.lastMessagePreview = text.trim().substring(0, 100);
```

**Current Behavior:** Preview truncated to 100 characters for display in conversation list.

---

## Atomic vs Non-Atomic

The message send operation is not atomic.

**Sequence:**
1. Send WhatsApp message (external API call)
2. Create message record (database write)
3. Update conversation (database write)
4. Emit Socket.IO events

If database write fails after WhatsApp sent, customer receives message but no record exists. WhatsApp message cannot be unsent.

---

## SAFE_SEND Mode

**Not Enforced for Agent Replies:**

**Code:** No `checkRecipientAllowed()` call in `sendReply()`.

**Current Behavior:** Agents can send to any phone number in a conversation, regardless of `SAFE_SEND` configuration (conversation already created by bot, which handled SAFE_SEND check).

---

## Related Files

- **Route:** `src/routes/agent.routes.js`
- **Controller:** `src/controllers/agent.controller.js`
- **Service:** `src/services/agent.messaging.service.js`
- **Models:** `src/models/ConversationMessage.js`, `src/models/Conversation.js`
- **Providers:** `src/providers/MetaProvider.js`, `src/providers/TwilioProvider.js` (not used directly by agent service)

