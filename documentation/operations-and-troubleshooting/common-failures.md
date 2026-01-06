# Operations & Troubleshooting — Common Failures

---

## Redis Not Available

**Symptom:** Worker fails to start

**Cause:** Redis connection refused or timeout

**Where to look:**
- Worker logs: `[WORKER] ❌ Redis connection failed`
- Health check: `/healthz` returns `"redis": "error: ..."`

---

## Worker Not Running

**Symptom:** Auto-links jobs not processed

**Cause:** Worker process not started or crashed

**Where to look:**
- HTTP server logs: `✅ [QUEUE] Auto-links job enqueued`
- Missing worker logs: `[WORKER] 🔄 Processing job`
- AutoLinksRequest status stuck in "queued"

---

## MongoDB Not Available

**Symptom:** Server fails to start

**Cause:** MongoDB connection refused, timeout, or invalid URI

**Where to look:**
- Server logs: `❌ MongoDB connection failed`
- Process exits with code 1
- Health endpoint not responding

---

## Environment Variables Missing

**Symptom:** Startup failure with validation error

**Cause:** Required environment variables not set

**Where to look:**
- Startup logs: `❌ Environment validation failed`
- Specific variable error: `❌ APP_ENV is required`
- Process exits with code 1 (fail-fast)

---

## Environment Mismatch

**Symptom:** Wrong database or provider accessed

**Cause:** Environment variables from wrong environment

**Where to look:**
- Boot banner: `⚠️ WARNING: Database name does not match environment`
- Smoke test failures
- Database suffix doesn't match APP_ENV

---

## Socket.IO Not Emitting

**Symptom:** Agent dashboard not updating

**Cause:** Redis pub/sub not working or Socket.IO not initialized

**Where to look:**
- Events published: `[EVENTS] ✅ Event published`
- Missing socket emissions
- Browser console: Socket.IO connection errors

---

## Webhooks Not Triggered

**Symptom:** Incoming messages not processed

**Cause:** Webhook URL not configured or server not accessible

**Where to look:**
- Missing webhook logs: `[StudioWebhook]` or `[WEBHOOK]`
- No bot responses to customer messages
- No database records created

---

## SAFE_SEND Blocking Messages

**Symptom:** Messages not sent in development

**Cause:** Recipient not in SAFE_SEND allowlist

**Where to look:**
- Messaging logs: `"allowed": false, "reason": "SAFE_SEND enabled"`
- Customer doesn't receive message
- No error thrown (intentional blocking)
