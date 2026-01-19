# Government Vehicle API — Request and Response

---

## Request Construction

Function `buildApiUrl(resourceId, plate)` (lines 27-48) builds complete URL with query parameters.

Plate sanitization:
1. Convert to string
2. Strip all non-digits: `plate.replace(/\D/g, '')`
3. Convert to number: `Number(sanitizedString)`

Filter object: `{ "mispar_rechev": numberValue }`

Query parameters:
- `resource_id`: Dataset resource ID
- `filters`: JSON-stringified filter object
- `limit`: `'1'` (string)

Example URL:
```
https://data.gov.il/api/3/action/datastore_search?resource_id=<id>&filters={"mispar_rechev":12345678}&limit=1
```

---

## HTTP Request

Uses native `fetch()` with AbortController for timeout (lines 104-121).

Headers:
- `Accept: application/json`
- `User-Agent: ChatBot-PartScanner/1.0`

Timeout: Configured via `config.govApi.timeoutMs`. AbortController signal aborts request after timeout.

Method: GET

---

## Response Handling

**Success case** (lines 128-149):
- Check `response.ok` (status 2xx)
- Parse JSON body
- Check `data.success === false` (API-level failure, not HTTP error)
- Extract `data.result.records` array
- Return `{ success: true, records }`

**HTTP error** (lines 128-131):
- Log status code and status text
- Throw error with message `HTTP {status}: {statusText}`

**JSON parse error:**
- Log parse error and first 500 chars of body
- Throw error with message `Invalid JSON response`

**API-level failure** (lines 140-143):
- API returns `success: false` (valid request, no data found)
- Return `{ success: false, records: [] }` (not thrown as error)

---

## Retry Logic

Function `callGovernmentApiWithRetry(resourceId, plate, attempt = 0)` (lines 101-176).

Retry conditions:
- Timeout (AbortError)
- Network error (fetch error, ECONNREFUSED)

Max attempts: `config.govApi.retries` + 1 initial attempt (default: 3 total)

Backoff: Exponential `baseDelay * (2 ^ attempt)`
- Attempt 0: No delay (initial try)
- Attempt 1: 1000ms
- Attempt 2: 2000ms

Example: With 2 retries, total attempts = 3, delays = [0ms, 1000ms, 2000ms]

Non-retryable errors: HTTP 4xx/5xx, JSON parse errors, non-network errors

---

## Response Normalization

Function `mapToVehicleDTO(record, requestedPlate)` (lines 58-91) maps API response to internal format.

Uses `normalizeMakeModel()` utility to extract manufacturer/model from Hebrew fields:
- Input: `{ tozeret_nm, kinuy_mishari }`
- Output: `{ make, model }` (normalized)

Year conversion: `parseInt(shnat_yitzur, 10)` or `null`

DTO fields:
- `licenseNumber` — Plate number (from record or requested plate)
- `make` — Manufacturer (normalized)
- `model` — Model (normalized)
- `year` — Year (number or null)
- `color` — Color string or null
- `vin` — VIN or null
- `engine` — Engine model or null

Empty record handling: Returns DTO with all fields null except `licenseNumber`.

---

## Public Interface

Function `fetchVehicleByPlate(plate)` (lines 187-268) is main entry point.

Return format:
```
{
  found: boolean,
  source: 'active' | 'inactive' | null,
  normalizedPlate: string,
  data: VehicleDTO,
  error?: string
}
```

Steps:
1. Normalize plate (strip non-digits)
2. Try active dataset
3. If not found and inactive dataset configured, try inactive dataset
4. Map first record to DTO
5. Return result with source indicator

Error handling: Catches all errors, logs, returns `found: false` with error message.

---

## Logging

Comprehensive logging at each step:
- `[GovApi]` prefix for API calls
- Logs attempt number, resource ID (first 8 chars), URL
- Response status, body (truncated to 1000 chars)
- Record count
- Retry warnings with delay
- Timeout and network errors
- `[VehicleService]` prefix for service-level logs (dataset switching)

---

## Code Locations

- Lines 27-48: URL construction
- Lines 58-91: DTO mapping
- Lines 101-176: Retry logic
- Lines 187-268: Main fetch function
- Lines 105-142: HTTP request and response handling
- Lines 151-176: Error handling and retry decision

