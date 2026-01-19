# External Integrations — Notes

---

## WhatsApp Providers

**Twilio signature validation:** Code comment (TwilioProvider.js line 62) indicates TODO for POST webhook signature validation using `twilio.validateRequest()`. Currently only GET requests verified.

**Provider switching:** No hot-reload support. Changing `MESSAGING_PROVIDER` requires server restart to recreate singleton instance.

**Interactive button fallback:** Twilio provider falls back to text instructions. No validation that customer actually replies with "1" or "2". Any text triggers next state.

**Read receipt timing:** Meta read receipts sent immediately after webhook parsing. No confirmation that message successfully processed before marking as read.

**Phone number normalization:** Meta uses E.164 directly. Twilio strips `whatsapp:` prefix. No validation of phone number format before storing in database.

**Error retry:** Providers don't retry failed sends. Conversation service must handle retries if needed.

---

## Government Vehicle API

**Dataset resource IDs:** Configured via environment variables but never validated. Invalid resource ID causes 404 on every request, exhausts retries.

**Inactive dataset purpose:** Code uses inactive dataset as fallback but unclear when vehicles move from active to inactive. Is it deregistration, export, scrap?

**Field `kinui_mishari`:** Maps to model but often contains combined make+model. Normalization logic extracts model but may not handle all cases.

**VIN and engine fields:** Retrieved from API but not stored in User or Session models. Why retrieved if unused?

**Color field:** Stored as-is (Hebrew or English). No translation or normalization. Bot displays Hebrew color names to customers.

**Retry on API-level failure:** If API returns `success: false` (no records found), function doesn't retry. Is this correct? Or should it retry in case of temporary API issue?

**Plate sanitization timing:** Plate sanitized twice: once by validation util, once by vehicle service. Could validation return sanitized plate to avoid duplication?

**Concurrent lookups:** If multiple customers enter same plate simultaneously, multiple API calls made. No caching or deduplication at service level.

---

## n8n Integration

**Translation failures:** If part translation fails completely, sends Hebrew text to n8n. SerpAPI likely fails with Hebrew queries. Should this be caught and returned as error?

**Make translation retries:** Code retries make translation with first word only if Hebrew detected. How often does this happen in production? Should this logic be in translation util instead?

**Model English fields:** Code checks for `vehicle.modelEn` and `vehicle.makeEn` but these fields not populated by government API. When are they set?

**n8n response contract:** Supports two contracts (NEW and LEGACY) but unclear which contract n8n actually uses. Should one be deprecated?

**Leading equals sign:** Code strips leading `=` from n8n response. Root cause: n8n workflow misconfiguration. Should n8n workflow be fixed instead?

**Result limiting:** Results limited to 3 but n8n may return more. Why not configure n8n to return max 3? Is server-side limiting necessary?

**URL validation:** n8n returns URLs but code doesn't validate format or accessibility. Should URLs be validated before sending to customers?

**Auth token optional:** n8n auth token is optional. How is webhook protected if no auth? Is n8n URL secret enough?

**Retry on n8n error:** If n8n returns `success: false`, client doesn't retry. Should it retry in case of transient n8n error?

**Error classification:** Network errors and timeouts treated identically for retry logic. Should timeouts have different retry strategy (longer delay)?

**Customer notification flag:** Outcome includes `customerNotified` but worker decides message content. Is this flag actually used?

**Disabled vs failed:** If n8n disabled, returns `status: 'disabled'`. If n8n fails, returns `status: 'failed'`. Worker handles both identically. Should disabled be distinguished?

---

## Cross-Integration

**Provider abstraction completeness:** Not all methods have consistent behavior. For example, `markMessageAsRead()` works on Meta but no-ops on Twilio. Should interface indicate capability support?

**Error response format:** Each integration uses different error structure. WhatsApp providers return `{ success, error }`, government API returns `{ found, error }`, n8n returns `{ success, errorCode, errorMessage }`. Should these be normalized?

**Timeout configuration:** Each integration has separate timeout config. Should there be global default with per-integration override?

**Retry configuration:** Government API and n8n both implement retry logic with exponential backoff. Should this be extracted to shared utility?

**Correlation IDs:** n8n uses `X-Request-ID` header. WhatsApp providers don't support correlation IDs. Government API doesn't use correlation IDs. Should all integrations support request tracing?

**Circuit breaker pattern:** No circuit breakers implemented. If external API consistently fails, system continues retrying every request. Should circuit breakers be added?

**Health monitoring:** No integration health checks. If external API down, only discover when customer request fails. Should periodic health checks be added?

**Rate limiting:** No rate limiting enforced at integration layer. Rely on external APIs to rate limit. Should backend enforce rate limits to prevent account suspension?

