# Testing & QA — Overview

---

## Purpose

This topic documents testing and quality assurance mechanisms in the backend. It describes what tests exist, how to run them, what is covered, and how to verify critical flows manually.

---

## Test Types Present

**Automated tests:**
- Unit tests (services, utilities, models)
- API-level tests (HTTP endpoints with database)
- Integration tests (with MongoDB and Redis via testcontainers)
- Provider tests (Meta, Twilio webhook parsing)

**Manual verification:**
- Smoke tests (environment configuration)
- End-to-end test scripts (webhook simulation, message sending)
- Manual flow verification (documented procedures)

---

## Test Framework

**Framework:** Node.js built-in test runner (`node:test`)

**Assertion library:** `node:assert` and `node:assert/strict`

**HTTP testing:** `supertest` package

**Mocking:** `node:test` mock functions

**Containers:** `testcontainers` for integration tests (MongoDB, Redis)

---

## Test Location

**Automated tests:** `src/__tests__/`
- 40 test files (`.test.js` extension)
- 1 integration test subfolder
- 3 Jest-specific files (`.jest.js` extension, not run by default)

**Test scripts:** `test-scripts/`
- 5 manual test scripts for webhook simulation and message sending

**Smoke tests:** `scripts/`
- Environment validation scripts
- Report generation smoke tests

---

## Coverage Summary

**Covered areas:**
- Agent API (authentication, conversations, messages)
- Studio webhook (authentication, parsing, human mode)
- WhatsApp service (message sending, formatting)
- Providers (Meta, Twilio webhook parsing)
- Human handoff service
- Vehicle service (government API)
- Utilities (formatting, normalization, translation)
- Configuration (environment guards, routing)

**Not covered:**
- Bot state machine (no automated tests)
- Socket.IO real-time events (partial coverage only)
- Worker job processing (partial coverage only)
- Complete end-to-end flows (webhook → bot → handoff → agent)

---

## Running Tests

**All tests:**
```bash
npm test
```

**Specific test suites:**
```bash
npm run test:whatsapp     # WhatsApp-related tests
npm run test:runtime      # Runtime guards
npm run test:routing      # API routing
npm run test:i18n         # Translation tests
```

**Manual test scripts:**
```bash
npm run test:e2e:send     # Send real WhatsApp message
npm run test:e2e:webhook  # Simulate webhook POST
```

**Smoke tests:**
```bash
npm run smoke:env:dev     # Validate dev environment
npm run smoke:env:prod    # Validate prod environment
npm run smoke:report:env  # Test report generation
```

---

## Test Environment Requirements

**Database:** Tests connect to real MongoDB (configured via environment)

**Redis:** Integration tests use testcontainers (requires Docker)

**Environment variables:** Tests read from `.env` file

**Cleanup:** Tests clean up created data in `after()` hooks

---

## Quality Assurance Approach

**Automated testing:**
- Unit tests for services and utilities
- API tests for agent endpoints
- Provider tests for webhook parsing

**Manual verification:**
- Smoke tests before deployment
- Manual flow testing for critical paths
- Environment validation scripts

**Failure detection:**
- Test failures in CI
- Log monitoring for errors
- Manual verification of key flows

---

## Documentation Organization

**Test structure:**
- `test-structure.md` — Test organization, naming, framework details

**Running tests:**
- `running-tests.md` — Commands, environment setup, execution

**Coverage:**
- `coverage.md` — What is tested, what is not tested

**Manual testing:**
- `manual-smoke-tests.md` — Step-by-step manual verification procedures

**Observations:**
- `notes.md` — Test gaps and limitations

---

## Related Topics

- Topic 3 (Runtime & Entry Points) — Application startup (tested by runtime-guards.test.js)
- Topic 4 (Environment Configuration) — Configuration validation (tested by smoke tests)
- Topic 8 (Agent API) — API endpoints (tested by agent.api.test.js, auth.agent.test.js)
- Topic 13 (Security) — Authentication (tested by auth.agent.test.js, studio.auth.test.js)

