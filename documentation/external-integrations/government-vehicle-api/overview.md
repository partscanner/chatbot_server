# Government Vehicle API — Overview

---

## Purpose

Israeli Government API (data.gov.il) integration for license plate lookups. Retrieves vehicle information (manufacturer, model, year, color) from official vehicle registry datasets.

Used during bot conversation flow to validate license plates and confirm vehicle details with customers.

---

## API Details

Base URL: `https://data.gov.il/api/3/action/datastore_search`

Method: GET with query parameters

Datasets: Two resource IDs configured via environment variables:
- `GOV_RESOURCE_ID` — Active vehicles dataset
- `GOV_RESOURCE_ID_INACTIVE_WITH_DATA` — Inactive vehicles with historical data (optional)

---

## Search Strategy

Tries active dataset first via `GOV_RESOURCE_ID`. If not found and `GOV_RESOURCE_ID_INACTIVE_WITH_DATA` configured, tries inactive dataset.

Returns first match from either dataset or `found: false` if no matches.

Source field indicates which dataset returned data: `'active'` or `'inactive'`.

---

## Query Parameters

Uses `filters` parameter (not `q`) with JSON-encoded filter object. Plate number must be numeric value, not string.

Format: `resource_id={resourceId}&filters={"mispar_rechev":12345678}&limit=1`

Field name: `mispar_rechev` (Hebrew for "vehicle number"). Plate sanitized to digits only, converted to number.

Limit: 1 (only first match needed).

---

## Response Structure

Success: `{ success: true, result: { records: [{...}] } }`

Fields read from records:
- `mispar_rechev` — License plate number
- `tozeret_nm` or `shem_tozeret` — Manufacturer name
- `kinuy_mishari` — Model name
- `shnat_yitzur` — Year of manufacture
- `tzeva_rechev` — Vehicle color
- `misgeret` — VIN
- `degem_manoa` — Engine model

Not found: `success: false` or `records: []`

---

## Configuration

Timeout: `GOV_API_TIMEOUT_MS` (default 10,000ms)

Retries: `GOV_API_RETRIES` (default 2)

Delay: `GOV_API_BASE_DELAY_MS` (default 1,000ms, exponential backoff)

See Topic 4 for environment variables.

---

## Integration Points

Called from:
- `conversation.service.js` — Standard webhook flow during `AWAITING_PLATE` state
- `studio.conversation.service.js` — Twilio Studio flow during plate input

Both flows validate plate format first (7-8 digits), then call `fetchVehicleByPlate()`.

---

## Code Locations

- `src/services/vehicle.service.js` — Main service (273 lines)
- Lines 27-48: URL building (`buildApiUrl`)
- Lines 58-91: DTO mapping (`mapToVehicleDTO`)
- Lines 101-176: API call with retry (`callGovernmentApiWithRetry`)
- Lines 187-268: Public interface (`fetchVehicleByPlate`)
- `src/utils/normalizeMakeModel.js` — Manufacturer/model normalization

