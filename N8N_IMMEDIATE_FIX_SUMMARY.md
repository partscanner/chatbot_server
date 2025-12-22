# n8n Immediate Fix - Deployed to DEV

**Date:** December 22, 2025  
**Commit:** `be8a9bd`  
**Status:** ✅ Pushed to `origin/dev`

---

## Issues Fixed

### ✅ Issue 1: n8n Payload Contract Mismatch

**Problem:**
- Backend was sending: `{ vehicle: {make/model/year}, part, language, metadata }`
- n8n workflow expected: `{ searchline, car_type }`
- Result: SerpApi node failed with "Missing query `k` or `node` parameter" (empty searchline → empty `k`)

**Fix:**
- **File:** `src/services/preHandoff.service.js`
- Restored legacy payload format:
  ```json
  {
    "searchline": "<EN normalized part query>",
    "car_type": "<EN normalized Make Model Year>"
  }
  ```
- Added `normalizeToEnglish()` function with basic Hebrew-to-English transliteration for common auto parts terms:
  - בלם → brake
  - רפידות → pads
  - מנוע → engine
  - דיסק → disc
  - And 15+ more terms
- If text is already English/Latin, it passes through unchanged

**Example Transformation:**
```javascript
// Input
user.lastVehicle = { make: 'Toyota', model: 'Highlander', year: 2021 }
partDescription = 'בלמים אחוריים'

// Output payload
{
  searchline: 'brakes אחוריים',  // Partial transliteration
  car_type: 'Toyota Highlander 2021'
}
```

---

### ✅ Issue 2: Runtime TypeError Crash

**Problem:**
- Render logs showed: `TypeError: Cannot read properties of undefined (reading 'toString')`
- Location: `studio.conversation.service.js:421`
- Root cause: `createHandoffConversation()` returns `{ conversation, message }` but code expected just `conversation`

**Fix:**
- **File:** `src/services/studio.conversation.service.js`
- Changed from:
  ```javascript
  const conversation = await createHandoffConversation(user, partDescription, agentSummary, requestId);
  conversationId = conversation._id.toString(); // CRASH: conversation is undefined
  ```
- To:
  ```javascript
  const handoffResult = await createHandoffConversation(user, partDescription, agentSummary, requestId);
  
  if (!handoffResult || !handoffResult.conversation) {
    throw new Error('createHandoffConversation returned invalid result');
  }
  
  const conversation = handoffResult.conversation;
  conversationId = conversation._id.toString(); // ✅ Safe
  ```

---

### ✅ Issue 3: Insufficient Logging

**Problem:**
- Couldn't verify which n8n webhook URL was being used
- Couldn't see outgoing n8n payload in Render logs
- Hard to debug 404 errors (test vs production webhook)

**Fix:**

**A) Startup Logging** (`src/config/runtimeEnv.js`)
```
[N8N] ✅ n8n integration ENABLED for development
[N8N]    Webhook URL: https://partscanneril.app.n8n.cloud/webhook/parts-search-dev
[N8N]    URL Type: ✅ PRODUCTION /webhook/
[N8N]    Auth: ***configured***
[N8N]    Timeout: 15000ms
[N8N]    Retries: 1
```

Or if test URL:
```
[N8N]    URL Type: ⚠️  TEST (Listen for test event required!)
```

Or if disabled:
```
[N8N] ⚠️  n8n integration DISABLED for development
[N8N]    To enable, set N8N_ENABLED_DEV=true
```

**B) Runtime Logging** (`src/services/preHandoff.service.js`)
```
[PreHandoff][rid:a1b2c3d4] 🚀 Calling n8n webhook:
[PreHandoff][rid:a1b2c3d4]    URL: https://partscanneril.app.n8n.cloud/webhook/parts-search-dev
[PreHandoff][rid:a1b2c3d4]    Payload: {"searchline":"brake pads","car_type":"Toyota Highlander 2021","language":"he"}
[PreHandoff][rid:a1b2c3d4]    Auth: ***configured***
```

---

## Files Changed

| File | Changes | Lines |
|------|---------|-------|
| `src/services/preHandoff.service.js` | Payload format + transliteration + logging | +74, -25 |
| `src/services/studio.conversation.service.js` | Fix handoffResult destructuring | +12, -8 |
| `src/config/runtimeEnv.js` | Enhanced startup logging | +8, -3 |

**Total:** 3 files, 119 insertions(+), 36 deletions(-)

---

## Commit Information

**SHA:** `be8a9bd`  
**Message:** `fix(n8n): restore legacy payload contract + fix handoff crash + add logging`  
**Pushed to:** `origin/dev` (de97b7a..be8a9bd)

---

## Expected Behavior in Render DEV

### 1. Startup Logs
```
[N8N] ✅ n8n integration ENABLED for development
[N8N]    Webhook URL: https://partscanneril.app.n8n.cloud/webhook/parts-search-dev
[N8N]    URL Type: ✅ PRODUCTION /webhook/
[N8N]    Auth: ***configured***
```

### 2. When User Triggers Handoff
```
[PreHandoff][rid:xxxxxxxx] 🚀 Calling n8n webhook:
[PreHandoff][rid:xxxxxxxx]    URL: https://partscanneril.app.n8n.cloud/webhook/parts-search-dev
[PreHandoff][rid:xxxxxxxx]    Payload: {"searchline":"brake pads","car_type":"Toyota Highlander 2021","language":"he"}
[PreHandoff][rid:xxxxxxxx]    Auth: ***configured***
```

### 3. n8n Workflow Receives
```json
{
  "searchline": "brake pads",
  "car_type": "Toyota Highlander 2021",
  "language": "he"
}
```

### 4. SerpApi Node (in n8n)
- `searchline` → SerpApi `q` parameter: `"brake pads"`
- Additional params from n8n mapping: `"Toyota Highlander 2021"`
- Final search: `"brake pads Toyota Highlander 2021"`
- ✅ No more "Missing query `k`" error

---

## Testing Checklist

### ✅ Prerequisites (Already Done by You)
- n8n workflow is Active
- Production webhook URL set in Render env: `N8N_WEBHOOK_URL_DEV=https://partscanneril.app.n8n.cloud/webhook/parts-search-dev`
- Auth token configured (if required)

### 🔍 Verification Steps

1. **Check Render Deployment**
   - Go to Render dashboard
   - Verify deployment triggered from `be8a9bd` commit
   - Check "Deploy" tab for success

2. **Check Startup Logs**
   - Look for `[N8N] ✅ n8n integration ENABLED`
   - Verify webhook URL shows correct production endpoint
   - Verify `URL Type: ✅ PRODUCTION /webhook/`

3. **Trigger Conversation**
   - Send WhatsApp message to bot
   - Complete flow to "awaiting_part_for_saved_car" state
   - Send part description (e.g., "brake pads")

4. **Check Runtime Logs**
   - Look for `[PreHandoff][rid:xxxxxxxx] 🚀 Calling n8n webhook`
   - Verify payload shows `searchline` and `car_type`
   - Verify URL is production webhook

5. **Check n8n Execution**
   - Go to n8n cloud → Executions tab
   - Verify new execution appeared
   - Check "Webhook" node received `searchline` + `car_type`
   - Check "Amazon search" node has non-empty `q` parameter
   - Verify no "Missing query `k`" error

6. **Check Handoff Created**
   - Verify no TypeError crash in Render logs
   - Check MongoDB for new Conversation document
   - Verify `conversation.preHandoff.n8n` exists
   - Verify `conversation.automation` flags are set

---

## Rollback Plan (If Needed)

```bash
# Revert to previous commit
git reset --hard de97b7a
git push --force origin dev
```

---

## Known Limitations

### Transliteration Coverage
- Basic Hebrew transliteration for ~18 common auto parts terms
- Full translation requires external service (not implemented yet)
- For now, mixed Hebrew/English queries will be sent as-is

**Workaround:** n8n/SerpApi can handle Hebrew queries directly, so this is acceptable for MVP.

### Make/Model Translation
- Vehicle make/model names are passed as-is from MongoDB
- If Hebrew names exist in DB, they'll be sent to n8n
- Most vehicle data is already in English (from license plate API)

**Workaround:** Verify MongoDB vehicle data is in English format.

---

## Next Steps (Future Improvements)

### 1. Full Translation Service
- Integrate Google Translate API
- Translate all Hebrew text to English before sending to n8n
- Cache translations to reduce API calls

### 2. Vehicle Data Normalization
- Ensure license plate API returns English vehicle data
- Add fallback transliteration for Hebrew vehicle names
- Normalize year format (4-digit only)

### 3. Enhanced Error Handling
- Add retry logic for n8n failures
- Implement fallback search strategies
- Add alerting for repeated n8n failures

---

## Status

✅ **DEPLOYED TO DEV**  
✅ **Ready for Testing on Render**

Monitor Render logs and n8n executions to verify the fixes work end-to-end.

