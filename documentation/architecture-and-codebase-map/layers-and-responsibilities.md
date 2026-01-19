# Architecture & Codebase Map — Layers and Responsibilities

**Last Updated:** January 2, 2026

---

## Layered Architecture

The codebase follows a traditional layered architecture with clear separation of concerns:

```
┌─────────────────────────────────────┐
│          HTTP Layer                 │  Routes + Controllers
│  (Request/Response handling)        │
├─────────────────────────────────────┤
│        Business Logic Layer         │  Services
│  (Orchestration, workflows)         │
├─────────────────────────────────────┤
│         Data Access Layer           │  Models + Providers
│  (Database, External APIs)          │
├─────────────────────────────────────┤
│       Infrastructure Layer          │  Queue, Redis, Events, Config
│  (Cross-cutting concerns)           │
└─────────────────────────────────────┘
```

---

## Layer 1: HTTP Layer (Routes + Controllers)

**Folders:** `src/routes/`, `src/controllers/`

### Routes
**Responsibility:** Define API surface

**What Routes Do:**
- Declare HTTP method and path
- Bind controller functions
- Apply middleware (auth, validation)

**Example:** `src/routes/whatsapp.routes.js`
```javascript
router.get('/webhook', verifyWebhook);
router.post('/webhook', handleWebhook);
```

### Controllers
**Responsibility:** Handle HTTP request/response cycle

**What Controllers Do:**
- Extract data from request (body, query, params, headers)
- Validate input format
- Call service layer with parsed data
- Format response (JSON, status codes)
- Handle HTTP-specific errors (400, 401, 404, 500)

**What Controllers Do NOT Do:**
- Implement business logic
- Access database directly
- Call external APIs directly
- Make decisions about workflow

**Example Files:**
- `src/controllers/whatsapp.controller.js` — `verifyWebhook()`, `handleWebhook()`
- `src/controllers/agent.controller.js` — `getConversations()`, `sendMessage()`, `updateWorkflowStatus()`
- `src/controllers/auth.controller.js` — `login()`, `logout()`

---

## Layer 2: Business Logic Layer (Services)

**Folder:** `src/services/`

**Responsibility:** Implement application logic and orchestrate operations

**What Services Do:**
- Implement domain logic and workflows
- Coordinate between models, providers, integrations
- Enforce business rules
- Validate domain constraints (beyond format validation)
- Emit events
- Enqueue background jobs
- Handle errors and retries
- Log business-level operations

**What Services Do NOT Do:**
- Handle HTTP requests/responses
- Know about request/response formats
- Return HTTP status codes

**Example Files:**
- `src/services/conversation.service.js` — Bot state machine logic
- `src/services/human.handoff.service.js` — Handoff workflow
- `src/services/vehicle.service.js` — Vehicle lookup orchestration
- `src/services/notification.service.js` — Notification coordination

**Typical Service Function:**
```javascript
export async function createHandoffConversation(user, messageBody, handoffMessage, requestId) {
  // Business logic:
  // 1. Check for existing conversation
  // 2. Create/update Conversation record
  // 3. Create ConversationMessage
  // 4. Emit Socket.IO event
  // 5. Return result
}
```

**Services May Call:**
- Other services
- Models
- Providers
- Integrations
- Utils
- Config

---

## Layer 3: Data Access Layer

**Folders:** `src/models/`, `src/providers/`, `src/integrations/`

### Models
**Responsibility:** Database schema and data operations

**What Models Do:**
- Define Mongoose schemas
- Define database indexes
- Implement data validation (schema level)
- Provide instance methods (e.g., `user.upsertVehicle()`)
- Provide static query methods (e.g., `User.findOrCreateByPhone()`)
- Define pre/post hooks

**What Models Do NOT Do:**
- Implement business workflows
- Call external APIs
- Emit events
- Know about HTTP

**Example Files:**
- `src/models/User.js`
- `src/models/Session.js`
- `src/models/Conversation.js`

### Providers
**Responsibility:** Abstract external service APIs behind unified interface

**What Providers Do:**
- Implement external API calls
- Handle provider-specific authentication
- Parse provider-specific responses
- Convert between internal and external formats
- Implement provider-specific retry logic

**Pattern:** Abstract base class with concrete implementations

**Example:**
- `src/providers/MessagingProvider.js` — Base class
- `src/providers/MetaProvider.js` — Meta WhatsApp Cloud API
- `src/providers/TwilioProvider.js` — Twilio WhatsApp API

**Selected At Runtime:** Via environment variable

### Integrations
**Responsibility:** External service clients

**What Integrations Do:**
- Call third-party APIs (n8n, government API via vehicle service)
- Handle integration-specific errors
- Format requests/responses

**Example:**
- `src/integrations/n8n/` — n8n workflow API client

**Difference From Providers:** Providers abstract interchangeable services (messaging). Integrations wrap specific services.

---

## Layer 4: Infrastructure Layer

**Folders:** `src/infrastructure/`, `src/config/`, `src/middleware/`, `src/db/`

**Responsibility:** Cross-cutting concerns and application infrastructure

### Configuration (`src/config/`)
**What Config Does:**
- Load environment variables
- Validate configuration
- Provide singleton instances (e.g., messaging provider)
- Enforce runtime guards

**Example Files:**
- `src/config/env.js` — Environment loading with `envalid`
- `src/config/runtimeEnv.js` — Runtime configuration and guards
- `src/config/whatsapp.js` — Messaging provider singleton

### Infrastructure (`src/infrastructure/`)

**Queue (`infrastructure/queue/`):**
- BullMQ queue definition
- Worker implementation
- Job types and handlers
- Redis-backed async processing

**Events (`infrastructure/events/`):**
- Domain event pub/sub via Redis
- Event type constants
- Publisher and subscriber

**Redis (`infrastructure/redis/`):**
- Redis client singleton
- Used by queue, events, Socket.IO

### Middleware (`src/middleware/`)
**What Middleware Does:**
- Authentication and authorization
- Rate limiting
- Request ID tracking (via utils)
- Webhook signature verification

**Example Files:**
- `src/middleware/adminAuth.js`
- `src/middleware/agentAuth.js`
- `src/middleware/studioAuth.js`
- `src/middleware/rateLimit.ts`

### Database (`src/db/`)
**What DB Module Does:**
- Establish MongoDB connection
- Export connection for use by models

**File:** `src/db/conn.ts`

---

## Supporting Layers

### Utils (`src/utils/`)
**Responsibility:** Generic helper functions, no business logic

**What Utils Do:**
- Format/parse data
- Validate formats (e.g., license plates)
- Generate IDs/tokens
- Date/time operations

**What Utils Do NOT Do:**
- Access database
- Call external APIs
- Implement business logic
- Depend on services or models

**Example Files:**
- `src/utils/licensePlate.js`
- `src/utils/jwt.js`
- `src/utils/webhookParser.js`

### i18n (`src/i18n/`)
**Responsibility:** Internationalization

**What i18n Does:**
- Load translations (Hebrew/English)
- Resolve message keys
- Interpolate parameters

**Used By:** Services when sending messages

### Constants (`src/constants/`)
**Responsibility:** Static data

**Example:** `src/constants/whatsappButtons.js`

---

## Dependency Flow (Correct)

```
Routes → Controllers → Services → Models/Providers/Integrations → Infrastructure
    ↓         ↓            ↓              ↓                              ↓
  Utils    Utils        Utils          Utils                        Config
```

**Rules:**
- Upper layers depend on lower layers only
- Lower layers never depend on upper layers
- Utils can be used by any layer
- Config can be used by any layer
- Services can call other services (same layer)

---

## Typical Request Flow

### Incoming Webhook Example

**Path:** WhatsApp message arrives

**Flow:**
1. **Route** (`whatsapp.routes.js`) → Matches `POST /whatsapp/webhook`
2. **Controller** (`whatsapp.controller.js`) → `handleWebhook()`
   - Parse webhook payload via `messagingProvider.parseWebhook()`
   - Extract message data
3. **Controller** → Call `handleIncomingTextMessage()` from `conversation.service.js`
4. **Service** (`conversation.service.js`) → Business logic
   - Load/create User via `User.findOrCreateByPhone()`
   - Load/create Session via `getOrCreateSession()`
   - Process message based on session state
   - Update session and user records
   - Send response via `messagingProvider.sendTextMessage()`
   - Save message to `Message` model
5. **Controller** → Return HTTP 200

### Agent API Example

**Path:** Agent sends message to user

**Flow:**
1. **Route** (`agent.routes.js`) → Matches `POST /agent/conversations/:id/messages`
2. **Middleware** (`agentAuth.js`) → Verify JWT
3. **Controller** (`agent.controller.js`) → `sendMessage()`
   - Extract conversation ID, message text, agent ID
   - Validate input
4. **Controller** → Call `handleAgentReply()` from `human.reply.service.js`
5. **Service** (`human.reply.service.js`) → Business logic
   - Load conversation and user
   - Create `ConversationMessage` record
   - Send message via `messagingProvider.sendTextMessage()`
   - Emit Socket.IO event via `socket.service.js`
   - Update conversation metadata
6. **Controller** → Return HTTP 200 with message data

---

## Layer Violations to Avoid

**❌ Controller calling model directly for complex logic:**
```javascript
// Bad: Business logic in controller
const user = await User.findOne({ phone });
if (!user) {
  user = await User.create({ phone });
}
// ... more logic
```

**✅ Controller delegating to service:**
```javascript
// Good: Controller delegates to service
const user = await User.findOrCreateByPhone(phone);
```

**❌ Service knowing about HTTP:**
```javascript
// Bad: Service returns HTTP status
export async function createConversation(data) {
  if (!data.phone) {
    return { status: 400, error: 'Phone required' };
  }
}
```

**✅ Service throwing errors, controller handling HTTP:**
```javascript
// Good: Service throws, controller catches and formats
export async function createConversation(data) {
  if (!data.phone) {
    throw new Error('Phone required');
  }
}

// In controller:
try {
  await createConversation(data);
  res.status(200).json({ success: true });
} catch (error) {
  res.status(400).json({ error: error.message });
}
```

**❌ Model implementing business workflow:**
```javascript
// Bad: Business logic in model method
userSchema.methods.processMessage = async function(message) {
  // State machine logic, external API calls, etc.
}
```

**✅ Model with simple data operations only:**
```javascript
// Good: Model only handles data manipulation
userSchema.methods.upsertVehicle = function(vehicleData) {
  const existing = this.vehicles.find(v => v.plate === vehicleData.plate);
  if (existing) {
    Object.assign(existing, vehicleData);
  } else {
    this.vehicles.push(vehicleData);
  }
}
```

---

## Real File Examples by Layer

### HTTP Layer
- `src/routes/whatsapp.routes.js`
- `src/routes/agent.routes.js`
- `src/controllers/whatsapp.controller.js`
- `src/controllers/agent.controller.js`

### Business Logic Layer
- `src/services/conversation.service.js`
- `src/services/human.handoff.service.js`
- `src/services/vehicle.service.js`
- `src/services/notification.service.js`

### Data Access Layer
- `src/models/User.js`
- `src/models/Conversation.js`
- `src/providers/MetaProvider.js`
- `src/integrations/n8n/`

### Infrastructure Layer
- `src/config/env.js`
- `src/infrastructure/queue/`
- `src/infrastructure/events/`
- `src/middleware/agentAuth.js`
- `src/db/conn.ts`

### Supporting
- `src/utils/licensePlate.js`
- `src/i18n/index.js`
- `src/constants/whatsappButtons.js`

