# n8n Integration — Failure Modes

---

## Failure Categories

n8n client never throws exceptions. All failures returned as normalized error responses with specific error codes.

Five error codes defined in `types.js` (lines 46-52):
- `DISABLED` — Integration disabled in configuration
- `TIMEOUT` — Request exceeded timeout limit
- `NETWORK` — Network/fetch error (DNS, connection, etc.)
- `INVALID_RESPONSE` — JSON parse error or schema mismatch
- `N8N_ERROR` — n8n returned error response

---

## Disabled Integration

Check performed before HTTP request (lines 29-42 in client.js).

If `!config.n8n`, return:
```
{
  success: false,
  results: [],
  errorCode: 'DISABLED',
  errorMessage: 'n8n integration is disabled',
  meta: { requestId, durationMs: 0, attempts: 0 }
}
```

PreHandoff service also checks (lines 78-98) and returns `status: 'disabled'` outcome.

Worker handles disabled status: skips n8n, sends "agent will search" message, creates conversation.

---

## Timeout Failures

Timeout enforced via AbortController (lines 106-107 in client.js). Signal aborts fetch after `config.n8n.timeoutMs`.

AbortError caught (lines 177-179): Converts to error message "Request timed out after {timeoutMs}ms"

Error code: `TIMEOUT`

Retry behavior: Yes (if attempts remaining)

---

## Network Failures

Network errors: DNS failure, connection refused, fetch errors

Caught in try-catch wrapper (lines 173-182 in client.js)

Error code: `NETWORK`

Retry behavior: Yes (if attempts remaining)

---

## Invalid Response Failures

Three scenarios trigger `INVALID_RESPONSE` error:

**JSON parse error** (lines 151-164):
- Response body is not valid JSON
- Leading `=` stripped first, then parse attempted
- Logs parse error and first 500 chars of raw text

**Response not an object** (lines 198-200):
- Response is null, array, or primitive
- Error: "Response is not an object"

**Missing required fields** (lines 256-258):
- Response missing `urls`, `results`, and `count` fields (all three)
- Error: "Response missing required fields: expected urls[], results[], or count"

Retry behavior: No (invalid response unlikely to fix on retry)

---

## n8n Error Response

n8n returns `{ success: false, error: {...} }` or `{ success: false, errorMessage: "..." }`

Handled in normalization (lines 206-218 in client.js):
- Extract error message from `error.message`, `errorMessage`, or default
- Return normalized response with `success: false`, empty results
- Log: "Response indicates failure: {errorMessage}"

Error code: `N8N_ERROR`

Retry behavior: No (n8n processed request, returned controlled failure)

---

## Retry Logic

Function `searchParts()` implements retry loop (lines 47-77 in client.js).

Max attempts: `config.n8n.retryCount + 1` (default: 2 total attempts)

Backoff: Exponential `retryDelayMs * (2 ^ attempt)`
- Attempt 0: No delay (initial try)
- Attempt 1: 1000ms delay (if retryDelayMs = 1000)

Retry conditions:
- Timeout errors
- Network errors

No retry for:
- Invalid response errors
- n8n error responses
- Disabled integration

Last attempt: Returns error response instead of retrying

---

## HTTP Error Status

Non-2xx status codes throw error immediately (lines 144-147 in client.js):
- Log status code, status text, body prefix
- Throw error: "n8n webhook returned HTTP {status}: {statusText}"
- Classified as `NETWORK` error
- Triggers retry logic

---

## Worker Error Handling

Worker treats n8n failures as non-fatal (code comment line 144 in workerProcessor.js): "Phase 3 Final: n8n failure is NOT fatal"

On n8n error:
1. Catch error from `executePreHandoff()`
2. Convert to controlled failure outcome: `{ status: 'failed', results: [], errorCode, errorMessage }`
3. Log as non-fatal
4. Continue processing: send "agent will search" message
5. Create conversation for agent
6. Set `AutoLinksRequest.status = 'error'` but mark conversation as created

Customer still handed off to agent, conversation visible in dashboard.

---

## Failure Response Structure

All failures return normalized response:

```
{
  success: false,
  results: [],
  urls: [],
  count: 0,
  errorCode: string,
  errorMessage: string,
  meta: {
    requestId: string | undefined,
    durationMs: number,
    attempts: number
  }
}
```

PreHandoff service converts to outcome:

```
{
  status: 'failed',
  results: [],
  urls: [],
  resultsCount: 0,
  errorCode: string,
  errorMessage: string,
  normalized: object,
  customerNotified: true,
  customerMessageKey: 'noResultsHumanFollowup',
  customerMessageText: string,
  meta: {...}
}
```

---

## Failure Logging

Comprehensive logging at each failure point:
- Request attempt number
- Error type and message
- Retry decision and delay
- Final error code and classification
- Worker-level error handling decision

Example log sequence:
```
[N8N][attempt 1/2] Request failed, retrying in 1000ms: Request timed out after 15000ms
[N8N] ❌ HTTP error 500: Internal Server Error. Body: {...}
[WORKER] ❌ n8n execution failed: TIMEOUT
[WORKER] ⚠️  Converting to controlled failure result (will still send message + create conversation)
```

---

## Edge Cases

**Empty success response:** `{ success: true }` with no data treated as `no_results`, not error

**Partial data:** `{ success: true, count: 0 }` valid response, returns `no_results`

**Mixed success/error:** If `success: true` but error fields present, error fields ignored

**Network recovery:** If retry succeeds after initial failure, logs show multiple attempts but final outcome is success

---

## Code Locations

- Lines 29-42 (client.js): Disabled check
- Lines 66-77 (client.js): Retry loop
- Lines 144-147 (client.js): HTTP error handling
- Lines 177-179 (client.js): Timeout detection
- Lines 277-303 (client.js): Error normalization
- Lines 160-176 (workerProcessor.js): Worker error handling
- Lines 274-288 (preHandoff.service.js): Failed outcome classification

