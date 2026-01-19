# Testing & QA — Test Structure

---

## Test Location

**Primary test directory:** `src/__tests__/`

**Test file pattern:** `*.test.js`

**Integration tests:** `src/__tests__/integration/`

**Manual test scripts:** `test-scripts/`

---

## Test Framework

**Test runner:** Node.js built-in test runner (node:test module)

**Version requirement:** Node.js 18+ (test runner stable in v18)

**Assertion library:** `node:assert` and `node:assert/strict`

**HTTP testing:** `supertest` package for Express app testing

**Container testing:** `testcontainers` for MongoDB and Redis (integration tests only)

---

## Test File Organization

**Total test files:** 40 `.test.js` files + 3 `.jest.js` files (not run by default)

**Categories:**

**API Tests:**
- `agent.api.test.js` — Agent API endpoints
- `auth.agent.test.js` — Agent authentication
- `whatsapp.controller.test.js` — WhatsApp webhook controller
- `studio.controller.test.js` — Studio webhook controller
- `debug.controller.test.js` — Debug endpoints

**Service Tests:**
- `whatsapp.service.test.js` — WhatsApp Cloud API service
- `human.handoff.service.test.js` — Handoff service
- `vehicle.service.test.js` — Government vehicle API
- `notification.service.test.js` — Notification service
- `supportTracking.service.test.js` — Support tracking
- `preHandoff.service.test.js` — Pre-handoff automation

**Provider Tests:**
- `MetaProvider.test.js` — Meta WhatsApp provider
- `TwilioProvider.test.js` — Twilio WhatsApp provider
- `webhookParser.test.js` — Webhook parsing

**Middleware Tests:**
- `adminAuth.middleware.test.js` — Admin authentication
- `studio.auth.test.js` — Studio webhook authentication

**Model Tests:**
- `partRequest.model.test.js` — PartRequest model methods

**Utility Tests:**
- `formatN8nResults.test.js` — n8n result formatting
- `formatUrlForWhatsapp.test.js` — URL formatting
- `requestId.test.js` — Request ID generation
- `i18n-normalize.test.js` — Translation normalization
- `google-translate.test.js` — Google Translate integration
- `vehicle-normalization.test.js` — Vehicle data normalization

**Configuration Tests:**
- `runtime-guards.test.js` — Environment guards
- `routing.api-base-path.test.js` — API routing
- `env.messagingProvider.test.js` — Provider configuration

**Socket Tests:**
- `socket.handoff.test.js` — Socket.IO handoff events
- `socket.meta.test.js` — Socket.IO metadata

**Safety Tests:**
- `customerMessages.safety.test.js` — Customer message safety
- `panelUrl.safety.test.js` — Panel URL safety
- `automationStatusLeak.test.js` — Automation status isolation
- `conversation-message-validation.test.js` — Message validation

**Flow Tests:**
- `e2e-part-received-flow.test.js` — Part received flow
- `studio.humanMode.test.js` — Studio human mode
- `studio.webhook.safe.test.js` — Studio webhook safety

**Worker Tests:**
- `phase3-worker.test.js` — Worker state machine
- `phase3-final-worker.test.js` — Worker conversation creation
- `phase3-agent-differentiation.test.js` — Agent differentiation

**n8n Tests:**
- `n8n.client.test.js` — n8n client

**Integration Tests:**
- `integration/auto-links-flow.integration.test.js` — Full auto-links flow with real MongoDB and Redis

---

## Test File Naming Convention

**Pattern:** `[feature].[type].test.js`

**Examples:**
- `agent.api.test.js` — Agent API tests
- `auth.agent.test.js` — Agent authentication tests
- `studio.controller.test.js` — Studio controller tests
- `whatsapp.service.test.js` — WhatsApp service tests

**Special patterns:**
- `phase3-*.test.js` — Phase 3 implementation tests (worker)
- `*.safety.test.js` — Safety/security tests
- `integration/*.test.js` — Integration tests

---

## Test Structure Pattern

**Standard structure:**

```javascript
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

describe('Feature Name', () => {
  before(async () => {
    // Setup: connect to database, create test data
  });

  after(async () => {
    // Cleanup: delete test data, disconnect from database
  });

  beforeEach(async () => {
    // Per-test setup: reset state, clean collections
  });

  it('should do something', async () => {
    // Test implementation
    assert.strictEqual(actual, expected);
  });
});
```

**API test pattern:**

```javascript
import request from 'supertest';
import app from '../app.js';

describe('API Endpoint', () => {
  let authToken;

  before(async () => {
    // Create test agent and get auth token
    const response = await request(app)
      .post('/auth/login')
      .send({ email, password });
    authToken = response.body.token;
  });

  it('should return data', async () => {
    const response = await request(app)
      .get('/agent/endpoint')
      .set('Authorization', `Bearer ${authToken}`);
    
    assert.strictEqual(response.status, 200);
  });
});
```

---

## Database Handling in Tests

**Connection:** Tests connect to real MongoDB instance

**Configuration:** Uses same connection logic as application (`src/db/mongo.js`)

**Cleanup strategy:**
- `before()` — Connect to database
- `after()` — Clean up test data, disconnect
- `beforeEach()` — Reset state for each test

**Test data isolation:**
- Test-specific email addresses (e.g., `test-agent@partscanner.test`)
- Test-specific phone numbers (e.g., `972557700860`)
- Cleanup in `after()` hooks to remove test data

**No test database:** Tests use configured database (dev or prod depending on environment)

---

## Mocking Strategy

**HTTP requests:** Mocked using `node:test` mock functions

**Example (whatsapp.service.test.js):**
```javascript
global.fetch = mock.fn(async (url, options) => {
  return {
    ok: true,
    status: 200,
    json: async () => ({ messages: [{ id: 'test123' }] })
  };
});
```

**WhatsApp provider:** Mocked in tests that send messages

**External APIs:** Mocked (government API, n8n, Google Translate)

**Database:** Not mocked (real MongoDB used)

---

## Integration Tests

**Location:** `src/__tests__/integration/`

**Current integration test:** `auto-links-flow.integration.test.js`

**Dependencies:**
- Docker (for testcontainers)
- `testcontainers` npm package
- `@testcontainers/mongodb` npm package

**What it tests:**
- Complete auto-links flow
- Real MongoDB (via testcontainer)
- Real Redis (via testcontainer)
- Real BullMQ queue and worker
- Actual state transitions

**Mocked:** WhatsApp provider API only

**Run command:** `node --test src/__tests__/integration/auto-links-flow.integration.test.js`

---

## Jest Files (Not Run by Default)

**Files:**
- `n8n.leadingEquals.jest.js`
- `preHandoff.cleanEnglish.jest.js`
- `preHandoff.moduleLoad.jest.js`

**Status:** Jest-specific syntax, not compatible with Node.js test runner

**Not included in:** `npm test` command

**Purpose:** Historical tests from Jest migration (not maintained)

---

## Test Scripts (Manual)

**Location:** `test-scripts/`

**Files:**
- `send-test-message.js` — Send real WhatsApp message
- `simulate-webhook.js` — Simulate webhook POST
- `test-phase1-queue.js` — Test BullMQ queue
- `test-phase2-worker.js` — Test worker processing
- `test-phase3-events.js` — Test Redis pub/sub events

**Usage:** Manual execution for end-to-end verification

**Not automated:** These are helper scripts, not part of test suite

---

## Smoke Test Scripts

**Location:** `scripts/`

**Environment smoke tests:**
- `smoke-env.js` — Validate environment configuration
- `smoke-report-env.js` — Test report generation

**Other smoke tests:**
- `smoke-pairs-plate.js` — Plate normalization
- `smoke-pairs-testing.js` — Testing column
- `smoke-pairs-testing-coverage.js` — Coverage metrics
- `smoke-excel-formulas.js` — Excel formula validation
- `smoke-strict-i18n-api.js` — Translation API

**Run via npm scripts:** `npm run smoke:env:dev`, `npm run smoke:report:env`, etc.

---

## Test Execution Order

**Node.js test runner:** Tests run in file order (alphabetical)

**No explicit ordering:** Tests should be independent

**Parallel execution:** Node.js test runner runs tests in parallel by default

**Database contention:** Tests clean up data to avoid conflicts

---

## Test Output

**Format:** TAP (Test Anything Protocol)

**Verbosity:** Controlled by Node.js test runner flags

**Logs:** Tests log to console (visible during test run)

**Exit code:** 0 for success, non-zero for failure

---

## Related Files

**Package.json scripts:** Test commands defined in `package.json`

**Environment config:** Tests use `.env` file for configuration

**Database connection:** `src/db/mongo.js` used by tests

**App instance:** `src/app.js` imported by API tests (without starting server)

