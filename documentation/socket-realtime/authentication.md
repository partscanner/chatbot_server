# Socket.IO Realtime — Authentication

**Last Updated:** January 5, 2026

---

## Authentication Mechanism

Socket.IO connections require JWT authentication before any events are exchanged.

**Method:** JWT token passed in connection handshake

**Same auth as REST API:** Socket.IO uses identical JWT verification as HTTP endpoints (Topic 8)

---

## Connection Handshake

**Client sends:**
```javascript
io.connect(BACKEND_URL, {
  auth: {
    token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'
  }
});
```

**Server receives:** `socket.handshake.auth.token`

---

## Authentication Flow

**Code:** `src/services/socket.service.js` lines 30-69

**Sequence:**

### 1. Extract Token
```javascript
const token = socket.handshake.auth?.token;
```

**If missing:** Connection rejected with `'Authentication required'` error

### 2. Verify Token
```javascript
const decoded = verifyToken(token);
```

**Function:** `src/utils/jwt.js` — same function used by REST API middleware

**Returns:**
- Valid token → decoded payload `{ agentId, email, role, iat, exp }`
- Invalid/expired → `null`

**If invalid:** Connection rejected with `'Invalid or expired token'` error

### 3. Load Agent
```javascript
const agent = await Agent.findById(decoded.agentId);
```

**If not found:** Connection rejected with `'Agent not found'` error

### 4. Check Active Status
```javascript
if (!agent.isActive) {
  return next(new Error('Agent account is inactive'));
}
```

**If inactive:** Connection rejected with `'Agent account is inactive'` error

### 5. Attach Agent Data
```javascript
socket.data.agentId = agent._id;
socket.data.agentEmail = agent.email;
```

**Purpose:** Agent identity available in all socket event handlers via `socket.data`

### 6. Allow Connection
```javascript
next();
```

Connection proceeds to `'connection'` event handler

---

## Middleware Registration

**Code:** `src/services/socket.service.js` line 30

```javascript
io.use(async (socket, next) => {
  // Authentication logic
});
```

**Execution:** Runs before every new connection (not per-event)

**Once authenticated:** All subsequent events from that socket are trusted

---

## Agent Identity Access

**In connection handler:**
```javascript
io.on('connection', (socket) => {
  const agentEmail = socket.data.agentEmail;
  const agentId = socket.data.agentId;
  
  console.log(`Agent connected: ${agentEmail}`);
});
```

**Available in all event handlers:**
```javascript
socket.on('agent:subscribeConversation', (data) => {
  const email = socket.data.agentEmail; // Available here
});
```

---

## Authentication Failure Behavior

**Client perspective:**
- Connection attempt fails
- Socket.IO client receives error event
- Error message returned: `'Authentication required'` or `'Invalid or expired token'` or `'Agent not found'` or `'Agent account is inactive'`

**Server perspective:**
- Logs rejection reason: `'[AgentSocket] Connection rejected: ...'`
- Socket never reaches `'connection'` handler
- No room membership, no events received

---

## Token Expiration

**During connection:**
- Token checked only during initial handshake
- Once connected, socket remains open until disconnect or server shutdown

**After connection established:**
- Expired token doesn't disconnect active socket
- Agent can continue receiving events
- REST API calls will fail with 401 (token expired)

**Reconnection required if:**
- Agent closes browser tab
- Network interruption
- Server restart
- Token expired before reconnect → new login required

---

## No Token Refresh

Socket.IO does not implement token refresh.

**Current behavior:**
- Agent logs in, receives JWT with expiration
- Socket connects with that JWT
- If token expires during active session, socket remains connected
- If agent refreshes page or reconnects, expired token rejected

**Implication:** Agent must re-login via REST API to get new token

---

## Security Properties

**Same as REST API:**
- HTTPS enforced in production (WebSocket over TLS)
- JWT signed with HS256 algorithm
- Secret stored in environment variable
- Token includes agent ID, email, role
- Database lookup on every connection (no cached credentials)

**Additional Socket.IO security:**
- CORS enforced on connection handshake
- Connection rejected if origin not in allowlist
- No broadcast to unauthenticated sockets (all sockets in `'agents'` room are authenticated)

---

## Logging

**Successful authentication:**
```
[AgentSocket] ✅ Agent authenticated: agent@example.com
[AgentSocket] Agent connected: agent@example.com (abc123)
```

**Rejected connection:**
```
[AgentSocket] Connection rejected: No token provided
[AgentSocket] Connection rejected: Invalid token
[AgentSocket] Connection rejected: Agent not found
[AgentSocket] Connection rejected: Agent inactive
```

**Disconnect:**
```
[AgentSocket] Agent disconnected: agent@example.com (abc123) - transport close
```

---

## Comparison with REST API Auth

| Aspect | REST API (`requireAgentAuth`) | Socket.IO Auth |
|--------|------------------------------|----------------|
| **Method** | `Authorization: Bearer <token>` header | `auth: { token }` in handshake |
| **Timing** | Every HTTP request | Once per connection |
| **Token verification** | `verifyToken()` from `jwt.js` | Same function |
| **Agent loading** | `Agent.findById()` | Same query |
| **Active check** | Every request | Only during handshake |
| **Identity storage** | `req.agent` | `socket.data.agentId` / `socket.data.agentEmail` |
| **Failure response** | HTTP 401 JSON | Socket error event |

---

## Code References

**Files:**
- `src/services/socket.service.js` (lines 30-69) — Socket auth middleware
- `src/utils/jwt.js` (lines 41-54) — `verifyToken()` function
- `src/models/Agent.js` — Agent model with `isActive` field
- `src/middleware/agentAuth.js` — REST API equivalent for comparison

