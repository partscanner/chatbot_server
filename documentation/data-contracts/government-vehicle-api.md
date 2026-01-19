# Data Contracts & Formats — Government Vehicle API

---

## API Details

**Base URL:** `https://data.gov.il/api/3/action/datastore_search`

**Method:** GET

**Authentication:** None

**Timeout:** `GOV_API_TIMEOUT_MS` (default 10,000ms)

**Retries:** `GOV_API_RETRIES` (default 2)

Location: `src/services/vehicle.service.js`

---

## Request Structure

### Query Parameters

| Parameter | Type | Required | Notes |
|-----------|------|----------|-------|
| `resource_id` | string | Yes | Dataset resource ID |
| `filters` | string | Yes | JSON-encoded filter object |
| `limit` | string | Yes | Always `"1"` |

**Example URL:**
```
https://data.gov.il/api/3/action/datastore_search?resource_id=<id>&filters={"mispar_rechev":12345678}&limit=1
```

---

### Filters Object

**Structure:**
```json
{
  "mispar_rechev": 12345678
}
```

**Required:** Plate must be numeric value, not string

**Plate sanitization:**
1. Convert to string
2. Strip non-digits: `plate.replace(/\D/g, '')`
3. Convert to number: `Number(sanitizedString)`

**Field name:** `mispar_rechev` (Hebrew for "vehicle number")

Location: `src/services/vehicle.service.js` (lines 27-48)

---

### Headers

```
Accept: application/json
User-Agent: ChatBot-PartScanner/1.0
```

Location: `src/services/vehicle.service.js` (lines 116-119)

---

## Response Structure

### Success Response

```json
{
  "success": true,
  "result": {
    "records": [{
      "mispar_rechev": 12345678,
      "tozeret_nm": "טויוטה",
      "kinuy_mishari": "קורולה",
      "shnat_yitzur": "2015",
      "tzeva_rechev": "לבן",
      "misgeret": "VIN123456789",
      "degem_manoa": "1.6L"
    }]
  }
}
```

### No Results Response

```json
{
  "success": false
}
```

or

```json
{
  "success": true,
  "result": {
    "records": []
  }
}
```

---

## Response Fields

### Fields Extracted

| Field | Type | Required | Mapped To | Notes |
|-------|------|----------|-----------|-------|
| `mispar_rechev` | number | Yes | `licenseNumber` | License plate |
| `tozeret_nm` | string | No | `make` | Manufacturer (Hebrew) |
| `shem_tozeret` | string | No | `make` | Alt manufacturer field |
| `kinuy_mishari` | string | No | `model` | Model name (Hebrew) |
| `shnat_yitzur` | string | No | `year` | Year (converted to int) |
| `tzeva_rechev` | string | No | `color` | Color (Hebrew/English) |
| `misgeret` | string | No | `vin` | VIN |
| `degem_manoa` | string | No | `engine` | Engine model |

**Manufacturer priority:** `tozeret_nm` used if present, else `shem_tozeret`

---

### Fields Ignored

All other fields in response ignored. API returns many additional fields not used by backend.

---

## Normalized DTO

**Structure:**
```javascript
{
  licenseNumber: string,  // From record or requested plate
  make: string | null,    // Normalized manufacturer
  model: string | null,   // Normalized model
  year: number | null,    // Parsed integer
  color: string | null,   // As-is from API
  vin: string | null,     // VIN
  engine: string | null   // Engine model
}
```

**Normalization:** Uses `normalizeMakeModel()` utility to extract English/transliterated names from Hebrew fields

**Year conversion:** `parseInt(shnat_yitzur, 10)` or `null`

**Empty record:** Returns DTO with all fields `null` except `licenseNumber`

Location: `src/services/vehicle.service.js` (lines 58-91)

---

## Retry Logic

**Retryable errors:**
- Timeout (AbortError)
- Network error (ECONNREFUSED, DNS)

**Non-retryable:**
- HTTP 4xx/5xx
- JSON parse errors

**Backoff:** Exponential `baseDelay * (2 ^ attempt)`
- Attempt 0: No delay
- Attempt 1: 1000ms
- Attempt 2: 2000ms

**Max attempts:** `config.govApi.retries + 1` (default 3 total)

Location: `src/services/vehicle.service.js` (lines 101-176)

---

## Search Strategy

**Two datasets:**
1. Active vehicles (`GOV_RESOURCE_ID`)
2. Inactive vehicles (`GOV_RESOURCE_ID_INACTIVE_WITH_DATA`)

**Process:**
1. Try active dataset
2. If not found and inactive dataset configured, try inactive
3. Return first match with source indicator

**Source field:** `'active'` or `'inactive'`

Location: `src/services/vehicle.service.js` (lines 187-268)

---

## Public Interface

**Function:** `fetchVehicleByPlate(plate)`

**Return format:**
```javascript
{
  found: boolean,
  source: 'active' | 'inactive' | null,
  normalizedPlate: string,
  data: VehicleDTO,
  error?: string
}
```

**Error handling:** Catches all errors, logs, returns `found: false` with error message

Location: `src/services/vehicle.service.js` (lines 187-268)

---

## Data Persistence

**Stored in:**
- `User.vehicles[]` array (permanent)
- `Session` fields (temporary, 30-min TTL)

**User vehicle object:**
```javascript
{
  plate: string,
  make: string,
  model: string,
  year: number,
  color: string,
  isActiveData: boolean
}
```

**Session fields:**
- `session.licensePlate`
- `session.vehicleMake`
- `session.vehicleModel`
- `session.vehicleYear`
- `session.vehicleColor`

Location: Topic 12 (Data Models)

