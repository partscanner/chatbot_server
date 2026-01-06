# Data Contracts & Formats — Normalization

---

## Phone Number Normalization

**Goal:** Convert all phone formats to digits-only string

**Transformations:**

| Input | Output | Notes |
|-------|--------|-------|
| `whatsapp:+972557700847` | `972557700847` | Twilio format |
| `+972557700847` | `972557700847` | E.164 format |
| `972557700847` | `972557700847` | Already normalized |

**Code:**
```javascript
phone.replace('whatsapp:', '').replace('+', '').trim()
```

**Locations:**
- `src/providers/TwilioProvider.js` (line 118)
- `src/providers/MetaProvider.js` (no normalization, already digits)
- `src/controllers/studio.controller.js` (line 246)

---

## Timestamp Normalization

**Goal:** Unix timestamp in milliseconds (string)

**Provider formats:**

| Provider | Format | Example | Conversion |
|----------|--------|---------|------------|
| Meta | Unix seconds (string) | `"1609459200"` | Multiply by 1000 |
| Twilio | Not provided | N/A | `Date.now().toString()` |
| Studio | Not provided | N/A | Generated locally |

**Internal format:** Always milliseconds string

**Note:** Twilio and Studio webhooks do not include timestamp, generated locally at time of receipt

---

## Message Type Normalization

**Goal:** Consistent type field across providers

**Types:**

| Type | Meta | Twilio | Studio | Notes |
|------|------|--------|--------|-------|
| `'text'` | ✓ | ✓ | ✓ | Plain text message |
| `'button'` | ✓ | ✗ | ✗ | Interactive button reply |
| `'list'` | ✓ | ✗ | ✗ | Interactive list reply |

**Twilio limitation:** No interactive message support, always `'text'`

**Button/list handling:** `text` field contains button/list title, not original message body

---

## Vehicle Data Normalization

**Goal:** English manufacturer/model names from Hebrew API response

**Function:** `normalizeMakeModel({ tozeret_nm, kinuy_mishari })`

**Process:**
1. Extract manufacturer from combined Hebrew field
2. Transliterate or translate to English
3. Clean model name
4. Return `{ make, model }`

**Year normalization:** `parseInt(shnat_yitzur, 10)` or `null`

**Color:** Stored as-is (Hebrew or English)

**Location:** `src/utils/normalizeMakeModel.js`

---

## Part Description Normalization

**Goal:** Clean English part name for n8n search

**Function:** `translatePart(partDescription)`

**Process:**
1. Normalize spaces: `normalizeSpaces(text)`
2. Dictionary lookup
3. Cache check
4. Translation provider
5. Fallback to original if all fail

**Output:** English part name or original text

**Location:** Report translation pipeline

---

## Vehicle Description for n8n

**Goal:** English vehicle string for n8n search

**Format:** `"{Make} {Model} {Year}"`

**Example:** `"TOYOTA COROLLA 2015"`

**Make normalization:**
1. Check `vehicle.makeEn` field
2. If not available, translate `vehicle.make`
3. If result contains Hebrew, retry with first word only
4. If still Hebrew, strip all non-ASCII
5. Fallback to `'UNKNOWN'`

**Model normalization:**
1. Check `vehicle.modelEn` field
2. If not available, normalize `vehicle.model`
3. If result contains Hebrew, strip all non-ASCII
4. Empty string if nothing left

**Hebrew detection:** `/[\u0590-\u05FF]/`

**Location:** `src/services/preHandoff.service.js` (lines 151-222)

---

## n8n Response Normalization

**Goal:** Unified response format from NEW and LEGACY contracts

**Function:** `normalizeN8nResponse(data)`

**Output:**
```javascript
{
  success: boolean,
  urls: string[],
  count: number,
  results: object[]
}
```

**NEW contract:**
- `urls` is source
- `results` generated

**LEGACY contract:**
- `results` is source
- `urls` extracted

**Location:** `src/integrations/n8n/client.js` (lines 196-266)

---

## Field Casing Normalization

**Goal:** Handle both PascalCase and lowercase

**Studio payload:**
```javascript
{
  from: body.From || body.from,
  body: body.Body || body.body,
  waId: body.WaId || body.wa_id,
  // ...
}
```

**Reason:** Twilio standard is PascalCase, backward compatibility requires lowercase support

**Location:** `src/controllers/studio.controller.js` (lines 166-175)

---

## License Plate Normalization

**Goal:** Digits-only numeric value for government API

**Process:**
1. Convert to string
2. Strip all non-digits: `plate.replace(/\D/g, '')`
3. Convert to number: `Number(sanitizedString)`

**Input:** `"12-345-67"`, `"1234567"`, `"12 345 67"`

**Output:** `1234567` (number)

**Location:** `src/services/vehicle.service.js` (lines 30-32)

---

## Common Normalized Format (Messages)

**All webhook sources normalized to:**

```javascript
{
  messageId: string,    // Provider-specific ID
  from: string,         // Digits only
  timestamp: string,    // Unix milliseconds
  text: string,         // Message content
  type: string          // 'text' | 'button' | 'list'
}
```

**Used by:** Conversation services, message persistence

**Locations:**
- `src/providers/MetaProvider.js` (lines 154-171)
- `src/providers/TwilioProvider.js` (lines 122-128)
- `src/controllers/studio.controller.js` (message handling)

