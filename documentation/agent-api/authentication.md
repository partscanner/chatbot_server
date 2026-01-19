# Agent API — Authentication

**Last Updated:** January 5, 2026

---

## Authentication Mechanism

**Type:** JWT (JSON Web Tokens)

**Flow:** Login endpoint returns token, subsequent requests include token in `Authorization` header.

---

## Login Endpoint

**Route:** `POST /auth/login`

**Request Body:**
```json
{
  "email": "agent@example.com",
  "password": "plaintext_password"
}
```

**Validation:**
1. Check email and password provided
2. Find agent by email (case-insensitive)
3. Verify agent exists
4. Check `agent.isActive === true`
5. Compare password against bcrypt hash
6. Generate JWT token if valid

**Success Response (200):**
```json
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "agent": {
    "id": "507f1f77bcf86cd799439011",
    "email": "agent@example.com",
    "name": "John Doe",
    "role": "agent",
    "isActive": true
  }
}
```

**Error Responses:**

**400 — Missing Credentials:**
```json
{
  "success": false,
  "error": "Email and password are required"
}
```

**401 — Invalid Credentials:**
```json
{
  "success": false,
  "error": "Invalid email or password"
}
```

**403 — Inactive Agent:**
```json
{
  "success": false,
  "error": "Agent account is inactive"
}
```

**Current Behavior:** Same error message for "agent not found" and "wrong password" to prevent email enumeration.

---

## Token Format

**Structure:** Standard JWT

**Payload:**
```json
{
  "agentId": "507f1f77bcf86cd799439011",
  "email": "agent@example.com",
  "role": "agent",
  "iat": 1609459200,
  "exp": 1641081600
}
```

**Signing:**
- **Secret:** `JWT_SECRET_DEV` or `JWT_SECRET_PROD` (from environment config)
- **Algorithm:** HS256 (HMAC SHA-256)
- **Expiration:** `JWT_EXPIRES_IN` environment variable (e.g., `'7d'`, `'24h'`)

**Code Path:** `src/utils/jwt.js`, `generateToken()` function

---

## Token Lifecycle

### Generation

**Code (auth.controller.js lines 63-67):**
```javascript
const token = generateToken({
  agentId: agent._id,
  email: agent.email,
  role: agent.role
});
```

**Current Behavior:** Token created on successful login, returned once. Not stored in database.

### Token Verification

**Code (jwt.js lines 41-54):**
```javascript
export function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (error) {
    // TokenExpiredError, JsonWebTokenError
    return null;
  }
}
```

**Current Behavior:**
- Valid token → returns decoded payload
- Expired token → returns `null`
- Invalid token → returns `null`

### Token Revocation

No token revocation mechanism exists.

Tokens remain valid until expiration even if:
- Agent password changed
- Agent deactivated (`isActive = false` check happens during verification)
- Agent deleted from database

---

## Authentication Enforcement

### Middleware

**File:** `src/middleware/agentAuth.js`

**Function:** `requireAgentAuth(req, res, next)`

**Enforcement Steps:**
1. Extract token from `Authorization` header
2. Verify token signature and expiration
3. Load agent from database using `decoded.agentId`
4. Check agent exists
5. Check `agent.isActive === true`
6. Attach agent to `req.agent`
7. Call `next()` to continue request

**Code (agentAuth.js lines 14-68):**
```javascript
export async function requireAgentAuth(req, res, next) {
  // Extract and verify token
  // Load and validate agent
  // Attach to req.agent
  // Continue to route handler
}
```

### Protected Routes

**All `/agent/*` routes:**

**Code (agent.routes.js line 24):**
```javascript
router.use(requireAgentAuth);
```

**Current Behavior:** Middleware applied globally to all routes in `agent.routes.js`.

**Also Protected:**
- `GET /auth/me` (explicitly uses middleware)

**Not Protected:**
- `POST /auth/login` (public endpoint)

---

## Authorization Header Format

**Required Format:**
```
Authorization: Bearer <token>
```

**Extraction:**

**Code (jwt.js lines 61-66):**
```javascript
export function extractTokenFromHeader(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  return authHeader.substring(7); // Remove 'Bearer ' prefix
}
```

**Invalid Formats:**
- Missing `Authorization` header → 401
- `Authorization: <token>` (no "Bearer" prefix) → 401
- `Authorization: bearer <token>` (lowercase) → 401

---

## Get Current Agent Profile

**Route:** `GET /auth/me`

**Requires:** Valid `Authorization` header

**Response (200):**
```json
{
  "success": true,
  "agent": {
    "id": "507f1f77bcf86cd799439011",
    "email": "agent@example.com",
    "name": "John Doe",
    "role": "agent",
    "isActive": true
  }
}
```

**Current Behavior:** Returns agent attached to `req.agent` by middleware.

**Code (auth.controller.js lines 94-113):**
```javascript
export async function getMe(req, res) {
  const agent = req.agent; // Already authenticated
  return res.status(200).json({
    success: true,
    agent: agent.toPublicProfile()
  });
}
```

---

## Password Storage

**Hashing:** bcrypt with salt rounds = 10

**Code (Agent.js lines 48-61):**
```javascript
agentSchema.pre('save', async function(next) {
  if (!this.isModified('passwordHash')) {
    return next();
  }
  const salt = await bcrypt.genSalt(10);
  this.passwordHash = await bcrypt.hash(this.passwordHash, salt);
  next();
});
```

**Current Behavior:**
- Password hashed automatically before save
- Field name: `passwordHash` (not `password`)
- `select: false` in schema (excluded from queries by default)

**Password Verification:**

**Code (Agent.js lines 68-76):**
```javascript
agentSchema.methods.comparePassword = async function(candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.passwordHash);
};
```

---

## Agent Model Fields

**Schema:** `src/models/Agent.js`

**Fields:**
- `email` — String, unique, lowercase, indexed
- `name` — String
- `passwordHash` — String, `select: false`
- `role` — Enum: `'agent'` or `'admin'`
- `isActive` — Boolean, default `true`
- `createdAt`, `updatedAt` — Timestamps

**Public Profile:**

**Code (Agent.js lines 82-90):**
```javascript
agentSchema.methods.toPublicProfile = function() {
  return {
    id: this._id,
    email: this.email,
    name: this.name,
    role: this.role,
    isActive: this.isActive
  };
};
```

**Current Behavior:** `passwordHash` never included in API responses.

---

## Error Responses

### 401 Unauthorized

**Conditions:**
- No `Authorization` header
- Invalid token format
- Expired token
- Invalid token signature
- Agent not found in database

**Response:**
```json
{
  "success": false,
  "error": "Authentication required" | "Invalid or expired token" | "Agent not found"
}
```

### 403 Forbidden

**Conditions:**
- Valid token but `agent.isActive === false`

**Response:**
```json
{
  "success": false,
  "error": "Agent account is inactive"
}
```

### 500 Internal Server Error

**Conditions:**
- Token generation fails
- Database error during agent lookup
- bcrypt comparison error

**Response:**
```json
{
  "success": false,
  "error": "Authentication error" | "Login failed"
}
```

---

## Token Security

**Secret Storage:** Environment variable (`JWT_SECRET_DEV`/`JWT_SECRET_PROD`)

**Secret Validation:** Fail-fast if secret missing (Topic 4)

**Minimum Length:** Code comment states "min 32 chars" but not enforced at startup

**Transmission:** Token sent in `Authorization` header (not in URL or cookies)

**Token Refresh:** No refresh mechanism. Tokens expire after `JWT_EXPIRES_IN` duration. Agent must re-login after token expires.

---

## Authentication Flow Summary

```
1. Agent enters email + password in dashboard
   ↓
2. POST /auth/login
   ↓
3. Backend validates credentials
   ↓
4. Generate JWT token
   ↓
5. Return token + agent profile
   ↓
6. Dashboard stores token (e.g., localStorage)
   ↓
7. Subsequent requests include: Authorization: Bearer <token>
   ↓
8. Middleware extracts + verifies token
   ↓
9. Agent loaded from DB and checked for isActive
   ↓
10. Agent attached to req.agent
    ↓
11. Route handler processes request
```

---

## Related Files

- **Routes:** `src/routes/auth.routes.js`, `src/routes/agent.routes.js`
- **Controllers:** `src/controllers/auth.controller.js`
- **Middleware:** `src/middleware/agentAuth.js`
- **Utils:** `src/utils/jwt.js`
- **Model:** `src/models/Agent.js`

