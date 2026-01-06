# Testing & QA — Coverage

---

## Coverage Summary

**40 test files** covering specific components and services.

**No coverage metrics tool** configured (no Istanbul, nyc, or c8).

**Coverage assessment:** Based on presence of test files for components.

---

## Covered: Agent API

**Test files:**
- `agent.api.test.js` — All agent endpoints
- `auth.agent.test.js` — Agent authentication

**What is tested:**
- `POST /auth/login` — Login with valid/invalid credentials
- `GET /auth/me` — Profile retrieval with/without token
- `GET /agent/conversations` — List conversations with filters
- `GET /agent/conversations/:id` — Get conversation details
- `GET /agent/conversations/:id/messages` — Get messages
- `POST /agent/conversations/:id/reply` — Send reply (mocked WhatsApp)
- `PATCH /agent/conversations/:id/close` — Close conversation

**Coverage level:** High (all main endpoints tested)

---

## Covered: Studio Webhook

**Test files:**
- `studio.controller.test.js` — Studio webhook controller
- `studio.auth.test.js` — Studio authentication
- `studio.humanMode.test.js` — Human mode transitions
- `studio.webhook.safe.test.js` — Safe JSON parsing

**What is tested:**
- Studio secret validation
- Malformed JSON handling
- Human mode state transitions
- Webhook response format

**Coverage level:** High (main flows tested)

---

## Covered: WhatsApp Service

**Test files:**
- `whatsapp.service.test.js` — WhatsApp Cloud API service
- `whatsapp.controller.test.js` — Webhook controller

**What is tested:**
- Send text message
- Send interactive button message
- Mark message as read
- API request structure
- Error handling

**Coverage level:** Medium (core functions tested, edge cases partial)

---

## Covered: Providers

**Test files:**
- `MetaProvider.test.js` — Meta WhatsApp provider
- `TwilioProvider.test.js` — Twilio WhatsApp provider
- `webhookParser.test.js` — Webhook parsing

**What is tested:**
- Webhook payload parsing
- Message normalization
- Provider-specific formats
- Error handling for malformed payloads

**Coverage level:** High (parsing logic well-tested)

---

## Covered: Services

**Test files:**
- `human.handoff.service.test.js` — Handoff service
- `vehicle.service.test.js` — Government vehicle API
- `notification.service.test.js` — Notifications
- `supportTracking.service.test.js` — Support tracking
- `preHandoff.service.test.js` — Pre-handoff automation

**What is tested:**
- Handoff creation logic
- Vehicle data fetching and normalization
- Notification sending
- Support tracking state
- n8n pre-handoff integration

**Coverage level:** Medium (main paths tested)

---

## Covered: Utilities

**Test files:**
- `formatN8nResults.test.js` — n8n result formatting
- `formatUrlForWhatsapp.test.js` — URL formatting
- `requestId.test.js` — Request ID generation
- `i18n-normalize.test.js` — Translation normalization
- `google-translate.test.js` — Google Translate
- `vehicle-normalization.test.js` — Vehicle data normalization

**What is tested:**
- Data formatting functions
- Normalization logic
- Translation utilities
- ID generation

**Coverage level:** High (pure functions well-tested)

---

## Covered: Configuration

**Test files:**
- `runtime-guards.test.js` — Environment guards
- `routing.api-base-path.test.js` — API routing
- `env.messagingProvider.test.js` — Provider configuration

**What is tested:**
- APP_ENV validation
- JWT secret validation
- API base path handling
- Provider selection logic

**Coverage level:** Medium (critical paths tested)

---

## Covered: Middleware

**Test files:**
- `adminAuth.middleware.test.js` — Admin authentication

**What is tested:**
- Admin token validation
- Missing token handling
- Invalid token handling

**Coverage level:** Low (only admin auth tested, not agent auth middleware)

---

## Covered: Models

**Test files:**
- `partRequest.model.test.js` — PartRequest model

**What is tested:**
- Model methods
- Field validation

**Coverage level:** Low (only one model tested)

---

## Covered: Socket.IO

**Test files:**
- `socket.handoff.test.js` — Handoff events
- `socket.meta.test.js` — Socket metadata

**What is tested:**
- Handoff event emission
- Socket metadata handling

**Coverage level:** Low (basic events only, not full Socket.IO flow)

---

## Covered: Worker

**Test files:**
- `phase3-worker.test.js` — Worker state machine
- `phase3-final-worker.test.js` — Conversation creation
- `phase3-agent-differentiation.test.js` — Agent differentiation

**What is tested:**
- AutoLinksRequest state transitions
- Worker state machine logic
- Conversation creation after message send

**Coverage level:** Low (state machine logic only, not full worker processing)

---

## Covered: Integration

**Test files:**
- `integration/auto-links-flow.integration.test.js` — Full auto-links flow

**What is tested:**
- Complete auto-links flow with real MongoDB and Redis
- BullMQ queue and worker
- State transitions
- Database writes

**Coverage level:** Medium (one integration test for auto-links)

---

## Covered: Safety

**Test files:**
- `customerMessages.safety.test.js` — Customer message safety
- `panelUrl.safety.test.js` — Panel URL safety
- `automationStatusLeak.test.js` — Automation status isolation
- `conversation-message-validation.test.js` — Message validation

**What is tested:**
- Customer message filtering
- Panel URL validation
- Automation status isolation
- Message validation rules

**Coverage level:** Medium (specific safety checks)

---

## NOT Covered: Bot State Machine

**No test files for:**
- `src/services/bot.service.js`
- Bot state transitions
- Bot message handling
- State validation

**Reason:** Complex state machine with many branches, no tests written

**Manual verification:** Required for bot flow changes

---

## NOT Covered: Complete End-to-End Flows

**No automated tests for:**
- Webhook → Bot → Handoff → Agent reply → Customer
- Complete conversation lifecycle
- Real WhatsApp message round-trip

**Manual verification:** Required via test scripts and manual testing

---

## NOT Covered: Worker Job Processing

**Partial coverage only:**
- Worker state machine tested
- Full job processing not tested
- n8n integration mocked
- Message sending mocked

**Manual verification:** Required via `test-phase2-worker.js` script

---

## NOT Covered: Socket.IO Complete Flow

**Partial coverage only:**
- Basic event emission tested
- Full Socket.IO authentication flow not tested
- Real-time updates not tested end-to-end

**Manual verification:** Required via agent dashboard

---

## NOT Covered: Database Models

**Only one model tested:** PartRequest

**No tests for:**
- User model methods
- Session model methods
- Conversation model methods
- ConversationMessage model
- Message model
- AutoLinksRequest model methods
- Agent model methods

**Reason:** Models mostly use Mongoose built-ins, limited custom logic

---

## NOT Covered: Routes

**No route-level tests**

**API tests exist** but test through controllers, not route definitions

**Route configuration not tested:** Middleware application order, route mounting

---

## NOT Covered: Error Handlers

**No tests for:**
- Global error handler (`src/app.js`)
- 404 handler
- Error response formatting

**Tested indirectly:** Through API tests that trigger errors

---

## NOT Covered: Graceful Shutdown

**No tests for:**
- SIGTERM handling
- SIGINT handling
- Connection cleanup
- Worker shutdown

**Manual verification:** Required by stopping processes

---

## NOT Covered: Redis Pub/Sub

**No automated tests for:**
- Event publishing
- Event subscription
- Cross-process communication

**Manual verification:** Required via `test-phase3-events.js` script

---

## Coverage by Layer

**HTTP Layer (Routes/Controllers):**
- Agent API: High
- Studio webhook: High
- WhatsApp webhook: Medium
- Admin routes: Low

**Business Logic (Services):**
- Agent services: Medium
- Bot service: None
- WhatsApp service: High
- Handoff service: Medium
- Vehicle service: Medium

**Data Access (Models):**
- Low (one model tested)

**Infrastructure (Queue, Socket, Redis):**
- Low (partial coverage)

**Utilities:**
- High

---

## Test-to-Code Ratio

**Approximate:**
- 40 test files
- ~150 source files (services, controllers, models, utilities, routes)
- Coverage: ~27% of files have corresponding tests

**Note:** Percentage based on file count, not line coverage

---

## Coverage Gaps Summary

**High-priority gaps (no tests):**
- Bot state machine
- Complete end-to-end flows
- Worker job processing (full flow)
- Socket.IO authentication and events
- Database models (7 of 8 untested)

**Medium-priority gaps (partial tests):**
- Error handlers
- Graceful shutdown
- Redis pub/sub
- Route configuration

**Low-priority gaps:**
- Middleware (only admin auth tested)
- Health check endpoints
- Debug endpoints

---

## Manual Verification Required

**For changes to:**
- Bot state machine → Manual WhatsApp testing
- Worker processing → `npm run test:phase2`
- Socket.IO → Agent dashboard testing
- End-to-end flows → Manual smoke tests
- Environment config → `npm run smoke:env:dev`

See `manual-smoke-tests.md` for procedures.

