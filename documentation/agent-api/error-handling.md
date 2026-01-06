# Agent API — Error Handling

**Last Updated:** January 5, 2026

---

## Error Response Format

**Standard Structure:**
```json
{
  "success": false,
  "error": "Error message string"
}
```

**Pattern:** All error responses include `success: false` and descriptive `error` field.

---

## HTTP Status Codes

### 400 Bad Request

**Conditions:**
- Missing required fields
- Invalid parameter values
- Invalid data format
- Business logic constraint violated

**Examples:**
- Missing email or password in login
- Invalid `status` parameter (`'open'` or `'closed'` only)
- Invalid ObjectId format
- Cannot reply to closed conversation
- Cannot assign to inactive agent

### 401 Unauthorized

**Conditions:**
- Missing `Authorization` header
- Invalid JWT token
- Expired JWT token
- Agent not found in database

**Examples:**
```json
{
  "success": false,
  "error": "Authentication required"
}
```

```json
{
  "success": false,
  "error": "Invalid or expired token"
}
```

```json
{
  "success": false,
  "error": "Agent not found"
}
```

### 403 Forbidden

**Conditions:**
- Valid authentication but insufficient permissions
- Agent account inactive

**Example:**
```json
{
  "success": false,
  "error": "Agent account is inactive"
}
```

**Current Behavior:** Only used for inactive agent accounts. No other permission checks implemented.

### 404 Not Found

**Conditions:**
- Conversation ID does not exist
- Agent ID does not exist
- Requested resource not in database

**Examples:**
```json
{
  "success": false,
  "error": "Conversation not found"
}
```

```json
{
  "success": false,
  "error": "Agent not found"
}
```

### 500 Internal Server Error

**Conditions:**
- Database errors
- External API failures (WhatsApp send)
- Unexpected exceptions
- Authentication system failures

**Examples:**
```json
{
  "success": false,
  "error": "Failed to list conversations"
}
```

```json
{
  "success": false,
  "error": "Failed to send WhatsApp message"
}
```

```json
{
  "success": false,
  "error": "Login failed"
}
```

---

## Error Handling Patterns

### Try-Catch Wrappers

**Code Pattern (agent.controller.js):**
```javascript
export async function listConversations(req, res) {
  try {
    // Main logic
    return res.status(200).json({ success: true, /* ... */ });
  } catch (error) {
    console.error('[AgentAPI] Error listing conversations:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to list conversations'
    });
  }
}
```

**Current Behavior:**
- Every controller function wrapped in try-catch
- Logs error with `[AgentAPI]` prefix
- Returns generic error message (does not expose internal details)

### Validation Before Processing

**Code Pattern (agent.controller.js lines 158-164):**
```javascript
if (!['open', 'closed'].includes(status)) {
  return res.status(400).json({
    success: false,
    error: 'Invalid status. Must be "open" or "closed"'
  });
}
```

**Current Behavior:**
- Input validation before database queries
- Early return with 400 status
- Specific error message describing the problem

### Resource Existence Checks

**Code Pattern (agent.controller.js lines 261-266):**
```javascript
const conversation = await Conversation.findById(conversationId);

if (!conversation) {
  return res.status(404).json({
    success: false,
    error: 'Conversation not found'
  });
}
```

**Current Behavior:**
- Check resource exists after query
- Return 404 if not found
- Continue processing if found

### Business Logic Validation

**Code Pattern (agent.controller.js lines 379-384):**
```javascript
if (conversation.status !== 'open') {
  return res.status(400).json({
    success: false,
    error: 'Cannot reply to closed conversation'
  });
}
```

**Current Behavior:**
- Validate business rules
- Return 400 with specific constraint message
- Prevents invalid state transitions

---

## Authentication vs Authorization Errors

### Authentication Errors (401)

**Meaning:** Identity not verified

**Middleware:** `requireAgentAuth` in `src/middleware/agentAuth.js`

**Code (agentAuth.js lines 20-36):**
```javascript
if (!token) {
  return res.status(401).json({
    success: false,
    error: 'Authentication required'
  });
}

const decoded = verifyToken(token);
if (!decoded) {
  return res.status(401).json({
    success: false,
    error: 'Invalid or expired token'
  });
}
```

**Current Behavior:** Middleware returns 401 before reaching route handler.

### Authorization Errors (403)

**Meaning:** Identity verified but action not allowed

**Code (agentAuth.js lines 48-54):**
```javascript
if (!agent.isActive) {
  return res.status(403).json({
    success: false,
    error: 'Agent account is inactive'
  });
}
```

**Current Behavior:** Only used for inactive agents. No role-based permission checks.

---

## Validation Error Details

### ObjectId Validation

**Code (agent.controller.js lines 169-176):**
```javascript
if (!mongoose.Types.ObjectId.isValid(agentId)) {
  return res.status(400).json({
    success: false,
    error: 'Invalid agentId. Must be a valid ObjectId'
  });
}
```

**Current Behavior:** MongoDB ObjectId format validated before query.

### Enum Validation

**Code (agent.controller.js lines 131-137):**
```javascript
const validWorkflowStatuses = ['new', 'in_progress', 'no_answer', 'won', 'lost'];
if (workflowStatus && !validWorkflowStatuses.includes(workflowStatus)) {
  return res.status(400).json({
    success: false,
    error: `Invalid workflowStatus. Must be one of: ${validWorkflowStatuses.join(', ')}`
  });
}
```

**Current Behavior:** Lists valid values in error message.

### Pagination Limits

**Code (agent.controller.js line 125):**
```javascript
const pageSize = Math.min(parseInt(req.query.pageSize || '20', 10), 100);
```

**Current Behavior:** Silently clamps to max 100 (no error returned).

---

## Error Logging

### Console Logging Pattern

**All errors logged with:**
- Prefix: `[AgentAPI]` or `[AgentAuth]`
- Context: Function name or operation
- Details: Error message or stack trace

**Examples:**

**Info Level:**
```javascript
console.log(`[AgentAPI] Listing conversations - status: ${status}, page: ${page}`);
```

**Warning Level:**
```javascript
console.warn(`[AgentAPI] ⚠️  Conversation ${conversation._id} has undefined workflowStatus`);
```

**Error Level:**
```javascript
console.error('[AgentAPI] Error listing conversations:', error);
```

**Current Behavior:** All logs to stdout (no separate error log file).

---

## External API Failures

### WhatsApp Send Failure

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

**Current Behavior:**
- External API error logged with details
- Generic error returned to frontend
- No message record created if send fails

### Database Query Failures

**Code Pattern:**
```javascript
} catch (error) {
  console.error('[AgentAPI] Error getting conversation:', error);
  return res.status(500).json({
    success: false,
    error: 'Failed to get conversation'
  });
}
```

**Current Behavior:**
- Database errors caught by top-level try-catch
- Generic error message returned
- Stack trace logged to console

---

## Fallback Behavior

### Legacy Data Normalization

**Code (agent.controller.js lines 202-227):**

**Pattern:** Defensive defaults for missing fields

**Example:**
```javascript
if (conversation.workflowStatus === null || conversation.workflowStatus === undefined) {
  console.warn(`[AgentAPI] ⚠️  Conversation ${conversation._id} has undefined workflowStatus, defaulting to 'new'`);
  conversation.workflowStatus = 'new';
}
```

**Current Behavior:**
- Does not return error
- Logs warning
- Applies default value
- Continues processing

### Missing Populated Fields

**Code (agent.controller.js lines 208-226):**

**If `lastMessageDirection` undefined:**
- Query last message from database
- Derive direction from message
- Default to `'inbound'` if no messages

**Current Behavior:** Fallback query executed synchronously (blocks response).

---

## No Partial Success

**Pattern:** All-or-nothing responses

**Examples:**

**List Conversations:**
- Returns all items or error
- No partial results if some conversations fail to populate

**Send Reply:**
- WhatsApp send + database write + Socket.IO emit
- If any step fails, returns error (but WhatsApp send cannot be rolled back)

---

## Error Message Verbosity

### User-Facing Messages

**Pattern:** Generic, safe messages

**Examples:**
- `"Failed to list conversations"`
- `"Authentication required"`
- `"Invalid status. Must be \"open\" or \"closed\""`

**Current Behavior:** Does not expose:
- Database schema details
- Stack traces
- Internal variable names
- Environment configuration

### Log Messages

**Pattern:** Detailed, diagnostic information

**Examples:**
```javascript
console.error('[AgentAPI] Error in login:', error);
console.log(`[AgentAPI] Agent ${agent.email} sending reply to conversation: ${conversationId}`);
```

**Current Behavior:** Logs include:
- Agent emails (sanitized in responses)
- Conversation IDs
- Error objects with stack traces
- Request parameters

---

## Security-Sensitive Errors

### Password Validation

**Code (auth.controller.js lines 35-40, 54-60):**

**Same error for:**
- Agent not found
- Wrong password

**Message:** `"Invalid email or password"`

**Current Behavior:** Prevents email enumeration attacks.

### Token Verification

**Code (agentAuth.js lines 28-36):**

**Same error for:**
- Expired token
- Invalid signature
- Malformed token

**Message:** `"Invalid or expired token"`

**Current Behavior:** Does not reveal specific token issue.

---

## Idempotency

**Not Implemented:**

**Assign Conversation:**
- Multiple requests with same agent ID execute multiple saves
- Code comment (agent.controller.js line 667): "Always save, even if the value didn't change"

**Send Reply:**
- No deduplication
- Multiple identical requests create multiple messages and send multiple WhatsApp messages

---

## Related Files

- **Controllers:** `src/controllers/agent.controller.js`, `src/controllers/auth.controller.js`
- **Middleware:** `src/middleware/agentAuth.js`
- **Services:** `src/services/agent.messaging.service.js`

