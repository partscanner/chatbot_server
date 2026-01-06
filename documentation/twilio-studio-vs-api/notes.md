# Twilio Studio vs Twilio API — Notes

---

## Open Questions

### 1. Studio Flow Documentation

**Observation:** Studio flow configured in Twilio console

**Not documented:** Visual flow structure, branching logic

**Location:** External (Twilio console)

---

### 2. Studio Flow Versioning

**Observation:** Studio flow not version controlled

**Unknown:** How flow changes are tracked

**Implication:** Flow and code can drift

---

### 3. Direct Webhook Usage

**Observation:** Direct webhook (`/whatsapp/webhook`) marked as "less used"

**Unknown:** Exact usage frequency

**Evidence:** Studio flow is primary based on code comments

---

### 4. Meta Provider Studio Alternative

**Observation:** Meta has no Studio equivalent

**Unknown:** Whether Meta offers similar orchestration tool

**Current:** Direct webhook only option for Meta

---

### 5. Provider Switching Process

**Observation:** Switch providers via `MESSAGING_PROVIDER` environment variable

**Unknown:** Production switching procedure

**Implication:** Different flows for different providers

---

### 6. Studio Timeout Value

**Observation:** Studio expects synchronous webhook response

**Documentation states:** ~10 seconds

**Not verified:** Exact timeout from Twilio

---

### 7. Twilio Webhook Signature Validation

**Observation:** `TwilioProvider.verifyWebhook()` returns false for POST

**Code comment:** "TODO: Implement signature validation"

**Current:** No cryptographic validation for Twilio webhooks

---

### 8. Studio Malformed JSON Frequency

**Observation:** Custom parser handles raw newlines

**Unknown:** How often Studio sends malformed JSON

**Evidence:** Production logs showed instances

---

### 9. Two State Models Consolidation

**Observation:** User and Session models both exist

**Unknown:** Whether consolidation planned or intentionally kept separate

**Current:** Both actively used

---

### 10. Studio Flow Modification History

**Observation:** Studio flow in external console

**Unknown:** When flow last modified, by whom

**Tracking:** Not in git history

---

### 11. Provider Feature Parity

**Observation:** Provider abstraction limits features

**Unknown:** Complete list of provider-specific features

**Known limitations:** Interactive buttons (Twilio), read receipts

---

### 12. Message Sending Path Selection

**Observation:** Multiple paths for sending messages

**Unknown:** Decision logic for which path to use

**Current:** Context-dependent (Studio flow vs agent vs worker)

---

### 13. Handoff Implementation Differences

**Observation:** Studio flow and direct webhook have different handoff logic

**Unknown:** Why not unified

**Current:** Two separate implementations

---

### 14. Session TTL Rationale

**Observation:** Session model has 30-minute TTL

**Unknown:** Why 30 minutes chosen

**Implication:** State lost after timeout

---

### 15. User Model Permanence

**Observation:** User model permanent (no TTL)

**Unknown:** How old users are cleaned up

**Current:** Never expires

---

### 16. Studio Response Field Usage

**Observation:** Backend returns `handoff_message` field

**Unknown:** Whether Studio uses this field

**Current:** Backend populates it

---

### 17. Rate Limiting Effectiveness

**Observation:** Studio webhook has 60 req/min rate limit

**Unknown:** Whether limit ever hit in production

**Monitoring:** Not documented

---

### 18. Direct API Retry Logic

**Observation:** Backend sends messages via Twilio API

**Unknown:** Retry behavior on failure

**Current:** Single attempt, errors logged

---

### 19. Message Persistence Timing

**Observation:** Messages saved to database after successful send

**Unknown:** What happens if save fails after send

**Current:** Message sent but not persisted

---

### 20. Provider Switching Impact

**Observation:** Switching providers changes message sending path

**Unknown:** Impact on existing conversations

**Current:** No documented migration procedure

---

### 21. Studio Flow Branching on Handoff

**Observation:** Backend returns `handoff: true`

**Unknown:** Whether Studio flow branches on this flag

**Current:** Contract exists, usage unclear

---

### 22. SAFE_SEND in Studio Flow

**Observation:** SAFE_SEND guards backend API sends

**Unknown:** Whether Studio respects SAFE_SEND

**Current:** Backend returns text, Studio sends regardless

---

### 23. Message ID Correlation

**Observation:** Twilio returns `sid` for sent messages

**Unknown:** How to correlate Studio-sent messages with backend state

**Current:** Studio sends, backend doesn't receive confirmation

---

### 24. Studio Error Handling

**Observation:** Backend returns error response to Studio

**Unknown:** How Studio handles error responses

**Current:** Backend returns safe fallback text

---

### 25. Webhook Delivery Guarantee

**Observation:** Studio and providers deliver webhooks

**Unknown:** Retry policy if webhook fails

**Current:** Assumed reliable delivery

---

### 26. Multiple Studio Flows

**Observation:** Backend supports one Studio webhook endpoint

**Unknown:** Whether multiple Studio flows can use same backend

**Current:** Single flow assumed

---

### 27. Studio Flow Testing

**Observation:** Studio flow not in code

**Unknown:** How Studio flow tested before deployment

**Current:** No documented testing procedure

---

### 28. Provider Migration Path

**Observation:** Two providers supported

**Unknown:** Procedure for migrating users from Twilio to Meta

**Current:** Provider selected at deployment

---

### 29. Conversation Model Usage

**Observation:** `Conversation` model created for handoff

**Unknown:** Whether used in direct webhook flow

**Evidence:** Primarily Studio flow

---

### 30. Message Direction Tracking

**Observation:** Messages saved with `direction` field

**Unknown:** Whether Studio-sent messages tracked as outbound

**Current:** Backend creates records for API sends only

---

## Limitations

### Studio Limitations

- Cannot access MongoDB
- Cannot execute backend logic
- Cannot call external APIs
- Twilio-only, no Meta support
- Visual flow not version controlled
- Webhook response timeout
- Sometimes sends malformed JSON

### Backend Limitations

- Cannot receive WhatsApp messages directly
- Depends on Studio for inbound (Twilio)
- Cannot control Studio flow execution
- Must conform to Studio response contract
- Multiple message sending paths

### Provider Abstraction Limitations

- Lowest common denominator features
- Interactive buttons not universal
- Read receipts not supported
- Provider-specific optimizations unavailable

### Architectural Limitations

- Two separate state models
- Two handoff implementations
- Malformed JSON handling required
- Order-dependent initialization
- External Studio dependency

---

## Related Topics

- Topic 5 (Webhooks & Inbound Flow) — Webhook endpoints, parsing
- Topic 6 (Bot Conversation Flow) — State machine, bot logic
- Topic 7 (Human Handoff) — Handoff implementations
- Topic 8 (Agent API) — Agent reply sending
- Topic 10 (Async Jobs & Auto-links) — Worker message sending
- Topic 11 (External Integrations) — WhatsApp providers
- Topic 12 (Data Models) — User vs Session models

