# n8n Integration — Response Handling

---

## Response Contracts

n8n client supports two response formats:

**NEW contract** (preferred):
```
{
  success: true,
  urls: ["url1", "url2", "url3"],
  count: 3
}
```

**LEGACY contract** (backward compatibility):
```
{
  success: true,
  results: [
    { title: "...", url: "...", price: "...", source: "...", rank: 1 },
    ...
  ]
}
```

---

## Response Normalization

Function `normalizeN8nResponse(data)` (lines 196-266 in client.js) converts both contracts to standard internal format.

Normalized response structure:
```
{
  success: boolean,
  urls: string[],
  count: number,
  results: object[]
}
```

**NEW contract handling:**
- `urls` is source of truth
- `count` defaults to `urls.length` if not provided
- `results` generated from URLs for backward compatibility (simple objects with URL and rank)

**LEGACY contract handling:**
- `results` is source of truth
- `urls` extracted from `results[].url` fields
- `count` set to `urls.length`

**Edge case** (count-only):
- If `count: 0` but no `urls` or `results`, return empty arrays

Invalid response: Missing all three fields throws error "Response missing required fields"

---

## Success Response Processing

PreHandoff service function `classifyOutcome()` (lines 251-324 in preHandoff.service.js) classifies normalized response.

Classification logic:
- Check `n8nResponse.success` flag
- Count URLs: `n8nResponse.urls.length`
- Check count field: `n8nResponse.count`
- Determine: `hasResults = urlsCount > 0 || count > 0`

**If `success && hasResults`:**
- Status: `'success_with_results'`
- Results: Max 3 items from `results` array
- URLs: Max 3 from `urls` array
- No customer notification flag (results will be formatted and sent)

**If `success && !hasResults`:**
- Status: `'no_results'`
- Customer notification: `noResultsHumanFollowup` message
- Empty results/urls arrays

---

## Error Response Processing

**If `success === false`:**
- n8n returned error response
- Extract error message from `error.message`, `errorMessage`, or default
- Status: `'failed'`
- Customer notification: `noResultsHumanFollowup` message

Client `normalizeError()` function (lines 277-303) classifies error types:
- `TIMEOUT` — Request timed out
- `INVALID_RESPONSE` — JSON parse error or schema mismatch
- `N8N_ERROR` — n8n returned error flag
- `NETWORK` — Network/fetch error
- `DISABLED` — Integration disabled

---

## Outcome Object Structure

Returned by `executePreHandoff()`, consumed by worker:

```
{
  status: string,              // 'success_with_results' | 'no_results' | 'failed' | 'disabled'
  results: object[],           // 0-3 result objects
  urls: string[],              // 0-3 URL strings
  resultsCount: number,        // Count (max 3)
  errorCode: string | null,    // Error code if failed
  errorMessage: string | null, // Error message if failed
  normalized: object,          // Original normalized payload (searchline, car_type)
  customerNotified: boolean,   // true if customer message prepared
  customerMessageKey: string | null,     // i18n key for customer message
  customerMessageText: string | null,    // Resolved customer message text
  meta: {
    requestId: string,
    durationMs: number,
    attempts: number,
    timestamp: string
  }
}
```

---

## Special Response Handling

**Leading equals sign:** n8n workflow misconfiguration sometimes returns `={"success":true,...}`. Client strips leading `=` before JSON parse (lines 153-157 in client.js).

**Empty success response:** `{ success: true }` with no data fields treated as `count: 0`, returns `no_results` status.

**Malformed JSON:** Logged with first 500 chars of raw text, returns `INVALID_RESPONSE` error code.

**HTTP error status:** Any non-2xx status throws error, triggers retry logic.

---

## Result Limiting

Results limited to 3 items maximum (lines 313-315 in preHandoff.service.js):
- `results.slice(0, 3)`
- `urls.slice(0, 3)`
- `Math.min(count, 3)`

Rationale: Formatting function expects max 3 results, WhatsApp message length constraints.

---

## Response Logging

n8n client logs (lines 117-123 in preHandoff.service.js):
- Success flag
- URLs count
- Count field value
- Duration in milliseconds
- Error code (if present)

PreHandoff service logs:
- Outcome status classification
- Customer notification flag and message key
- Normalized payload for correlation

---

## Response Storage

Full outcome stored in multiple locations:

**`AutoLinksRequest` model:**
- `results` array (if success)
- `errorCode`, `errorMessage` (if failed)
- `n8nDurationMs`, `sendDurationMs`

**`Conversation.preHandoff` field:**
- Complete n8n response data
- Meta object with timing and attempts
- Normalized payload

**`Conversation.automation` field:**
- Derived flags: `n8nStatus`, `autoResultsSent`, `failure`
- Job metadata: `linksJobId`, `linksSentAt`

See Topic 10 for complete persistence flow.

---

## Code Locations

- Lines 196-266 (client.js): Response normalization
- Lines 251-324 (preHandoff.service.js): Outcome classification
- Lines 54-64 (client.js): Success response return
- Lines 277-303 (client.js): Error normalization
- Lines 153-157 (client.js): Leading equals sanitization

