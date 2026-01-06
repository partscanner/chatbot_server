# Testing & QA — Running Tests

---

## Running All Tests

**Command:**
```bash
npm test
```

**What it runs:**
```bash
node --test src/__tests__/**/*.test.js
```

**Behavior:**
- Runs all `.test.js` files in `src/__tests__/`
- Excludes `.jest.js` files
- Runs tests in parallel
- Connects to configured MongoDB instance
- Outputs TAP format

---

## Running Specific Test Suites

**WhatsApp tests:**
```bash
npm run test:whatsapp
```
Runs: `whatsapp.*.test.js`, `webhookParser.test.js`

**Runtime guards:**
```bash
npm run test:runtime
```
Runs: `runtime-guards.test.js`

**API routing:**
```bash
npm run test:routing
```
Runs: `routing.api-base-path.test.js`

**Translation:**
```bash
npm run test:i18n
```
Runs: `i18n-normalize.test.js`

**Google Translate:**
```bash
npm run test:google-translate
```
Runs: `google-translate.test.js`

---

## Running Single Test File

**Direct execution:**
```bash
node --test src/__tests__/agent.api.test.js
```

**Pattern matching:**
```bash
node --test src/__tests__/agent.*.test.js
```

---

## Environment Requirements

**MongoDB:**
- Tests connect to MongoDB configured in `.env`
- Database specified by `MONGO_URI_DEV` or `MONGO_URI_PROD`
- Tests create and clean up data

**Environment variables:**
- Tests read from `.env` file in project root
- `APP_ENV` must be set (`development` or `production`)
- Provider credentials required for provider tests

**Node.js version:**
- Node.js 18+ required (for `node:test` module)

---

## Test Environment Setup

**Before running tests:**

1. **Ensure MongoDB running:**
   ```bash
   # Check MongoDB connection
   npm run env:verify
   ```

2. **Verify environment configuration:**
   ```bash
   npm run env:doctor
   ```

3. **Set APP_ENV:**
   ```bash
   export APP_ENV=development
   ```

---

## Integration Tests

**Requirements:**
- Docker running (for testcontainers)
- `testcontainers` package installed

**Run integration tests:**
```bash
node --test src/__tests__/integration/auto-links-flow.integration.test.js
```

**What happens:**
- Starts MongoDB container
- Starts Redis container
- Runs complete auto-links flow
- Stops containers after test

**Duration:** Slower than unit tests (container startup time)

---

## Manual Test Scripts

**Send real WhatsApp message:**
```bash
npm run test:e2e:send
```
Or with phone number:
```bash
node test-scripts/send-test-message.js 972501234567
```

**Simulate webhook:**
```bash
npm run test:e2e:webhook
```

**Test Redis connection:**
```bash
npm run test:redis
```

**Test BullMQ queue:**
```bash
npm run test:phase1
```

**Test worker processing:**
```bash
npm run test:phase2
```
Uses `OUTBOUND_DRY_RUN=true` to prevent real message sending

**Test Redis pub/sub:**
```bash
npm run test:phase3
```

---

## Smoke Tests

**Development environment validation:**
```bash
npm run smoke:env:dev
```

**Production environment validation:**
```bash
npm run smoke:env:prod
```

**Report generation:**
```bash
npm run smoke:report:env
```

**Other smoke tests:**
```bash
npm run smoke:pairs:plate
npm run smoke:pairs:testing
npm run smoke:excel:formulas
npm run smoke:strict-i18n-api
```

---

## Test Output

**Standard output:**
```
▶ Agent API
  ✔ GET /agent/conversations should return conversations (245ms)
  ✔ GET /agent/conversations/:id should return conversation details (89ms)
  ✔ POST /agent/conversations/:id/reply should send message (156ms)
▶ Agent API (489ms)

ℹ tests 3
ℹ suites 1
ℹ pass 3
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 489
```

**Test failure output:**
```
▶ Agent API
  ✖ POST /agent/conversations/:id/reply should send message (156ms)
    AssertionError [ERR_ASSERTION]: Expected status 200, got 500
        at TestContext.<anonymous> (file:///path/to/test.js:45:12)
```

---

## Test Execution Time

**Typical durations:**
- Unit tests (utilities, formatters): < 100ms
- Service tests (with mocks): 100-500ms
- API tests (with database): 500ms-2s
- Integration tests (with containers): 10-30s

**Total test suite:** Approximately 30-60 seconds

---

## Test Cleanup

**Automatic cleanup:**
- Tests clean up data in `after()` hooks
- Test data deleted after test completion
- Database connections closed

**Manual cleanup (if tests interrupted):**
```bash
# Connect to MongoDB and remove test data
mongo chatbot_partscanner_dev
db.agents.deleteMany({ email: /test.*@partscanner.test/ })
db.users.deleteMany({ phone: /^9725577008/ })
db.conversations.deleteMany({ userPhone: /^9725577008/ })
```

---

## Common Test Failures

**MongoDB connection failure:**
```
Error: connect ECONNREFUSED 127.0.0.1:27017
```
**Solution:** Ensure MongoDB running and `MONGO_URI` correct

**Missing environment variables:**
```
Error: APP_ENV is required
```
**Solution:** Set `APP_ENV=development` in `.env` or environment

**Test timeout:**
```
Error: Test timed out after 30000ms
```
**Solution:** Database may be slow, check MongoDB performance

**Port already in use:**
```
Error: listen EADDRINUSE: address already in use :::3000
```
**Solution:** Tests don't start server, but if server running, stop it first

---

## CI/CD Integration

**GitHub Actions example:**
```yaml
jobs:
  test:
    runs-on: ubuntu-latest
    services:
      mongodb:
        image: mongo:7
        ports:
          - 27017:27017
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '18'
      - run: npm install
      - run: npm run env:verify
      - run: npm test
        env:
          APP_ENV: development
          MONGO_URI_DEV: mongodb://localhost:27017/chatbot_partscanner_test
```

---

## Test Debugging

**Run single test with verbose output:**
```bash
node --test --test-reporter=spec src/__tests__/agent.api.test.js
```

**Add console.log in test:**
```javascript
it('should do something', async () => {
  console.log('Debug:', someValue);
  assert.strictEqual(actual, expected);
});
```

**Inspect test data:**
```javascript
after(async () => {
  // Comment out cleanup to inspect data
  // await Agent.deleteOne({ _id: testAgent._id });
  await disconnectFromMongoDB();
});
```

---

## Test Coverage

**No coverage tool configured**

**Manual coverage assessment:**
- Review test files in `src/__tests__/`
- Check which services/controllers have corresponding tests
- See `coverage.md` for detailed coverage documentation

---

## Related Commands

**Environment validation:**
```bash
npm run env:doctor    # Comprehensive environment check
npm run env:verify    # Quick environment verification
npm run env:print     # Print environment variables
```

**Database scripts:**
```bash
npm run seed:agent    # Create test agent
```

**Development:**
```bash
npm run dev           # Start server with auto-reload
npm run worker        # Start worker process
```

