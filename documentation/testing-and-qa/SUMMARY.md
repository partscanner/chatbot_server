# Testing & QA — Summary

---

## Topic Overview

Documentation of testing and quality assurance mechanisms in the backend. Describes automated tests, manual verification procedures, coverage, and failure detection methods.

---

## Files

**Overview:**
- `overview.md` — Test types, framework, location, and approach

**Test Structure:**
- `test-structure.md` — Test organization, framework details, file patterns, database handling

**Running Tests:**
- `running-tests.md` — Commands, environment setup, execution, debugging

**Coverage:**
- `coverage.md` — What is tested, what is not tested, coverage by layer

**Manual Testing:**
- `manual-smoke-tests.md` — Step-by-step manual verification procedures

**Observations:**
- `notes.md` — Test gaps and limitations

---

## Test Framework

**Test runner:** Node.js built-in test runner (`node:test`)

**Assertion:** `node:assert/strict`

**HTTP testing:** `supertest`

**Mocking:** `node:test` mock functions

**Containers:** `testcontainers` (integration tests only)

---

## Test Organization

**Location:** `src/__tests__/` (40 test files)

**Pattern:** `*.test.js`

**Integration tests:** `src/__tests__/integration/`

**Manual scripts:** `test-scripts/` (5 scripts)

**Smoke tests:** `scripts/` (environment validation)

---

## Running Tests

**All tests:**
```bash
npm test
```

**Specific suites:**
```bash
npm run test:whatsapp
npm run test:runtime
npm run test:i18n
```

**Manual scripts:**
```bash
npm run test:e2e:send
npm run test:e2e:webhook
```

**Smoke tests:**
```bash
npm run smoke:env:dev
npm run smoke:env:prod
npm run smoke:report:env
```

---

## Coverage Summary

**Covered (high):**
- Agent API (authentication, conversations, messages)
- Studio webhook (parsing, auth, human mode)
- WhatsApp service (message sending)
- Providers (Meta, Twilio parsing)
- Utilities (formatting, normalization)

**Covered (medium):**
- Services (handoff, vehicle, notifications)
- Configuration (runtime guards, routing)
- Safety checks (customer messages, panel URLs)

**Covered (low):**
- Socket.IO (basic events only)
- Worker (state machine only)
- Models (one model only)
- Middleware (admin auth only)

**Not covered:**
- Bot state machine
- Complete end-to-end flows
- Full worker job processing
- Socket.IO authentication and real-time flow
- Database models (7 of 8)
- Error handlers
- Graceful shutdown
- Redis pub/sub

---

## Test Execution

**Environment:** Tests connect to real MongoDB

**Cleanup:** Tests clean up data in `after()` hooks

**Parallel:** Tests run in parallel by default

**Duration:** 30-60 seconds for full suite

**Integration tests:** Require Docker (testcontainers)

---

## Manual Verification

**Smoke Test 1:** Inbound message → Bot response

**Smoke Test 2:** Bot → Human handoff

**Smoke Test 3:** Agent reply → Customer receives

**Smoke Test 4:** Auto-links flow (async)

**Smoke Test 5:** Socket.IO real-time updates

**Smoke Test 6:** Environment configuration

**Smoke Test 7:** Report generation

---

## Failure Detection

**Log monitoring:**
- Watch for ❌ emoji in logs
- Check for "Error:" or "Failed:" messages
- Monitor stack traces

**Database inspection:**
- Check record creation timestamps
- Verify status fields updated
- Look for orphaned records

**Dashboard observation:**
- Check for error messages
- Verify real-time updates
- Look for missing data

**Customer testing:**
- Verify messages received
- Check message formatting
- Confirm bot responses

---

## Common Regression Symptoms

**Bot not responding:**
- Webhook endpoint not accessible
- Provider credentials invalid
- Bot service error

**Handoff not working:**
- Conversation creation failed
- Database write error
- Socket.IO disconnected

**Messages not sending:**
- SAFE_SEND mode blocking
- Provider API error
- Message formatting invalid

**Dashboard not updating:**
- Socket.IO connection lost
- Redis pub/sub not working
- Browser console errors

**Worker not processing:**
- Worker process not running
- Redis connection lost
- BullMQ queue error

---

## Test Coverage Gaps

**High-priority (no tests):**
- Bot state machine
- Complete end-to-end flows
- Worker job processing (full flow)
- Socket.IO authentication and events
- Database models (7 of 8 untested)

**Medium-priority (partial tests):**
- Error handlers
- Graceful shutdown
- Redis pub/sub
- Route configuration

**Low-priority:**
- Middleware (only admin auth tested)
- Health check endpoints
- Debug endpoints

---

## Test Framework Limitations

**No coverage metrics:** No Istanbul, nyc, or c8 configured

**Jest files not run:** 3 `.jest.js` files exist but not executed

**Integration tests require Docker:** Cannot run without Docker

**Tests use real database:** Risk of affecting development data

**No test database:** Tests use configured MongoDB instance

---

## Test Data Management

**Cleanup strategy:** `after()` hooks delete test data

**Risk:** Interrupted tests leave orphaned data

**Test identifiers:** Unique emails and phone numbers per test

**No shared fixtures:** Tests create data inline

---

## Manual Testing Requirements

**Bot state machine changes:** Require manual WhatsApp testing

**Worker processing changes:** Run `npm run test:phase2`

**Socket.IO changes:** Test via agent dashboard

**End-to-end flows:** Manual smoke tests

**Environment config:** Run `npm run smoke:env:dev`

---

## Post-Deployment Checklist

1. Run `npm run smoke:env:prod`
2. Verify health endpoint
3. Test inbound webhook
4. Test handoff
5. Test agent reply
6. Check worker processing
7. Verify Socket.IO
8. Monitor logs for 5 minutes
9. Check error rate

---

## Related Topics

- Topic 3 (Runtime & Entry Points) — runtime-guards.test.js
- Topic 4 (Environment Configuration) — Smoke tests
- Topic 6 (Bot Conversation Flow) — Not tested
- Topic 7 (Human Handoff) — human.handoff.service.test.js
- Topic 8 (Agent API) — agent.api.test.js, auth.agent.test.js
- Topic 9 (Socket.IO Realtime) — socket.handoff.test.js
- Topic 10 (Async Jobs & Auto-links) — phase3-*.test.js
- Topic 13 (Security) — auth.agent.test.js, studio.auth.test.js

