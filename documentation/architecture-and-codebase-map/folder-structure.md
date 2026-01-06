# Architecture & Codebase Map — Folder Structure

**Last Updated:** January 2, 2026

---

## `src/` Directory Layout

All application code lives under `src/`:

```
src/
├── __tests__/           # Automated tests (Node.js test runner)
├── app.js               # Express app definition (routes, middleware)
├── server.js            # Server startup (DB, Socket.IO, jobs)
├── config/              # Configuration loading and validation
├── constants/           # Static constants
├── controllers/         # HTTP request handlers
├── db/                  # Database connection
├── i18n/                # Internationalization (Hebrew/English)
├── infrastructure/      # Queue, Redis, events
├── integrations/        # External service clients (n8n, etc.)
├── jobs/                # Scheduled background jobs
├── middleware/          # Express middleware (auth, rate limiting)
├── models/              # Mongoose database schemas
├── providers/           # Messaging provider abstraction (Twilio/Meta)
├── reports/             # Reporting system (Excel generation)
├── routes/              # Express route definitions
├── services/            # Business logic
└── utils/               # Generic utility functions
```

---

## Top-Level Entry Files

### `src/server.js`
**Purpose:** Application startup and initialization

**Responsibilities:**
- Load environment variables
- Connect to MongoDB
- Start Express server (imports from `app.js`)
- Initialize Socket.IO
- Schedule background jobs (`noAnswerJob`)
- Subscribe to domain events
- Handle graceful shutdown

**Imports:** `app.js`, `config/`, `db/`, `jobs/`, `infrastructure/events/`

### `src/app.js`
**Purpose:** Express application configuration

**Responsibilities:**
- Create Express app
- Configure middleware (CORS, body parsers, rate limiting)
- Mount route handlers
- Define health check endpoints
- Error handling middleware

**Imports:** `routes/`, `config/cors.js`, `middleware/`

**Does NOT:** Start server, connect to database, or initialize Socket.IO

---

## Configuration (`src/config/`)

**Files:**
- `env.js` — Load and validate environment variables (uses `envalid`)
- `runtimeEnv.js` — Runtime environment configuration and guards
- `whatsapp.js` — Messaging provider singleton (Meta or Twilio)
- `cors.js` — CORS configuration

**Purpose:** Centralize all environment-dependent configuration

**Used By:** All layers (imported at module initialization)

---

## Routes (`src/routes/`)

**Files:**
- `whatsapp.routes.js` — WhatsApp webhook endpoints
- `studio.routes.js` — Twilio Studio webhook endpoints
- `agent.routes.js` — Agent dashboard API
- `auth.routes.js` — Agent authentication
- `human.reply.routes.js` — Human agent message sending
- `admin.partRequests.routes.js` — Admin part request management
- `admin.reports.routes.js` — Admin reporting
- `debug.routes.js` — Debug/health endpoints

**Pattern:** Each file exports an Express router, imported and mounted in `app.js`

**Responsibilities:**
- Define HTTP method and path
- Bind controller function to route
- Apply route-specific middleware (auth, validation)

**Does NOT:** Implement business logic

---

## Controllers (`src/controllers/`)

**Files:**
- `whatsapp.controller.js` — Webhook verification and message handling
- `studio.controller.js` — Studio webhook handling
- `agent.controller.js` — Agent API (conversations, messages, status updates)
- `auth.controller.js` — Agent login/logout
- `human.reply.controller.js` — Agent message sending
- `admin.partRequests.controller.js` — Part request admin operations
- `debug.controller.js` — Health/debug endpoints

**Responsibilities:**
- Extract and validate request data
- Call service layer functions
- Format HTTP responses
- Handle HTTP-specific errors

**Imports:** Services, models (for queries), config

**Does NOT:** Implement business logic, database operations, or external API calls directly

---

## Services (`src/services/`)

**Core Services:**
- `conversation.service.js` — Standard webhook bot flow (session-based)
- `studio.conversation.service.js` — Studio webhook bot flow (user-based)
- `human.handoff.service.js` — Handoff creation and human mode routing
- `human.reply.service.js` — Agent outbound message handling
- `vehicle.service.js` — Government API vehicle lookup
- `whatsapp.service.js` — WhatsApp business logic helpers
- `agent.messaging.service.js` — Agent message operations
- `notification.service.js` — Internal notifications (Socket.IO)
- `socket.service.js` — Socket.IO event publishing
- `email.service.js` — Email sending (nodemailer)
- `preHandoff.service.js` — Pre-handoff n8n workflow
- `outbound.message.service.js` — Message sending coordination
- `messagingGuard.service.js` — Safe message sending with SAFE_SEND mode
- `supportTracking.service.js` — Support interaction tracking
- `conversation.states.js` — State constants for session-based flow

**Responsibilities:**
- Implement business logic
- Orchestrate operations across models and providers
- Call external integrations
- Emit events
- Enqueue background jobs

**Imports:** Models, providers, integrations, utils, config, other services

**Does NOT:** Handle HTTP requests/responses directly

---

## Models (`src/models/`)

**Files:**
- `User.js` — User identity and persistent state
- `Session.js` — Temporary conversation session
- `Conversation.js` — Human handoff conversation
- `ConversationMessage.js` — Messages within handoff conversation
- `Message.js` — General message log
- `PartRequest.js` — Part request records
- `Agent.js` — Agent accounts
- `AutoLinksRequest.js` — Auto-links job tracking

**Responsibilities:**
- Define Mongoose schemas
- Define indexes
- Implement instance methods (e.g., `user.upsertVehicle()`)
- Implement static methods (e.g., `User.findOrCreateByPhone()`)
- Define pre-save hooks

**Exports:** Mongoose model

**Does NOT:** Implement business logic beyond data manipulation

---

## Providers (`src/providers/`)

**Files:**
- `MessagingProvider.js` — Abstract base class for messaging providers
- `MetaProvider.js` — Meta WhatsApp Cloud API implementation
- `TwilioProvider.js` — Twilio WhatsApp API implementation

**Purpose:** Abstract WhatsApp messaging providers behind a common interface

**Pattern:** Polymorphism via abstract class

**Selected At Runtime:** Via `MESSAGING_PROVIDER` env var in `config/whatsapp.js`

**Used By:** Services only (not controllers directly)

---

## Infrastructure (`src/infrastructure/`)

### `infrastructure/queue/`
**Contents:** BullMQ queue and worker implementation

**Files:**
- Queue definition
- Worker logic
- Job types
- Redis connection for queue

**Purpose:** Async job processing for auto-links and other background tasks

### `infrastructure/redis/`
**Contents:** Redis client singleton

**File:** `client.js`

**Used By:** Queue, events, Socket.IO

### `infrastructure/events/`
**Contents:** Domain event pub/sub system

**Files:**
- `eventTypes.js` — Event type constants
- `publisher.js` — Publish events to Redis
- `subscriber.js` — Subscribe to events and handle

**Purpose:** Decouple components via event-driven architecture

---

## Integrations (`src/integrations/`)

### `integrations/n8n/`
**Purpose:** n8n workflow API client

**Files:**
- Client implementation
- Request/response formatting
- Error handling

**Used By:** `services/preHandoff.service.js`

---

## Middleware (`src/middleware/`)

**Files:**
- `adminAuth.js` — Admin authentication (basic auth)
- `agentAuth.js` — Agent JWT authentication
- `studioAuth.js` — Twilio Studio webhook signature verification
- `rateLimit.ts` — Rate limiting configuration

**Purpose:** Request preprocessing and authorization

**Applied In:** `app.js` (global) or specific route files

---

## i18n (`src/i18n/`)

**Files:**
- `index.js` — i18n message loader and key resolver
- `en.json` — English translations
- `he.json` — Hebrew translations

**Purpose:** Multi-language message support

**Used By:** Services when sending messages

**Pattern:** Key-based lookup with parameter interpolation

---

## Utils (`src/utils/`)

**Files:**
- `licensePlate.js` — Israeli license plate validation and normalization
- `jwt.js` — JWT token creation and verification
- `formatN8nResults.js` — Format n8n API responses
- `formatUrlForWhatsapp.js` — URL formatting for WhatsApp
- `normalizeMakeModel.js` — Vehicle make/model normalization
- `panelUrl.js` — Agent panel URL generation
- `requestId.js` — Request ID middleware
- `webhookParser.js` — Webhook payload parsing
- `dates.ts` — Date utility functions

**Purpose:** Generic helper functions with no business logic

**Used By:** Any layer

---

## Reports (`src/reports/`)

**Purpose:** Excel report generation system

**Contents:**
- Report runner and orchestration
- Excel file creation (ExcelJS)
- CSV export
- Report data repository
- i18n for reports (Hebrew/English columns)
- TypeScript models for report data

**Entry Point:** `runner.js`

**Invoked By:** `scripts/generate-report.js`

---

## Jobs (`src/jobs/`)

**Files:**
- `noAnswerJob.js` — Scheduled job for unanswered conversation alerts

**Purpose:** Scheduled background tasks (not queue-based)

**Scheduled In:** `src/server.js`

**Pattern:** Simple interval-based execution

---

## Constants (`src/constants/`)

**Files:**
- `whatsappButtons.js` — WhatsApp button definitions

**Purpose:** Static data shared across services

---

## Database (`src/db/`)

**Files:**
- `conn.ts` — MongoDB connection via Mongoose (TypeScript)
- `mongo.js` — Legacy connection wrapper (if exists)

**Purpose:** Centralize database connection

**Imported By:** `server.js` at startup

---

## Tests (`src/__tests__/`)

**Contents:** 43+ test files using Node.js built-in test runner

**Pattern:** `*.test.js` files

**Categories:**
- Unit tests (services, utils, models)
- Integration tests (API endpoints, queue/worker)
- Safety tests (runtime guards, environment)

**Run Via:** `npm test`

**Note:** Some tests use TestContainers for MongoDB

---

## External Folders

### `scripts/`
Operational scripts, not part of application runtime.

### `test-scripts/`
Manual E2E test scripts.

### `docs/`
Historical documentation, not maintained.

### `documentation/`
Official documentation (this folder).

### `reports/`
Generated report output (gitignored).

### `node_modules/`
Dependencies.

