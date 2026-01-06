# Data Contracts & Formats — n8n Integration

---

## Request Payload

**Endpoint:** Configured via `N8N_WEBHOOK_URL` environment variable

**Method:** POST

**Content-Type:** `application/json`

**Timeout:** `N8N_TIMEOUT_MS` (default 30,000ms)

**Retries:** `N8N_RETRIES` (default 2)

Location: `src/integrations/n8n/client.js`

---

## Request Structure

**Current implementation (simplified):**
```json
{
  "searchline": "brake pads",
  "car_type": "TOYOTA COROLLA 2015"
}
```

**Fields:**

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `searchline` | string | Yes | Part description (English) |
| `car_type` | string | Yes | Vehicle description (English) |

**Both fields must be clean English** (no Hebrew characters)

Location: `src/integrations/n8n/client.js` (lines 25-86)

---

## Field Normalization

**`searchline`** — Part description:
- Translated from Hebrew/mixed to English
- Uses Report translation pipeline
- Fallback to original text if translation fails

**`car_type`** — Vehicle description:
- Format: `"{Make} {Model} {Year}"`
- Example: `"TOYOTA COROLLA 2015"`
- Components normalized/translated to English
- Aggressive fallback if Hebrew detected

**Hebrew detection:** Regex `/[\u0590-\u05FF]/`

Location: `src/services/preHandoff.service.js` (lines 151-222)

---

## Request Headers

```
Content-Type: application/json
X-Request-ID: <uuid>
Authorization: Bearer <token>  // Optional
```

**`X-Request-ID`:** UUID v4 for correlation

**`Authorization`:** Only if `N8N_AUTH_TOKEN` configured

Location: `src/integrations/n8n/client.js` (lines 111-121)

---

## Response Contracts

### NEW Contract (Preferred)

```json
{
  "success": true,
  "urls": [
    "https://amazon.com/...",
    "https://ebay.com/...",
    "https://amazon.com/..."
  ],
  "count": 3
}
```

**Fields:**

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `success` | boolean | Yes | Operation status |
| `urls` | string[] | If success | Array of product URLs |
| `count` | number | No | Defaults to `urls.length` |

---

### LEGACY Contract (Backward Compatibility)

```json
{
  "success": true,
  "results": [
    {
      "title": "Brake Pads Front Toyota Corolla 2015",
      "url": "https://amazon.com/...",
      "price": "$45.99",
      "source": "amazon",
      "rank": 1
    }
  ]
}
```

**Fields:**

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `success` | boolean | Yes | Operation status |
| `results` | object[] | If success | Array of result objects |
| `results[].url` | string | Yes | Product URL |
| `results[].title` | string | No | Product title |
| `results[].price` | string | No | Product price |
| `results[].source` | string | No | Source platform |
| `results[].rank` | number | No | Result ranking |

---

### Error Response

```json
{
  "success": false,
  "error": {
    "code": "SEARCH_FAILED",
    "message": "SerpAPI timeout"
  }
}
```

or

```json
{
  "success": false,
  "errorMessage": "Search failed"
}
```

**Error fields:** `error.message`, `errorMessage`, or default

---

## Response Normalization

**Function:** `normalizeN8nResponse(data)`

**Normalized structure:**
```javascript
{
  success: boolean,
  urls: string[],
  count: number,
  results: object[]
}
```

**NEW contract handling:**
- `urls` is source of truth
- `count` defaults to `urls.length`
- `results` generated from URLs

**LEGACY contract handling:**
- `results` is source of truth
- `urls` extracted from `results[].url`
- `count` set to `urls.length`

**Invalid response:** Throws error "Response missing required fields"

Location: `src/integrations/n8n/client.js` (lines 196-266)

---

## Outcome Classification

**Function:** `classifyOutcome(n8nResponse)`

**Outcomes:**

| Condition | Status | Customer Notification |
|-----------|--------|----------------------|
| `success && hasResults` | `'success_with_results'` | No (results sent) |
| `success && !hasResults` | `'no_results'` | Yes (no results message) |
| `!success` | `'failed'` | Yes (error message) |
| n8n disabled | `'disabled'` | Yes (disabled message) |

**`hasResults`:** `urls.length > 0 || count > 0`

**Max results:** 3 items from `results` array, 3 URLs from `urls` array

Location: `src/services/preHandoff.service.js` (lines 251-324)

---

## Error Codes

**Client error codes:**

| Code | Meaning | Retryable |
|------|---------|-----------|
| `DISABLED` | n8n disabled in config | No |
| `TIMEOUT` | Request timed out | Yes |
| `NETWORK` | Network error | Yes |
| `INVALID_RESPONSE` | Invalid JSON or schema | No |
| `N8N_ERROR` | n8n returned error | No |

Location: `src/integrations/n8n/types.js` (lines 44-52)

---

## Retry Logic

**Retryable errors:**
- Timeout (AbortError)
- Network error (fetch failure)

**Non-retryable:**
- HTTP 4xx/5xx
- Invalid JSON
- n8n error response (`success: false`)

**Backoff:** Exponential `baseDelay * (2 ^ attempt)`

**Max attempts:** `config.n8n.retries + 1` (default 3 total)

Location: `src/integrations/n8n/client.js` (lines 25-86)

---

## Response Sanitization

**Leading `=` stripped:** n8n workflow misconfiguration sometimes adds `=` prefix

**Code:**
```javascript
let sanitizedText = rawText;
if (sanitizedText.startsWith('=')) {
  sanitizedText = sanitizedText.substring(1);
}
```

Location: `src/integrations/n8n/client.js` (lines 152-156)

---

## Data Persistence

**Stored in:**
- `AutoLinksRequest` model (job metadata)
- `ConversationMessage` model (results as message)

**AutoLinksRequest fields:**
- `n8nResponse` — Full normalized response
- `outcome` — Classification status
- `urls` — Array of URLs (max 3)

**Not persisted:** Individual result objects (title, price, source, rank)

Location: Topic 12 (Data Models - AutoLinksRequest)

---

## Worker Integration

**Flow:**
1. Worker dequeues job
2. Worker calls `searchParts(payload, requestId)`
3. Client normalizes response
4. Worker classifies outcome
5. Worker sends results to customer via Twilio API
6. Worker creates handoff conversation
7. Worker persists `AutoLinksRequest` record

Location: Topic 10 (Async Jobs & Auto-links)

