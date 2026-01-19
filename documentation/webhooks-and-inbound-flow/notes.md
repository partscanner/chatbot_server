# Webhooks & Inbound Flow — Notes and Open Questions

**Last Updated:** January 5, 2026

---

## Purpose of This File

This file lists factual uncertainties, inconsistencies, or unclear patterns found in the webhook and inbound flow code. No speculation, no recommendations, only observations.

---

## 1. Twilio Signature Validation Not Implemented

**Observation:** Twilio provider's `verifyWebhook()` returns `false` for POST requests.

**Code Comment (TwilioProvider.js lines 71, 88):**
"TODO: Implement proper HMAC-SHA256 signature validation in a future step."
"TODO: Implement signature validation using twilio.validateRequest()"

**Current Behavior:** Twilio webhook POST requests not validated. Any source can POST to `/whatsapp/webhook` when `MESSAGING_PROVIDER=twilio`.

**Security Implication:** Not validated means spoofed webhooks possible.

**Question:** When will signature validation be implemented? Is this a security risk in current deployment?

---

## 2. Meta Verify Token Optional

**Observation:** `META_VERIFY_TOKEN` is optional in config (Topic 4).

**Code (MetaProvider.js lines 84-95):**
```javascript
if (mode === 'subscribe' && token === this.verifyToken) {
  // Success
} else {
  // Failure
}
```

**Current Behavior:** If `META_VERIFY_TOKEN` not set, `this.verifyToken` is undefined or empty string.

**Question:** Does Meta verification fail if token not configured? Or does Meta not require verification for some account types?

**Uncertainty:** Whether verification actually enforced or optional for Meta.

---

## 3. No Request ID for Provider Webhook

**Observation:** Studio webhook generates request ID for tracing. Provider webhook does not.

**Studio Code (studio.controller.js line 305):**
```javascript
const requestId = getOrCreateRequestId(req);
```

**Provider Webhook:** No equivalent code in `whatsapp.controller.js`.

**Question:** Why the difference? Should provider webhook also use request IDs for tracing?

**Uncertainty:** Whether this is intentional design or oversight.

---

## 4. markMessageAsRead() Failure Handling

**Code (whatsapp.controller.js line 53):**
```javascript
await messagingProvider.markMessageAsRead(message.messageId);
```

**Observation:** No try-catch around this call. Errors would propagate to outer catch block (line 68).

**Current Behavior:** If `markMessageAsRead()` fails, error logged but message still processed.

**Question:** Should read receipt failures stop message processing? Current behavior suggests no.

**Uncertainty:** Whether this is intentional or should have explicit error handling.

---

## 5. Studio Webhook Always Returns 200

**Observation:** Studio controller always returns 200, even on errors.

**Code (studio.controller.js lines 330-341, 349-359):**
```javascript
// Parse failure
return res.status(200).json(buildStudioResponse({ ... }));

// General error
return res.status(200).json(buildStudioResponse({ ... }));
```

**Rationale (no explicit comment):** Presumably to prevent Studio retries.

**Question:** Does Twilio Studio retry on non-2xx responses? If so, would retries cause duplicate processing?

**Uncertainty:** Whether 200-on-error is Twilio best practice or defensive coding.

---

## 6. Provider Webhook Message Order

**Code (whatsapp.controller.js lines 48-71):**
```javascript
for (const message of messages) {
  // Process each message
}
```

**Observation:** Messages processed sequentially in array order.

**Question:** Does provider guarantee chronological order in webhook payload?

**Meta Documentation:** Not checked in code.
**Twilio Behavior:** Single message per webhook (flat payload), so order N/A.

**Uncertainty:** Whether processing order matches send order for Meta (multiple messages per webhook).

---

## 7. No Deduplication for Provider Webhook

**Observation:** No check for duplicate message IDs.

**Current Behavior:** If provider sends same webhook twice (retry), messages processed twice.

**Question:** Does provider guarantee at-most-once delivery? Or should backend implement deduplication?

**Uncertainty:** Whether deduplication needed or provider handles it.

---

## 8. Studio Auth Middleware Location

**Observation:** `studioAuth` middleware not in `src/middleware/` folder during codebase search.

**Code Reference (studio.routes.js line 31):**
```javascript
import { studioAuth } from '../middleware/studioAuth.js';
```

**Question:** Does this file exist? If not, what's the actual auth implementation?

**Uncertainty:** Need to verify file exists and read implementation.

---

## 9. Rate Limit Key Generation Logging

**Code (studio.routes.js lines 67-71):**
```javascript
keyGenerator: (req) => {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  console.log(`[StudioRateLimit] Generated key for IP: ${ip} (X-Forwarded-For: ${req.headers['x-forwarded-for'] || 'none'})`);
  return ip;
},
```

**Observation:** Logs rate limit key for EVERY request (not just when limited).

**Question:** Is this intentional for debugging? Or should logging only happen on limit reached?

**Uncertainty:** Whether this creates excessive logs in production.

---

## 10. Studio "handoff_message" Field

**Code (studio.controller.js lines 206-212):**
```javascript
export function buildStudioResponse({ handoff, reply, handoffMessage }) {
  return {
    handoff: Boolean(handoff),
    reply: reply || '',
    handoff_message: handoffMessage || null
  };
}
```

**Observation:** Response includes `handoff_message` field.

**Question:** Who consumes this field? Studio flow? Agent dashboard? Where is it used?

**Uncertainty:** Where `handoff_message` data goes and how it's displayed.

---

## 11. Studio Flow Must Send Reply Before Handoff

**Code Comment (studio.controller.js lines 189-196):**
"CRITICAL: Studio MUST send `reply` to customer BEFORE handoff. If Studio ignores `reply` when `handoff=true`, the NO_RESULTS message will not reach the customer."

**Observation:** Comment states Studio must send reply, but no code enforcement.

**Question:** Is this a Studio flow configuration requirement? Can backend enforce it?

**Uncertainty:** Whether this is reliably configured in all Studio flows.

---

## 12. Twilio Standard Webhook vs Studio Webhook

**Observation:** Two different Twilio integrations:
- Standard Twilio webhook (`/whatsapp/webhook` with `MESSAGING_PROVIDER=twilio`)
- Studio webhook (`/studio/bot-webhook`)

**Question:** Can both be active simultaneously? Or are they mutually exclusive?

**Current Code:** Both can be active (separate endpoints, separate services).

**Uncertainty:** Production deployment uses which integration(s)?

---

## 13. No Webhook Retry Handling

**Observation:** Provider webhook sends 200 immediately, processes asynchronously.

**Current Behavior:** If processing fails after 200 sent, no retry or notification.

**Question:** Should failed messages be queued for retry? Or logged for manual review?

**Uncertainty:** How failed messages are currently handled in production.

---

## 14. Timestamp Handling Inconsistency

**Meta:** Provides timestamp in seconds
**Twilio:** No timestamp, generated locally with `Date.now()` (milliseconds)
**Studio:** No timestamp at all

**Code (TwilioProvider.js line 125):**
```javascript
timestamp: Date.now().toString(), // Twilio doesn't provide timestamp in webhook
```

**Question:** Do services expect timestamps in seconds or milliseconds?

**Uncertainty:** Whether generated timestamp format matches Meta format.

---

## 15. Message Type "text" for Buttons/Lists

**Code (MetaProvider.js lines 165-171):**
```javascript
// Button reply
messages.push({
  messageId: message.id,
  from: message.from,
  timestamp: message.timestamp,
  text: buttonTitle,
  type: 'text'  // Not 'button'
});
```

**Observation:** Button and list replies normalized to `type: 'text'` with title as text.

**Question:** Does this lose information? Do services need to distinguish button clicks from text?

**Uncertainty:** Whether normalizing to `'text'` appropriate or should preserve original type.

---

## 16. No Media Handling for Twilio

**Code (TwilioProvider.js lines 129-133):**
```javascript
} else if (NumMedia && parseInt(NumMedia) > 0) {
  console.log(`📩 [Twilio] Media message received (NumMedia: ${NumMedia}) - TODO: implement media handling`);
  return messages; // Empty array
}
```

**Current Behavior:** Media messages ignored.

**Question:** When will media handling be implemented? Is this needed for production?

**Uncertainty:** Whether customers send media messages and how they're currently handled (or not).

---

## 17. Studio Payload Case Sensitivity

**Code (studio.controller.js lines 166-175):**
```javascript
function normalizeStudioPayload(body) {
  return {
    from: body.From || body.from,
    body: body.Body || body.body,
    // ... supports both PascalCase and lowercase
  };
}
```

**Observation:** Function supports both cases.

**Question:** Why both? Is lowercase legacy? Does Twilio send both formats?

**Uncertainty:** When each format is used and whether both are still necessary.

---

## 18. No Validation of Normalized Phone Numbers

**Observation:** Phone numbers normalized to digits only, but no format validation.

**Example:** `"whatsapp:+ABC123"` → `"ABC123"` (invalid but not rejected)

**Question:** Should phone numbers be validated after normalization?

**Uncertainty:** Whether invalid phones handled by downstream services or should fail early.

---

## 19. Provider Singleton Pattern

**Code (whatsapp.js lines 26-28, 61-62):**
```javascript
let metaProviderInstance = null;
let twilioProviderInstance = null;

const messagingProvider = getMessagingProvider();
```

**Observation:** Provider created at module load time, before server starts.

**Question:** If provider initialization fails, does server refuse to start?

**Uncertainty:** Error handling for provider initialization errors.

---

## 20. Studio Regex Extraction Complexity

**Code (studio.controller.js lines 99-155):** Complex regex logic to extract fields.

**Observation:** Fallback is extensive (56 lines).

**Question:** How often does fallback execute? Is it frequently needed or rare edge case?

**Uncertainty:** Whether complexity justified by frequency of malformed JSON.

---

## 21. Provider Detection Per Request

**Observation:** Provider determined at startup, not per request.

**Code (whatsapp.js line 62):**
```javascript
const messagingProvider = getMessagingProvider();
```

**Question:** Could same backend handle both Meta and Twilio webhooks dynamically?

**Current Implementation:** No. Single provider for entire runtime.

**Uncertainty:** Whether multi-provider support ever needed or intentionally not supported.

---

## 22. No Webhook Signature Validation for Meta

**Observation:** Meta webhook verification only for GET (initial setup).

**Code (MetaProvider.js lines 73-104):** Only `verifyWebhook()` for GET requests.

**Question:** Does Meta POST webhook include signature header? Should it be validated?

**Uncertainty:** Whether Meta provides webhook signature and whether it should be checked.

---

## 23. Empty Message Array Logging

**Code (whatsapp.controller.js lines 41-44):**
```javascript
if (messages.length === 0) {
  console.log('📭 No actionable messages in webhook');
  return;
}
```

**Observation:** Logs but doesn't indicate why messages empty.

**Possible Reasons:** Invalid payload, status update, media message, button reply (for Twilio)

**Question:** Should logging be more specific about why no messages?

**Uncertainty:** Whether more detailed logging needed for debugging.

---

## Deferred to Other Topics

**Not documented here:**

- State machine processing after dispatch (Topic 6)
- Session/User creation logic (Topic 6, 12)
- Handoff logic (Topic 7)
- Outbound message sending
- Socket.IO real-time updates (Topic 9)
- Async jobs (auto-links, n8n) (Topic 10, 11)
- Security hardening recommendations (Topic 13)
- Webhook signature validation implementation (Topic 13)
- Rate limiting strategy and effectiveness (Topic 13)

