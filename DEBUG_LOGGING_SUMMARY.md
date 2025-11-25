# Debug Logging Implementation Summary

## ✅ Changes Committed and Pushed

**Commit:** `9d3d395`  
**Branch:** `main`  
**Message:** `chore(logging): add detailed plate and gov api debug logs`

## 🎯 Problem Being Investigated

A bug where follow-up messages (like "1234567") are being logged as the previous text ("Alenn"), and the bot incorrectly responds with "invalid plate".

## 🔍 Debug Logging Added

### 1. Studio Controller (`src/controllers/studio.controller.js`)

**Added logging for:**
- **Entire raw request body** from Twilio Studio (stringified JSON, truncated to 2000 chars if needed)
- **Extracted fields** from the normalized payload (From, Body)
- **Message text** that will be passed to the state machine
- **Message length** to verify we're not getting empty or truncated data
- **Explicit confirmation** that we're passing `messageBody` directly from current HTTP request

**Sample output:**
```
[StudioWebhook] 📞 Received request from Twilio Studio
[StudioWebhook] 📨 Raw body: {...entire req.body JSON...}
[StudioWebhook] 📨 Extracted from body - From: "whatsapp:+972557700847", Body: "1234567"
[StudioWebhook] 📨 User: 972557700847
[StudioWebhook] 💬 Message text that will be passed to state machine: "1234567"
[StudioWebhook] 💬 Message length: 7 characters
```

### 2. Plate Extraction Helper (`src/services/studio.conversation.service.js`)

**Function:** `extractPlateFromText(text)`

**Added logging for:**
- Function entry point
- Raw text input (exact string received)
- Text type and length
- Digits-only version (after stripping non-digits)
- Regex match result
- Validation result
- Final return value

**Sample output:**
```
[PlateDebug] 🔍 extractPlateFromText called
[PlateDebug] 📝 Raw text input: "1234567"
[PlateDebug] 📝 Text type: string
[PlateDebug] 📝 Text length: 7
[PlateDebug] 🔢 Digits only: "1234567"
[PlateDebug] 🔢 Digits length: 7
[PlateDebug] 🎯 Regex match result: 1234567
[PlateDebug] 🚗 Extracted plate candidate: "1234567"
[PlateDebug] ✅ Validation result - valid: true, normalized: 1234567
[PlateDebug] 🏁 Final result: 1234567
```

### 3. Awaiting Plate Handler (`src/services/studio.conversation.service.js`)

**Function:** `handleAwaitingPlate(user, messageBody)`

**Added logging for:**
- Handler entry with clear separators
- User phone
- Incoming message text (exact string)
- Message length and type
- Extracted plate result
- Each logical branch:
  - Invalid plate format
  - Plate not found in Gov API
  - Successful vehicle resolution

**Sample output:**
```
[StudioConvo] ========================================
[StudioConvo] handleAwaitingPlate - START
[StudioConvo] handleAwaitingPlate - user: 972557700847
[StudioConvo] handleAwaitingPlate - incoming text: "1234567"
[StudioConvo] handleAwaitingPlate - text length: 7
[StudioConvo] handleAwaitingPlate - text type: string
[StudioConvo] ========================================
[StudioConvo] handleAwaitingPlate - extracted plate result: 1234567
[StudioConvo] handleAwaitingPlate - Valid plate extracted: 1234567, calling gov API...
[StudioConvo] handleAwaitingPlate - Gov API returned - found: true
[StudioConvo] handleAwaitingPlate - BRANCH: vehicle resolved successfully for plate 1234567
```

### 4. Main State Machine Entry (`src/services/studio.conversation.service.js`)

**Function:** `handleStudioMessage(phone, messageBody)`

**Added logging for:**
- Entry point with clear separators
- Message text received
- Message length and type
- User state after loading
- User's lastPlate and lastVehicle (for context)

**Sample output:**
```
[StudioConvo] ============================================================
[StudioConvo] handleStudioMessage - ENTRY POINT
[StudioConvo] Processing message from 972557700847
[StudioConvo] Message text received: "1234567"
[StudioConvo] Message length: 7
[StudioConvo] Message type: string
[StudioConvo] ============================================================
[StudioConvo] User loaded - phone: 972557700847
[StudioConvo] User current state: awaiting_plate
[StudioConvo] User lastPlate: none
[StudioConvo] User lastVehicle: none
```

### 5. Government API Integration (`src/services/vehicle.service.js`)

**Function:** `callGovernmentApiWithRetry(resourceId, plate, attempt)`

**Added logging for:**
- API call initiation
- Full URL being called
- Attempt number
- HTTP response status code
- Response "ok" flag
- Response body (JSON, truncated to 1000 chars if needed)
- Success/failure with record count

**Sample output:**
```
[GovApi] ========================================
[GovApi] Calling Government API for plate: 1234567
[GovApi] Resource ID: 053cea08...
[GovApi] URL: https://data.gov.il/api/3/action/datastore_search?resource_id=...
[GovApi] Attempt: 1
[GovApi] Response status: 200 OK
[GovApi] Response ok: true
[GovApi] Response body: {...JSON response...}
[GovApi] ✅ Found 1 record(s) for plate 1234567
[GovApi] ========================================
```

## 🔧 Key Verification Points

### ✅ Message Text Handling
The controller now explicitly logs:
1. The raw `req.body` from Twilio
2. The extracted message text
3. Confirms it's passing the current request's message to the state machine

**Critical line:**
```javascript
// CRITICAL: We are passing messageBody directly from the current HTTP request
const response = await handleStudioMessage(normalizedPhone, messageBody);
```

### ✅ No Stored Message Reuse
All handlers receive the message text as a parameter directly from the HTTP request. There is no retrieval of "last message" from the database or session.

## 🧪 Testing the Logging

To verify the fix, send a follow-up message and check the logs:

1. **First message:** Send "Alenn" or "Hi"
2. **Second message:** Send "1234567"

**Expected log output for second message:**
```
[StudioWebhook] 📨 Raw body: {...Body: "1234567"...}
[StudioWebhook] 💬 Message text that will be passed to state machine: "1234567"
[StudioConvo] Message text received: "1234567"
[StudioConvo] handleAwaitingPlate - incoming text: "1234567"
[PlateDebug] 📝 Raw text input: "1234567"
[PlateDebug] 🎯 Regex match result: 1234567
[StudioConvo] handleAwaitingPlate - BRANCH: vehicle resolved successfully
```

If the logs show:
- ✅ `Message text received: "1234567"` → Message is being passed correctly
- ❌ `Message text received: "Alenn"` → Message is being reused from somewhere

## 📊 Log Patterns to Look For

### Bug Still Present (Message Reuse):
```
[StudioWebhook] 💬 Message text: "1234567"
[StudioConvo] Message text received: "Alenn"  ← DIFFERENT!
```

### Bug Fixed (Correct Message):
```
[StudioWebhook] 💬 Message text: "1234567"
[StudioConvo] Message text received: "1234567"  ← SAME!
```

## 🔄 No Behavior Changes

- ✅ All business logic unchanged
- ✅ JSON response format unchanged
- ✅ State machine flow unchanged
- ✅ Error handling unchanged
- ✅ Only logging added

## 📝 Files Modified

1. `src/controllers/studio.controller.js` - Added raw body and message logging
2. `src/services/studio.conversation.service.js` - Added plate extraction and state handler logging
3. `src/services/vehicle.service.js` - Added Gov API request/response logging

## 🚀 Next Steps

1. **Deploy** the changes (already pushed to `main`)
2. **Test** with a real Twilio Studio flow
3. **Monitor** the logs for the next "invalid plate" issue
4. **Analyze** the logs to identify where the message text diverges

The comprehensive logging will now show exactly what text is being received at each step, making it easy to identify where the bug occurs.

