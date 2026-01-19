# Agent API — Conversation Endpoints

**Last Updated:** January 5, 2026

---

## List Conversations

**Route:** `GET /agent/conversations`

**Authentication:** Required

### Query Parameters

**Pagination:**
- `page` — Page number (1-indexed), default: `1`
- `pageSize` — Items per page, default: `20`, max: `100`

**Filters:**
- `status` — `'open'` or `'closed'`, default: `'open'`
- `workflowStatus` — `'new'` | `'in_progress'` | `'no_answer'` | `'won'` | `'lost'`
- `agentId` — Filter by assigned agent (MongoDB ObjectId)
- `mine` — If `'true'`, filter by current authenticated agent

### Workflow Status Filter Logic

**Code (agent.controller.js lines 142-155):**

**If `workflowStatus` is `'new'`, `'in_progress'`, or `'no_answer'`:**
- Forces `status='open'`
- Filters by `workflowStatus`

**If `workflowStatus` is `'won'` or `'lost'`:**
- Ignores `status` parameter
- Filters only by `workflowStatus`

**If `workflowStatus` not provided:**
- Uses `status` parameter for filtering

**Current Behavior:** Workflow status takes precedence over status parameter.

### Success Response (200)

```json
{
  "success": true,
  "items": [
    {
      "_id": "507f1f77bcf86cd799439011",
      "userId": {
        "_id": "507f191e810c19729de860ea",
        "phone": "972557700847",
        "language": "he"
      },
      "userPhone": "972557700847",
      "status": "open",
      "workflowStatus": "in_progress",
      "lastMessageAt": "2024-11-25T10:30:00.000Z",
      "lastMessagePreview": "I need a front bumper for my Toyota",
      "lastMessageDirection": "inbound",
      "unreadCount": 2,
      "plate": "1234567",
      "vehicle": {
        "make": "טויוטה",
        "model": "קורולה",
        "year": 2018,
        "color": "לבן"
      },
      "partDescription": "front bumper",
      "assignedAgent": {
        "_id": "507f1f77bcf86cd799439012",
        "name": "John Doe",
        "email": "john@example.com",
        "role": "agent"
      },
      "createdAt": "2024-11-25T10:15:00.000Z",
      "updatedAt": "2024-11-25T10:30:00.000Z"
    }
  ],
  "page": 1,
  "pageSize": 20,
  "total": 42
}
```

**Response Key:** `items` (not `conversations`)

**Code Comment (agent.routes.js line 53):**
"NOTE: The conversations array is under the key 'items' (not 'conversations')."

### Conversation Object Fields

**Identity:**
- `_id` — MongoDB ObjectId
- `userId` — Populated with `phone`, `language`
- `userPhone` — Customer phone number (denormalized)

**Status:**
- `status` — `'open'` or `'closed'`
- `workflowStatus` — `'new'` | `'in_progress'` | `'no_answer'` | `'won'` | `'lost'`

**Messages:**
- `lastMessageAt` — ISO date of last message
- `lastMessagePreview` — Text preview (max 100 chars)
- `lastMessageDirection` — `'inbound'` or `'outbound'`
- `unreadCount` — Number of unread messages from customer

**Vehicle:**
- `plate` — License plate (nullable)
- `vehicle` — Object with `make`, `model`, `year`, `color` (nullable)
- `partDescription` — Customer's part request (nullable)

**Assignment:**
- `assignedAgent` — Populated with `_id`, `name`, `email`, `role` (nullable)

**Timestamps:**
- `createdAt` — Conversation creation time
- `updatedAt` — Last modification time

### Legacy Data Handling

**Code (agent.controller.js lines 202-227):**

**`workflowStatus` Undefined:**
- Defaults to `'new'`
- Logs warning

**`lastMessageDirection` Undefined:**
- Queries last message from database
- Derives direction from message
- Defaults to `'inbound'` if no messages

**Current Behavior:** Defensive normalization for conversations created before fields added to schema.

### Error Responses

**400 — Invalid Status:**
```json
{
  "success": false,
  "error": "Invalid status. Must be \"open\" or \"closed\""
}
```

**400 — Invalid Workflow Status:**
```json
{
  "success": false,
  "error": "Invalid workflowStatus. Must be one of: new, in_progress, no_answer, won, lost"
}
```

**400 — Invalid Agent ID:**
```json
{
  "success": false,
  "error": "Invalid agentId. Must be a valid ObjectId"
}
```

**500 — Server Error:**
```json
{
  "success": false,
  "error": "Failed to list conversations"
}
```

### Sorting

**Code (agent.controller.js line 190):**
```javascript
.sort({ lastMessageAt: -1 })
```

**Current Behavior:** Conversations sorted by most recent message first.

---

## Get Conversation Details

**Route:** `GET /agent/conversations/:id`

**Authentication:** Required

**Path Parameter:**
- `:id` — Conversation MongoDB ObjectId

### Success Response (200)

```json
{
  "success": true,
  "conversation": {
    "_id": "507f1f77bcf86cd799439011",
    "userId": {
      "_id": "507f191e810c19729de860ea",
      "phone": "972557700847",
      "language": "he",
      "lastPlate": "1234567",
      "lastVehicle": {
        "plate": "1234567",
        "make": "טויוטה",
        "model": "קורולה",
        "year": 2018,
        "color": "לבן"
      }
    },
    "userPhone": "972557700847",
    "status": "open",
    "workflowStatus": "in_progress",
    "lastMessageAt": "2024-11-25T10:30:00.000Z",
    "lastMessagePreview": "I need a front bumper",
    "unreadCount": 2,
    "plate": "1234567",
    "vehicle": { /* ... */ },
    "partDescription": "front bumper",
    "assignedAgent": { /* ... */ },
    "createdAt": "2024-11-25T10:15:00.000Z",
    "updatedAt": "2024-11-25T10:30:00.000Z"
  }
}
```

**Populated Fields:**
- `userId` — Includes `phone`, `language`, `lastPlate`, `lastVehicle` (more than list endpoint)
- `assignedAgent` — Includes `_id`, `name`, `email`, `role`

**Current Behavior:** Returns single conversation object (not array).

### Error Responses

**404 — Not Found:**
```json
{
  "success": false,
  "error": "Conversation not found"
}
```

**500 — Server Error:**
```json
{
  "success": false,
  "error": "Failed to get conversation"
}
```

---

## Get Messages

**Route:** `GET /agent/conversations/:id/messages`

**Authentication:** Required

**Path Parameter:**
- `:id` — Conversation MongoDB ObjectId

### Query Parameters

**Pagination:**
- `before` — ISO date for cursor pagination (returns messages before this date)
- `limit` — Max messages to return, default: `50`, max: `100`

**Pattern:** Cursor-based pagination for infinite scroll (not page-based).

### Success Response (200)

```json
{
  "success": true,
  "messages": [
    {
      "_id": "507f1f77bcf86cd799439013",
      "conversationId": "507f1f77bcf86cd799439011",
      "direction": "inbound",
      "text": "I need a front bumper for my Toyota",
      "userId": {
        "_id": "507f191e810c19729de860ea",
        "phone": "972557700847"
      },
      "agentId": null,
      "createdAt": "2024-11-25T10:15:00.000Z",
      "updatedAt": "2024-11-25T10:15:00.000Z"
    },
    {
      "_id": "507f1f77bcf86cd799439014",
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
  ]
}
```

### Message Object Fields

**Identity:**
- `_id` — MongoDB ObjectId
- `conversationId` — Parent conversation ID

**Content:**
- `direction` — `'inbound'` (from customer) or `'outbound'` (from agent)
- `text` — Message text

**Participants:**
- `userId` — Populated with `phone`
- `agentId` — Populated with `name`, `email` (nullable for inbound messages)

**Timestamps:**
- `createdAt` — Message creation time
- `updatedAt` — Last modification time

### Sorting

**Code (agent.controller.js line 324):**
```javascript
.sort({ createdAt: 1 })
```

**Current Behavior:** Messages sorted ascending (oldest first) for chronological display.

### Error Responses

**404 — Conversation Not Found:**
```json
{
  "success": false,
  "error": "Conversation not found"
}
```

**500 — Server Error:**
```json
{
  "success": false,
  "error": "Failed to get messages"
}
```

---

## Close Conversation

**Route:** `PATCH /agent/conversations/:id/close`

**Authentication:** Required

**Path Parameter:**
- `:id` — Conversation MongoDB ObjectId

**Request Body:** None

### Success Response (200)

```json
{
  "success": true,
  "conversation": {
    "_id": "507f1f77bcf86cd799439011",
    "status": "closed",
    "unreadCount": 0,
    /* ...other fields */
  }
}
```

### Side Effects

**Conversation Changes:**
- `conversation.status = 'closed'`
- `conversation.unreadCount = 0`

**User Changes (code lines 500-510):**
- `user.mode = 'bot'`
- `user.state = 'idle'`
- `user.partDescription = null`
- Preserves `user.lastPlate` and `user.lastVehicle`

**Current Behavior:** User returned to bot mode for next incoming message.

**Socket.IO Event:**
- Emits `conversation:updated` to `'agents'` room

### Error Responses

**404 — Not Found:**
```json
{
  "success": false,
  "error": "Conversation not found"
}
```

**400 — Already Closed:**
```json
{
  "success": false,
  "error": "Conversation is already closed"
}
```

**500 — Server Error:**
```json
{
  "success": false,
  "error": "Failed to close conversation"
}
```

---

## Assign Conversation

**Route:** `PATCH /agent/conversations/:id/assign`

**Authentication:** Required

**Path Parameter:**
- `:id` — Conversation MongoDB ObjectId

**Request Body:**
```json
{
  "assignedAgentId": "507f1f77bcf86cd799439012"
}
```

or

```json
{
  "assignedAgentId": null
}
```

**Backward Compatibility:** Also accepts `{ "agentId": "..." }`.

### Assign Behavior

**If `assignedAgentId` is valid ObjectId:**
- Verify agent exists
- Verify `agent.isActive === true`
- Set `conversation.assignedAgent = assignedAgentId`

**If `assignedAgentId` is `null`, `undefined`, or `''`:**
- Set `conversation.assignedAgent = null`
- Unassigns conversation

### Success Response (200)

```json
{
  "success": true,
  "conversation": {
    "_id": "507f1f77bcf86cd799439011",
    "assignedAgent": {
      "_id": "507f1f77bcf86cd799439012",
      "name": "John Doe",
      "email": "john@example.com",
      "role": "agent"
    },
    /* ...other fields */
  }
}
```

**Socket.IO Event:**
- Emits `conversation:updated` to `'agents'` room

### Error Responses

**400 — Invalid Conversation ID:**
```json
{
  "success": false,
  "error": "Invalid conversation ID"
}
```

**400 — Invalid Agent ID:**
```json
{
  "success": false,
  "error": "Invalid assignedAgentId. Must be a valid ObjectId or null"
}
```

**400 — Inactive Agent:**
```json
{
  "success": false,
  "error": "Cannot assign to inactive agent"
}
```

**404 — Conversation Not Found:**
```json
{
  "success": false,
  "error": "Conversation not found"
}
```

**404 — Agent Not Found:**
```json
{
  "success": false,
  "error": "Agent not found"
}
```

**500 — Server Error:**
```json
{
  "success": false,
  "error": "Failed to assign conversation"
}
```

---

## Update Workflow Status

**Route:** `PATCH /agent/conversations/:id/workflow-status`

**Authentication:** Required

**Path Parameter:**
- `:id` — Conversation MongoDB ObjectId

**Request Body:**
```json
{
  "workflowStatus": "in_progress"
}
```

**Allowed Values:** `'in_progress'`, `'won'`, `'lost'`

**Not Allowed:** `'new'`, `'no_answer'` (system-managed)

### Behavior by Status

**`'in_progress'`:**
- Updates `conversation.workflowStatus` only
- Does not close conversation
- Use case: Reactivate from `'no_answer'`

**`'won'` or `'lost'`:**
- Updates `conversation.workflowStatus`
- Also closes conversation (`status = 'closed'`)
- Also resets user to bot mode (same as close endpoint)

**Code (agent.controller.js lines 756-771):**
```javascript
if (workflowStatus === 'won' || workflowStatus === 'lost') {
  conversation.status = 'closed';
  conversation.unreadCount = 0;
  
  user.mode = 'bot';
  user.state = 'idle';
  user.partDescription = null;
  await user.save();
}
```

### Success Response (200)

```json
{
  "success": true,
  "conversation": {
    "_id": "507f1f77bcf86cd799439011",
    "workflowStatus": "won",
    "status": "closed",
    /* ...other fields */
  }
}
```

**Socket.IO Event:**
- Emits `conversation:updated` to `'agents'` room

### Error Responses

**400 — Invalid Conversation ID:**
```json
{
  "success": false,
  "error": "Invalid conversation ID"
}
```

**400 — Invalid Workflow Status:**
```json
{
  "success": false,
  "error": "Invalid workflowStatus. Must be one of: in_progress, won, lost"
}
```

**404 — Not Found:**
```json
{
  "success": false,
  "error": "Conversation not found"
}
```

**500 — Server Error:**
```json
{
  "success": false,
  "error": "Failed to update workflow status"
}
```

---

## List Active Agents

**Route:** `GET /agent/agents`

**Authentication:** Required

**Purpose:** Populate agent assignment dropdown in frontend

### Success Response (200)

```json
{
  "success": true,
  "items": [
    {
      "id": "507f1f77bcf86cd799439012",
      "name": "John Doe",
      "email": "john@example.com",
      "role": "agent",
      "isActive": true
    },
    {
      "id": "507f1f77bcf86cd799439013",
      "name": "Jane Smith",
      "email": "jane@example.com",
      "role": "admin",
      "isActive": true
    }
  ]
}
```

**Filter:** Only agents where `isActive === true`

**Sorting:** Alphabetical by `name`

**Response Key:** `items` (not `agents`)

**Field Mapping:**

**Code (agent.controller.js lines 560-567):**
```javascript
const items = agents.map(agent => ({
  id: agent._id,  // Mapped from _id to id
  name: agent.name,
  email: agent.email,
  role: agent.role,
  isActive: agent.isActive
}));
```

### Error Response

**500 — Server Error:**
```json
{
  "success": false,
  "error": "Failed to list agents"
}
```

---

## Related Files

- **Routes:** `src/routes/agent.routes.js`
- **Controller:** `src/controllers/agent.controller.js`
- **Models:** `src/models/Conversation.js`, `src/models/ConversationMessage.js`, `src/models/Agent.js`

