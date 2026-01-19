# n8n Integration — Request Payload

---

## Payload Structure

n8n webhook expects JSON payload with two fields:

```
{
  searchline: string,  // Part description in English
  car_type: string     // Vehicle description in English
}
```

Both fields must be clean English text (no Hebrew characters). If translation fails, uses fallback logic.

---

## Field Normalization

**`searchline`** — Part description translated to English:
- Uses Report translation pipeline (`translatePart()` function)
- Input: User's part description (Hebrew or mixed)
- Process: Dictionary lookup → cache → provider → fallback
- Output: English part name (e.g., "brake pads", "front bumper")

**`car_type`** — Vehicle description in English:
- Format: `"{Make} {Model} {Year}"`
- Example: `"TOYOTA COROLLA 2015"`
- Components:
  - Make: `vehicle.makeEn` (if available) or `translateMake(vehicle.make)`
  - Model: `vehicle.modelEn` (if available) or `normalizeModel(vehicle.model)`
  - Year: `vehicle.year` (numeric)

---

## Translation Pipeline

Function `buildNormalizedPayload(user, partDescription)` (lines 151-222 in preHandoff.service.js).

**Part translation:**
1. Normalize spaces: `normalizeSpaces(partDescription)`
2. Translate: `translatePart(normalizedText)`
3. Returns English part name or original text if translation fails

**Make translation with aggressive fallback:**
1. Check for English field: `vehicle.makeEn`
2. If not available, translate: `translateMake(vehicle.make)`
3. If result contains Hebrew, retry with first word only (removes location suffixes like "סלובקיה")
4. If still Hebrew, strip all non-ASCII characters
5. Fallback to `'UNKNOWN'` if empty after stripping

**Model translation:**
1. Check for English field: `vehicle.modelEn`
2. If not available, normalize: `normalizeModel(vehicle.model)`
3. If result contains Hebrew, strip all non-ASCII characters
4. Empty string if nothing left after stripping

Hebrew detection: Regex `/[\u0590-\u05FF]/` (Hebrew Unicode range)

---

## Safety Validation

Code comment (line 140): "CRITICAL: car_type MUST NOT contain Hebrew characters"

Final safety check before return (lines 208-216):
- If `car_type` still contains Hebrew, strip all non-ASCII
- Use `'UNKNOWN'` fallback if empty after stripping
- Logs critical error if this happens

Rationale: n8n SerpAPI searches fail with Hebrew text.

---

## Example Payloads

**Successful translation:**
```
{
  searchline: "brake pads",
  car_type: "TOYOTA COROLLA 2015"
}
```

**Partial translation (model failed):**
```
{
  searchline: "front bumper",
  car_type: "HYUNDAI 2018"
}
```

**Fallback scenario:**
```
{
  searchline: "מנוע",  // If translation completely fails
  car_type: "UNKNOWN"
}
```

---

## HTTP Request Details

Method: POST

URL: From `config.n8n.webhookUrl`

Headers:
- `Content-Type: application/json`
- `X-Request-ID: {requestId}` (if provided)
- `Authorization: Bearer {authToken}` (if configured)

Body: JSON-stringified payload

Timeout: Configured via `config.n8n.timeoutMs`, enforced with AbortController

---

## Request Correlation

Optional `requestId` parameter passed through entire flow:
- Worker job ID or webhook request ID
- Included in `X-Request-ID` header
- Logged at every step for tracing
- Returned in response meta object

---

## Logging

PreHandoff service logs (lines 74-110):
- `[PreHandoff][rid:{requestId}]` prefix
- Normalized payload fields
- n8n webhook URL (without auth token)
- Timeout and auth status
- Translation failures and retries
- Hebrew detection warnings

n8n client logs (line 141):
- `[N8N]` prefix
- Response metadata (status, content-type, body prefix)
- Parse errors with raw text sample
- Retry attempts with delay

---

## Code Locations

- Lines 100-104 (preHandoff.service.js): Payload construction
- Lines 151-222 (preHandoff.service.js): Normalization pipeline
- Lines 104-183 (client.js): HTTP request execution
- Lines 166-183 (preHandoff.service.js): Make translation with fallbacks
- Lines 185-196 (preHandoff.service.js): Model translation

