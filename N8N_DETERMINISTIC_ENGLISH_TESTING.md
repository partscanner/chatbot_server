# n8n Deterministic English + NO_RESULTS UX - How to Test

**Date:** December 22, 2025  
**Branch:** dev  
**Goal:** Clean English payloads + deterministic NO_RESULTS handling

---

## Changes Summary

### ✅ A) Clean English Payload (Report Pipeline)

**What changed:**
- **Removed:** Basic Hebrew transliteration map
- **Added:** Integration with existing Report translation pipeline (`translateMake`, `translatePart`, `normalizeModel`)
- **Result:** `searchline` and `car_type` are now clean English, matching Report quality

**Files:**
- `src/services/preHandoff.service.js` - Uses Report pipeline functions

**Example transformation:**
```
Input (Hebrew):
  part: "בלמים אחוריים"
  make: "טויוטה"
  model: "Highlander"
  year: 2021

Report Pipeline Output:
  searchline: "rear brakes"
  car_type: "Toyota Highlander 2021"

n8n Payload:
  { "searchline": "rear brakes", "car_type": "Toyota Highlander 2021" }
```

---

### ✅ B) NO_RESULTS Handling

**What changed:**
- **Detect NO_RESULTS:** When `resultsCount === 0` OR `urlsCount === 0` OR failed/timeout
- **Customer message:** Specific Spanish text sent automatically
- **Agent flags:** Enhanced `preHandoff.n8n` data persisted to conversation
- **Socket payload:** Includes all badge data for agent UI

**Spanish message (exact):**
```
"No hemos encontrado el articulo deseado para tu auto pero un agente humano lo buscara a mano para ti. Aguarda unos minutos por favor."
```

**Files:**
- `src/services/preHandoff.service.js` - Classifies NO_RESULTS
- `src/services/studio.conversation.service.js` - Sends Spanish message
- `src/services/socket.service.js` - Emits enhanced payload

---

### ✅ C) Force NO_RESULTS (DEV Testing)

**What changed:**
- **Env var:** `N8N_FORCE_NO_RESULTS_DEV=true`
- **Behavior:** Skips n8n call, simulates NO_RESULTS end-to-end
- **Scope:** DEV only (does nothing in production)

**Files:**
- `src/services/preHandoff.service.js` - Checks env var at start of `executePreHandoff()`

---

## How to Test

### Prerequisites

1. **Render DEV environment deployed** with latest `dev` branch code
2. **n8n webhook active:** `https://partscanneril.app.n8n.cloud/webhook/parts-search-dev`
3. **Env vars set in Render:**
   - `N8N_ENABLED_DEV=true`
   - `N8N_WEBHOOK_URL_DEV=https://partscanneril.app.n8n.cloud/webhook/parts-search-dev`
   - `N8N_AUTH_TOKEN_DEV=<your-token>` (if needed)

---

### Test 1: Clean English Payload (Normal Flow)

**Goal:** Verify `searchline` and `car_type` are clean English.

**Steps:**
1. Send WhatsApp message to bot
2. Complete flow to "awaiting_part_for_saved_car" state
3. Send Hebrew part description: **"בלמים אחוריים"** (rear brakes)
4. Check Render logs

**Expected logs:**
```
[PreHandoff][rid:xxxxxxxx] 📝 Normalized payload (Report pipeline):
[PreHandoff][rid:xxxxxxxx]    searchline: "rear brakes"
[PreHandoff][rid:xxxxxxxx]    car_type: "Toyota Highlander 2021"

[PreHandoff][rid:xxxxxxxx] 🚀 Calling n8n webhook:
[PreHandoff][rid:xxxxxxxx]    URL: https://partscanneril.app.n8n.cloud/webhook/parts-search-dev
[PreHandoff][rid:xxxxxxxx]    Payload: {"searchline":"rear brakes","car_type":"Toyota Highlander 2021"}
```

**Verify in n8n:**
1. Go to n8n cloud → Executions
2. Find latest execution
3. Check Webhook node received:
   ```json
   {
     "searchline": "rear brakes",
     "car_type": "Toyota Highlander 2021"
   }
   ```
4. Verify Amazon/eBay search node has non-empty `q` parameter
5. No "Missing query `k`" error

**✅ Pass Criteria:**
- Render logs show English `searchline` and `car_type`
- n8n execution shows same English payload
- SerpApi search succeeds

---

### Test 2: Force NO_RESULTS Scenario

**Goal:** Test NO_RESULTS flow end-to-end without calling n8n.

**Steps:**
1. In Render DEV environment, add env var:
   ```
   N8N_FORCE_NO_RESULTS_DEV=true
   ```
2. Redeploy or restart the service
3. Check startup logs for:
   ```
   [N8N] ✅ n8n integration ENABLED for development
   ```
4. Send WhatsApp message to bot
5. Complete flow to "awaiting_part_for_saved_car" state
6. Send any part description (e.g., "brake pads")

**Expected logs:**
```
[PreHandoff][rid:xxxxxxxx] ⚠️  N8N_FORCE_NO_RESULTS_DEV=true - simulating NO_RESULTS
[StudioConvo][rid:xxxxxxxx] 🔄 Pre-handoff result: no_results
[StudioConvo][rid:xxxxxxxx] ⚠️  NO_RESULTS - sending fallback message (NO_RESULTS_HUMAN_FOLLOWUP)
[StudioConvo][rid:xxxxxxxx] 📱 Customer reply (sent to WhatsApp): "No hemos encontrado el articulo deseado..."
```

**Expected customer message (WhatsApp):**
```
No hemos encontrado el articulo deseado para tu auto pero un agente humano lo buscara a mano para ti. Aguarda unos minutos por favor.
```

**Verify in MongoDB:**
```javascript
db.conversations.findOne({}, { preHandoff: 1, automation: 1 }).pretty()
```

**Expected:**
```json
{
  "preHandoff": {
    "n8n": {
      "status": "no_results",
      "resultsCount": 0,
      "urls": [],
      "customerNotified": true,
      "customerMessageKey": "NO_RESULTS_HUMAN_FOLLOWUP",
      "customerMessageText": "No hemos encontrado el articulo deseado...",
      "normalized": {
        "searchline": "<en part>",
        "car_type": "<en make model year>"
      },
      "meta": {
        "durationMs": 0,
        "forced": true
      }
    }
  },
  "automation": {
    "n8nStatus": "no_results",
    "autoResultsSent": false,
    "failure": false
  }
}
```

**Verify socket event:**
Check agent dashboard (or socket listener) received:
```json
{
  "conversationId": "...",
  "status": "no_results",
  "resultsCount": 0,
  "urlsCount": 0,
  "urls": [],
  "customerNotified": true,
  "customerMessageKey": "NO_RESULTS_HUMAN_FOLLOWUP",
  "normalized": {
    "searchline": "...",
    "car_type": "..."
  },
  "meta": {
    "requestId": "..."
  }
}
```

**✅ Pass Criteria:**
- Customer receives exact Spanish message
- n8n is NOT called (check n8n executions - no new entry)
- Conversation persists: `status: "no_results"`, `customerNotified: true`
- Socket event includes all badge data
- Handoff always created

---

### Test 3: Real NO_RESULTS (n8n Returns Empty)

**Goal:** Test NO_RESULTS when n8n actually returns 0 results.

**Steps:**
1. Remove or set `N8N_FORCE_NO_RESULTS_DEV=false`
2. Send part description that won't match anything (e.g., "xyzabc123 nonexistent part")
3. Check behavior

**Expected:**
- n8n is called with payload
- n8n returns `results: []` or no URLs
- Customer receives Spanish message
- Conversation stores `status: "no_results"`

**OR** (if your n8n always returns something):
- Temporarily modify n8n workflow to return empty results
- Or wait for a real case where Amazon/eBay have no matches

**✅ Pass Criteria:**
- Same as Test 2, but n8n execution exists with empty results

---

### Test 4: Success with Results

**Goal:** Verify normal flow still works.

**Steps:**
1. Ensure `N8N_FORCE_NO_RESULTS_DEV` is NOT set
2. Send common part description (e.g., "brake pads")
3. Check logs and customer message

**Expected logs:**
```
[PreHandoff][rid:xxxxxxxx] ✅ n8n response received:
[PreHandoff][rid:xxxxxxxx]    Success: true
[PreHandoff][rid:xxxxxxxx]    Results count: 3
[PreHandoff][rid:xxxxxxxx]    URLs count: 3
[StudioConvo][rid:xxxxxxxx] 🎉 n8n returned 3 results with URLs
```

**Expected customer message:**
```
מצאתי כמה אפשרויות עבורך:

🔹 Product 1 - $45
https://amazon.com/dp/B08ABC1234

🔹 Product 2 - $38
https://ebay.com/itm/123456789

🔹 Product 3 - $50
https://amazon.de/dp/B09XYZ5678

קיבלתי את הפרטים! ...
```

**Verify in MongoDB:**
```json
{
  "preHandoff": {
    "n8n": {
      "status": "success_with_results",
      "resultsCount": 3,
      "urls": ["...", "...", "..."],
      "customerNotified": false,
      "normalized": { ... }
    }
  },
  "automation": {
    "n8nStatus": "success_with_results",
    "autoResultsSent": true
  }
}
```

**✅ Pass Criteria:**
- Customer receives 3 formatted results + neutral ack
- Conversation stores `status: "success_with_results"`
- Socket event shows `customerNotified: false`

---

### Test 5: Timeout/Network Failure

**Goal:** Verify NO_RESULTS message on n8n failure.

**Steps:**
1. Temporarily set very low timeout: `N8N_TIMEOUT_MS=100`
2. Trigger handoff
3. Check behavior

**Expected:**
- n8n call times out
- Customer receives Spanish NO_RESULTS message
- Conversation stores `status: "failed"`, `errorCode: "TIMEOUT"`

**✅ Pass Criteria:**
- Customer receives Spanish message (not generic error)
- Conversation shows `status: "failed"`
- Socket event shows `customerNotified: true`

---

## Agent Dashboard Badge Logic

**Frontend should display:**

### Badge: "No URLs sent to customer"
```javascript
if (conversation.automation?.autoResultsSent === false &&
    conversation.preHandoff?.n8n?.customerNotified === true) {
  return { 
    text: 'No URLs sent to customer',
    color: 'orange',
    icon: '⚠️'
  };
}
```

### Badge: "Manual search needed"
```javascript
if (conversation.preHandoff?.n8n?.status === 'no_results') {
  return {
    text: 'Manual search needed',
    color: 'red',
    icon: '🔍'
  };
}
```

### Badge: "Auto results sent" (success)
```javascript
if (conversation.automation?.autoResultsSent === true) {
  return {
    text: `Auto results sent (${conversation.preHandoff?.n8n?.resultsCount || 0})`,
    color: 'green',
    icon: '✅'
  };
}
```

---

## Rollback Plan

If issues arise:

```bash
# Revert to previous commit
git reset --hard be8a9bd
git push --force origin dev
```

Or in Render:
1. Go to Render dashboard
2. Deploy → Manual Deploy
3. Select commit `be8a9bd`

---

## Summary

| Test | Goal | Pass Criteria |
|------|------|---------------|
| Test 1 | Clean English | Logs show English `searchline` + `car_type` |
| Test 2 | Force NO_RESULTS | Spanish message, no n8n call, DB flags set |
| Test 3 | Real NO_RESULTS | Spanish message when n8n returns empty |
| Test 4 | Success with results | Customer gets formatted URLs |
| Test 5 | Timeout/failure | Spanish message on n8n failure |

All tests should show:
- ✅ Handoff ALWAYS created
- ✅ Clean English in n8n payload
- ✅ Spanish message for NO_RESULTS
- ✅ Agent receives badge data in socket event

---

## Troubleshooting

### Issue: Still seeing Hebrew in n8n payload

**Cause:** Report translation functions not working (dict/cache/provider disabled)

**Fix:**
1. Check if Google Translate API is configured: `GOOGLE_API_KEY_DEV`
2. Or check dictionary files exist: `src/reports/i18n/dict-*.json`
3. Hebrew will pass through if translation fails (fallback behavior)

### Issue: NO_RESULTS message not showing

**Cause:** `customerNotified` flag not being checked

**Fix:**
1. Verify `preHandoffResult.customerNotified` is true in logs
2. Check `studio.conversation.service.js` has updated logic
3. Verify Spanish message text is exact (no typos)

### Issue: n8n executed twice

**Cause:** Retry logic with high attempts

**Fix:**
1. Set `N8N_RETRY_COUNT=1` (default)
2. Or set `N8N_RETRY_COUNT=0` to disable retries
3. With 60s timeout, retries should be minimal

---

**Status:** Ready for DEV testing with clean English and deterministic NO_RESULTS handling!

