# Topic 5: Webhooks & Inbound Flow — Summary

**Documentation Created:** January 5, 2026  
**Code Version:** Current as of documentation date

---

## Files Created

**Folder:** `documentation/webhooks-and-inbound-flow/`

**7 documentation files:**

1. **`overview.md`** — What inbound flow means, webhook role, provider vs Studio webhooks, six-stage flow
2. **`endpoints.md`** — Exact endpoints, HTTP methods, aliases, route mounting order, security
3. **`provider-parsing.md`** — Meta/Twilio/Studio payload structures, normalization, parsing strategies
4. **`inbound-processing-flow.md`** — Step-by-step flows for provider webhook and Studio webhook
5. **`content-type-and-body-parsing.md`** — Why Studio needs custom parser, consequences of misconfiguration
6. **`notes.md`** — 23 open questions about webhook behavior, validation, and unclear patterns
7. **`SUMMARY.md`** — Documentation overview and key findings

---

## What Was Documented

### Inbound Flow Stages (overview.md)

**Covered:**
- Definition of inbound flow (external messages entering backend)
- Role of webhooks (HTTP callbacks from providers)
- Two webhook types (provider webhook vs Studio webhook)
- Key architectural decision (Studio routes mounted before global parsers)
- Six-stage flow: Request enters → Body parsing → Validation → Provider detection → Normalization → Dispatch
- Provider abstraction layer (factory pattern, singleton instances)

### Endpoints (endpoints.md)

**Covered:**
- Provider webhook: `/whatsapp/webhook` (GET for verification, POST for messages)
- Provider webhook alias: `/webhooks/twilio/whatsapp` (backward compatibility)
- Studio webhook: `/studio/bot-webhook` (POST only)
- Route mounting order (Studio before global parsers)
- Middleware stack (Studio: text parser → rate limit → auth → handler)
- Security (header-based auth for Studio, rate limiting 60 req/min)
- Base path configuration (`API_BASE_PATH` env var)
- 404 handling with helpful hints

### Provider Parsing (provider-parsing.md)

**Covered:**
- Meta payload structure (nested: entry → changes → value → messages)
- Twilio payload structure (flat: MessageSid, From, Body)
- Studio payload structure (flat with PascalCase or lowercase)
- Malformed JSON issue (raw newlines in Studio payloads)
- Safe parsing strategy (three-step fallback: JSON.parse → URL-encoded → regex)
- Normalization to common format (messageId, from, timestamp, text, type)
- Phone number normalization (strip "whatsapp:" and "+" prefixes)
- Message type filtering (text, button, list for Meta; text only for Twilio)
- Empty results handling (log and continue, never throw)

### Inbound Processing Flow (inbound-processing-flow.md)

**Covered:**
- Provider webhook flow (11 steps from HTTP request to dispatch)
- Studio webhook flow (14 steps with different error handling)
- Async vs synchronous response patterns
- Provider webhook: respond 200 immediately, process asynchronously
- Studio webhook: process first, respond with bot reply
- Logging patterns (emoji-based for provider, request ID for Studio)
- Error handling (log and continue vs safe fallback reply)
- Flow comparison table (entry, parsers, rate limiting, response)

### Content-Type and Body Parsing (content-type-and-body-parsing.md)

**Covered:**
- Why Studio needs custom parser (malformed JSON with raw newlines)
- Studio malformed JSON problem (example from production)
- Solution: `express.text()` route-specific parser + manual JSON parsing
- Mount order critical (Studio before global parsers)
- Consequences of misconfiguration (400 errors, empty message arrays)
- Body parser configuration details (limits, types, options)
- Middleware order in app.js (Studio → parsers → routes)
- Route-specific parser pattern
- Preserving raw newlines (user intent)

---

## Key Findings

### 1. Two Independent Webhook Systems

**Current Implementation:**
- **Provider Webhook:** `/whatsapp/webhook` — receives messages from Meta/Twilio, processes asynchronously
- **Studio Webhook:** `/studio/bot-webhook` — executes bot logic for Twilio Studio, returns synchronous response

**Critical Difference:** Studio webhook does NOT send WhatsApp messages. It returns bot reply text to Studio, which sends messages.

### 2. Studio Route Mounting Order Critical

**Code Pattern (app.js lines 58-68):**
```
1. Mount Studio routes (with express.text() parser)
2. Mount global parsers (express.json(), express.urlencoded())
3. Mount other routes (use global parsers)
```

**Rationale:** Twilio Studio sends malformed JSON. Studio routes bypass global JSON parser to use custom text parser with fallback logic.

**Impact:** Changing mount order breaks Studio webhook (returns 400 on malformed JSON).

### 3. Provider Abstraction Layer

**Pattern:** Factory function + singleton instances

**Providers:**
- `MetaProvider` — Meta WhatsApp Cloud API (nested payload, buttons/lists supported)
- `TwilioProvider` — Twilio WhatsApp API (flat payload, text only)

**Interface Methods:**
- `verifyWebhook()` — Handle GET verification
- `parseWebhook()` — Normalize payload to standard format
- `markMessageAsRead()` — Send read receipt (Meta only)

**Selection:** `config.messagingProvider` environment variable, determined at startup.

### 4. Malformed JSON Handling

**Problem:** Twilio Studio sends JSON with raw newlines in string fields (invalid JSON).

**Example:**
```json
{
  "body": "line1
line2"
}
```

**Solution:** Three-step fallback parsing:
1. Try `JSON.parse()`
2. Try URL-encoded parsing
3. Try regex extraction

**Current Behavior:** Preserves raw newlines (user intent) and successfully parses most malformed payloads.

### 5. Respond-First vs Process-First

**Provider Webhook:**
- Sends 200 OK immediately
- Processes messages asynchronously
- Avoids webhook timeouts

**Studio Webhook:**
- Processes message synchronously
- Returns 200 with bot reply
- Studio needs reply to send to customer

**Rationale:** Different provider expectations and use cases.

### 6. Error Handling Philosophy

**Provider Webhook:** Log and continue
- Errors don't stop processing other messages
- Webhook already returned 200 OK
- No retries

**Studio Webhook:** Always return 200 with safe fallback
- Never return 4xx/5xx to Studio
- Prevents Studio retries
- Always provide reply (even if error)

**Pattern:** Never break provider's webhook by throwing or returning errors.

### 7. No Signature Validation (Yet)

**Meta:** Verification only for GET (initial setup), no POST validation

**Twilio:** TODO comment in code (line 88 of TwilioProvider.js)

**Studio:** Header-based secret authentication

**Security Concern:** Provider webhook POST requests not cryptographically validated.

### 8. Normalization to Standard Format

**All providers normalized to:**
```javascript
{
  messageId: string,
  from: string,         // Digits only
  timestamp: string,
  text: string,
  type: string          // 'text' | 'button' | 'list'
}
```

**Phone Format:** `"whatsapp:+972501234567"` → `"972501234567"`

**Type Mapping:** Meta buttons/lists → `type: 'text'` with title as text content

### 9. Rate Limiting Only for Studio

**Provider Webhook:** No rate limiting (relies on provider)

**Studio Webhook:** 60 requests/minute per IP

**Rationale:** Studio calls are from known Twilio IPs, need abuse protection.

### 10. Single Provider Per Runtime

**Current Limitation:** `config.messagingProvider` set at startup, applies to all requests.

**Implication:** Cannot handle both Meta and Twilio webhooks simultaneously.

**Code Path:** Provider singleton created at module load (before server starts).

---

## Open Questions (23 Total)

**Documented in `notes.md`:**

**Security & Validation:**
1. Twilio signature validation not implemented (TODO in code)
2. Meta verify token optional — when required?
3. Meta POST webhook signature validation needed?
4. No validation of normalized phone numbers
5. No webhook signature validation for Meta

**Request Handling:**
6. No request ID for provider webhook (Studio has it)
7. markMessageAsRead() failure handling strategy
8. Studio webhook always returns 200 (even errors) — why?
9. Provider webhook message order guaranteed?
10. No deduplication for provider webhook
11. No webhook retry handling for failed processing

**Implementation Details:**
12. Studio auth middleware file location
13. Rate limit key logging for every request — intentional?
14. Studio "handoff_message" field — who consumes it?
15. Studio flow must send reply before handoff — enforced how?
16. Twilio standard webhook vs Studio webhook — both active?
17. Timestamp handling inconsistency (seconds vs milliseconds)
18. Message type "text" for buttons/lists — loses information?
19. No media handling for Twilio (TODO)
20. Studio payload case sensitivity — both needed?
21. Provider singleton initialization error handling
22. Studio regex extraction complexity — how often needed?
23. Provider detection per request vs startup
24. Empty message array logging — why empty?

---

## Intentionally NOT Documented

**Deferred to other topics:**

- **State machine processing** → Topic 6 (State Machine - Bot)
- **Session/User creation** → Topics 6, 12 (State Machine, Data Models)
- **Handoff logic** → Topic 7 (Human Handoff)
- **Outbound message sending** → Not yet documented
- **Socket.IO real-time updates** → Topic 9 (Socket.IO Realtime)
- **Async jobs (auto-links, n8n)** → Topics 10, 11 (Async Jobs, External Integrations)
- **Security hardening** → Topic 13 (Security)
- **Signature validation implementation** → Topic 13 (Security)
- **Rate limiting strategy** → Topic 13 (Security)

---

## Code Quality Observations

### Strengths

**1. Provider Abstraction**
- Clean separation between provider logic and business logic
- Easy to add new providers (implement interface)
- Singleton pattern prevents duplicate initialization

**2. Defensive Parsing**
- Studio three-step fallback handles edge cases
- Never throws on malformed input
- Always provides safe fallback responses

**3. Webhook Best Practices**
- Provider webhook responds 200 immediately
- Asynchronous processing avoids timeouts
- Studio webhook always returns 200 (prevents retries)

**4. Detailed Logging**
- Emoji-based logging for scanability
- Request ID tracing for Studio
- Diagnostic logging for parsing failures

**5. Error Isolation**
- Provider webhook: errors don't stop other messages
- Studio webhook: errors return safe fallback
- No error propagation to providers

### Areas of Uncertainty

**1. Incomplete Validation**
- No Twilio signature validation (TODO)
- No Meta POST validation
- No phone number format validation

**2. Single Provider Limitation**
- Cannot handle multiple providers simultaneously
- Provider selection at startup, not per request

**3. No Deduplication**
- Webhook retries process messages twice
- No message ID tracking

**4. Inconsistent Timestamp Handling**
- Meta provides timestamp (seconds)
- Twilio generates locally (milliseconds)
- No normalization to consistent format

**5. Studio Parsing Complexity**
- 56 lines of regex fallback logic
- Unclear how often fallback needed
- Complex maintenance burden

---

## Verification Methods

**All documentation based on:**

1. **Direct code reading** — Controllers, routes, providers (800+ lines)
2. **Payload examples** — From code comments (production logs)
3. **No assumptions** — Every behavior verified in code
4. **No speculation** — Uncertainties documented in notes.md

**Files Analyzed:**
- `src/app.js` (298 lines)
- `src/routes/whatsapp.routes.js` (12 lines)
- `src/routes/studio.routes.js` (124 lines)
- `src/controllers/whatsapp.controller.js` (78 lines)
- `src/controllers/studio.controller.js` (377 lines)
- `src/config/whatsapp.js` (93 lines)
- `src/providers/MetaProvider.js` (504 lines)
- `src/providers/TwilioProvider.js` (340 lines)

**Total:** ~1,826 lines of webhook-related code documented

---

## Lines of Code Documented

**Webhook & Parsing Code:**
- Provider webhook: ~90 lines (routes + controller)
- Studio webhook: ~500 lines (routes + controller + parsing)
- Provider abstraction: ~93 lines (factory)
- MetaProvider: ~504 lines (parsing + verification)
- TwilioProvider: ~340 lines (parsing + verification)
- App routing: ~60 lines (relevant sections)

**Total:** ~1,587 lines of inbound flow code documented

---

## Documentation Complete

Topic 5: Webhooks & Inbound Flow is now documented.

