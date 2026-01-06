# Security — Webhook Security

---

## Webhook Endpoints

Backend receives webhooks from three sources:
- Meta (WhatsApp Cloud API)
- Twilio (WhatsApp API via Twilio)
- Twilio Studio (internal Studio flow)

Each has different security mechanisms (or lack thereof).

---

## Meta Webhook Security

### Verification Endpoint (GET)

**Endpoint:** `GET /whatsapp/webhook`

**Purpose:** Meta webhook setup verification

**Validation:**
- Checks `hub.mode === 'subscribe'`
- Compares `hub.verify_token` with `META_VERIFY_TOKEN` environment variable
- Returns `hub.challenge` if valid

**Code:** `src/providers/MetaProvider.js`, `verifyWebhook()` method (lines 73-104)

**Success:** 200 with challenge value

**Failure:** 403 Forbidden

**Configuration:** `META_VERIFY_TOKEN` optional in environment

**Behavior if not configured:** `this.verifyToken` undefined or empty, verification behavior not verified in code

### Message Webhook (POST)

**Endpoint:** `POST /whatsapp/webhook`

**Signature validation:** Not implemented

**Current behavior:** All POST requests accepted and processed

**No verification of:**
- Request origin
- Message signature
- Payload authenticity

---

## Twilio Webhook Security

### Verification Endpoint (GET)

**Endpoint:** `GET /whatsapp/webhook`

**Code:** `src/providers/TwilioProvider.js`, `verifyWebhook()` method (lines 48-61)

**Current behavior:** Returns 200 OK without validation

**No verification performed.**

### Message Webhook (POST)

**Endpoint:** `POST /whatsapp/webhook`

**Signature validation:** Not implemented

**Code comment (TwilioProvider.js):**
```javascript
// TODO: Implement proper HMAC-SHA256 signature validation in a future step.
// TODO: Implement signature validation using twilio.validateRequest()
```

**Current behavior:** All POST requests accepted and processed

**No verification of:**
- `X-Twilio-Signature` header
- Request authenticity
- Payload integrity

**Documented as:** Known security gap (Topic 5, `webhooks-and-inbound-flow/notes.md`)

---

## Studio Webhook Security

### Authentication

**Endpoint:** `POST /studio/bot-webhook`

**Middleware:** `studioAuth` from `src/middleware/studioAuth.js`

**Method:** Shared secret validation

**Header:** `X-Studio-Secret`

**Validation:**
- Compares header value with `STUDIO_WEBHOOK_SECRET` environment variable
- Case-sensitive string comparison
- No timing-safe comparison

**Code:** `src/middleware/studioAuth.js` (lines 20-70)

### Configuration-Dependent Behavior

**If `STUDIO_WEBHOOK_SECRET` configured:**
- Header required
- Mismatch → 403 Forbidden
- Missing header → 403 Forbidden

**If `STUDIO_WEBHOOK_SECRET` not configured:**
- All requests allowed
- Warning logged on first request: `"STUDIO_WEBHOOK_SECRET is not set. Endpoint is NOT authenticated (dev-only)."`

**Response on auth failure:**
```json
{
  "success": false,
  "error": "Forbidden: Invalid studio secret",
  "handoff": false
}
```

### Rate Limiting

**Applied:** Yes (60 requests/minute per IP)

**See:** `rate-limiting.md` for details

---

## Webhook Security Summary

| Webhook | Endpoint | Validation Method | Implemented | Configuration Required |
|---------|----------|-------------------|-------------|------------------------|
| Meta GET | `/whatsapp/webhook` | Verify token | ✅ Yes | `META_VERIFY_TOKEN` |
| Meta POST | `/whatsapp/webhook` | Signature | ❌ No | N/A |
| Twilio GET | `/whatsapp/webhook` | Signature | ❌ No | N/A |
| Twilio POST | `/whatsapp/webhook` | Signature | ❌ No | N/A |
| Studio | `/studio/bot-webhook` | Shared secret | ✅ Optional | `STUDIO_WEBHOOK_SECRET` |

---

## Request Origin Verification

**No IP whitelisting:** Endpoints accept requests from any IP

**No origin header checking:** Webhooks processed regardless of origin

**No request signing:** Outbound messages not signed (webhook responses only)

---

## Behavior When Signature Validation Missing

**Meta POST requests:**
- No signature validation
- Any source can POST to `/whatsapp/webhook` with `MESSAGING_PROVIDER=meta`
- Cannot verify requests actually from Meta

**Twilio POST requests:**
- No signature validation
- Any source can POST to `/whatsapp/webhook` with `MESSAGING_PROVIDER=twilio`
- Cannot verify requests actually from Twilio
- Documented as security gap

**Studio POST requests:**
- Protected by shared secret if configured
- If not configured, any source can POST

---

## Studio Webhook Internal Nature

**Context:** Studio webhook is internal (Studio → Backend, both Twilio-controlled)

**Observation:** Shared secret authentication may be sufficient for internal flow

**Uncertainty:** Whether Twilio signature validation needed for Studio endpoint

**Current implementation:** Optional secret, rate limiting

---

## Malformed Payload Handling

**Studio webhook:**
- Custom body parser (`express.text()`)
- Safe JSON parsing with fallback for malformed payloads
- Returns 200 with error message to Studio (does not fail)

**Purpose:** Robustness, not security

**See:** Topic 5 (Webhooks & Inbound Flow) for parsing details

---

## HTTPS Enforcement

**Not enforced in application code**

**Expected deployment:** HTTPS termination at load balancer or reverse proxy

**No application-level redirect:** HTTP to HTTPS not handled by Express app

---

## Webhook Replay Protection

**No replay attack prevention:**
- No timestamp validation
- No nonce tracking
- Same payload can be submitted multiple times

**Idempotency for specific flows:**
- AutoLinksRequest has idempotency key (Topic 10)
- Not webhook-level protection, business logic level

---

## Related Documentation

- Topic 5 (Webhooks & Inbound Flow) — Complete webhook processing flow
- Topic 5 `notes.md` — Documents Twilio signature validation gap
- `rate-limiting.md` — Studio webhook rate limiting details

