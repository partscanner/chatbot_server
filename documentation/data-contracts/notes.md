# Data Contracts & Formats — Notes

---

## Validation Status

**Twilio webhook signature:**
- POST signature validation not implemented (TODO)
- Should use `twilio.validateRequest()` with `X-Twilio-Signature` header
- Currently returns `false` (not verified)

Location: `src/providers/TwilioProvider.js` (lines 78-91)

---

**Studio webhook signature:**
- Uses shared secret (`X-Studio-Secret` header)
- Shared secret authentication (not cryptographic signature)

Location: `src/middleware/studioAuth.js`

---

**n8n response schema:**
- No strict schema validation
- Accepts both NEW and LEGACY contracts
- Missing fields cause runtime errors

Location: `src/integrations/n8n/client.js`

---

## Message Type Support

**Twilio:**
- Media messages (`NumMedia > 0`) logged as TODO
- Returns empty array (not processed)

Location: `src/providers/TwilioProvider.js` (lines 129-133)

---

**Meta:**
- `image`, `audio`, `video`, `document` types logged
- Not processed, no error thrown

Location: `src/providers/MetaProvider.js`

---

## Timestamp Behavior

**Twilio/Studio:**
- No timestamp in webhook payload
- Generated locally: `Date.now().toString()`
- Approximate, not exact message send time

**Meta:**
- Provides Unix seconds
- Converted to milliseconds for consistency

---

## Field Casing

**Studio webhook:**
- Supports both PascalCase and lowercase
- Reason unclear (likely backward compatibility)

**Other webhooks:**
- Meta: lowercase only
- Twilio: PascalCase only

---

## n8n Contract Evolution

**Two contracts supported:**
- NEW (preferred): `{ success, urls, count }`
- LEGACY: `{ success, results[] }`

Backend supports both for backward compatibility. No deprecation plan.

---

## Government API Behavior

**Plate as number:**
- Must be numeric value, not string
- API returns empty if string provided
- Not documented in official API docs

**Multiple datasets:**
- Active and inactive datasets
- Different resource IDs
- Backend tries both sequentially

**Hebrew fields:**
- All vehicle data in Hebrew
- Requires normalization/translation
- Some fields have English equivalents (not all)

---

## Phone Number Formats

**Three formats observed:**
- `whatsapp:+972...` (Twilio)
- `+972...` (E.164)
- `972...` (digits only)

All converted to digits-only. No format validation, only normalization.

---

## Response Size Limits

**n8n:**
- Max 3 results returned to customer
- Full response may contain more
- Truncation in preHandoff service

**Government API:**
- Limit set to 1 in query
- Only first match needed

---

## Error Response Variations

**n8n:**
- Error message in `error.message`, `errorMessage`, or neither
- No consistent error structure
- Client handles all variations

**Government API:**
- `success: false` or `records: []` both mean "not found"
- HTTP errors vs API-level errors handled differently

---

## Malformed JSON Handling

**Studio webhook:**
- Raw newlines in JSON (invalid)
- Standard parser fails
- Regex fallback preserves newlines as-is
- Newlines are user-typed content

**n8n:**
- Leading `=` sometimes present (workflow misconfiguration)
- Stripped before parsing

---

## Translation Fallbacks

**Part description:**
- Multiple fallback layers (dictionary, cache, provider)
- Original text used if all fail
- n8n may receive Hebrew if translation fails

**Vehicle make/model:**
- Aggressive fallback (strip Hebrew, use UNKNOWN)
- n8n never receives Hebrew (blocked by validation)

---

## Data Persistence

**Webhook metadata not persisted:**
- Studio: `ConversationSid`, `FlowSid`, `ExecutionSid`
- Twilio: `To`, `AccountSid`
- Meta: `metadata`, `contacts`

**n8n results:**
- URLs array and count persisted
- Individual result objects (title, price, source, rank) not persisted

---

## Retry Logic

**Government API:**
- Retries on timeout and network errors
- No retry on HTTP 4xx/5xx

**n8n:**
- Retries on timeout and network errors
- No retry on n8n error response (`success: false`)

**Webhooks:**
- No retry logic (provider responsible)

---

## Configuration Dependencies

**Environment-specific:**
- Government API: Different resource IDs per environment
- n8n: Different webhook URLs per environment
- Twilio/Meta: Different credentials per environment

No runtime switching, provider/dataset selection at startup only.

---

## Undocumented Behaviors

**Studio malformed JSON:**
- Frequency unknown
- Production logs show occurrences
- No pattern identified

**n8n leading `=`:**
- Workflow misconfiguration
- Not consistently present
- Stripped as precaution

**Government API response time:**
- Varies significantly (1s to 10s)
- No SLA documented
- Timeout set conservatively

---

## Related Topics

- Topic 5 (Webhooks & Inbound Flow) — Webhook processing
- Topic 10 (Async Jobs & Auto-links) — n8n integration
- Topic 11 (External Integrations) — Provider implementations
- Topic 12 (Data Models) — Data persistence
- Topic 13 (Security) — Webhook validation
