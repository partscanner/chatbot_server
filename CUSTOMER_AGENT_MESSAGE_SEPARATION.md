# Customer/Agent Message Separation Implementation

## ✅ Issue Fixed

**Problem:** Customers were seeing internal agent handoff summaries in WhatsApp, including technical details like:
```
לקוח מחפש חלק: "Filter"
רכב: אלפא רומיאו ALFA ROMEO 159 2009
מספר רישוי: 1234567
לקוח: 972557700847
```

**Solution:** Separated customer-facing messages from internal agent summaries.

## 🎯 Changes Implemented

### 1. Added `agentSummary` Field to PartRequest Model ✅

**File:** `src/models/PartRequest.js`

**Change:**
```javascript
agentSummary: {
  type: String,
  default: null
}
```

**Purpose:** Store the internal agent summary in the database for later retrieval by the support dashboard, without sending it to the customer via WhatsApp.

### 2. Refactored Part Request Handlers ✅

**Files:** `src/services/studio.conversation.service.js`

Both `handleAwaitingPartForSavedCar` and `handleAwaitingPartForNewCar` now build TWO separate messages:

#### Customer-Facing Message (sent to WhatsApp)
```javascript
const customerReply = `מעולה! אנחנו כבר מחפשים עבורך את החלק "${partDescription}" לרכב ${vehicleDesc || 'שלך'}. נציג אנושי יחזור אליך עם הצעות לחלקים מתאימים 😊`;
```

**Example:**
```
מעולה! אנחנו כבר מחפשים עבורך את החלק "Filter" לרכב אלפא רומיאו ALFA ROMEO 159 2009. נציג אנושי יחזור אליך עם הצעות לחלקים מתאימים 😊
```

#### Agent Summary (internal only, NOT sent to customer)
```javascript
const agentSummary = `🔔 לקוח מחפש חלק: "${partDescription}"\n\n` +
  `🚗 רכב: ${vehicleDesc || 'לא זמין'}\n` +
  `📛 מספר רישוי: ${user.lastPlate || 'לא זמין'}\n` +
  `📱 לקוח: ${user.phone}`;
```

**Example:**
```
🔔 לקוח מחפש חלק: "Filter"

🚗 רכב: אלפא רומיאו ALFA ROMEO 159 2009
📛 מספר רישוי: 1234567
📱 לקוח: 972557700847
```

### 3. Updated PartRequest Creation ✅

Both handlers now save the agent summary:

```javascript
await PartRequest.create({
  // ... other fields ...
  origin: 'studio',
  agentSummary: agentSummary,  // ← NEW: Store for agents
  // ... other fields ...
});
```

### 4. Fixed Response Structure ✅

Both handlers return:

```javascript
return {
  reply: customerReply,      // ← Goes to WhatsApp user
  handoff: true,
  handoff_message: agentSummary  // ← Only for internal use
};
```

### 5. Updated Reset Command Logic ✅

**File:** `src/services/studio.conversation.service.js`

Reset command ("חדש" or "New") now:
- Clears `user.state` to `'idle'`
- Clears `user.lastPlate` to `null`
- Clears `user.lastVehicle` to `null`
- Returns fresh welcome message asking for license plate

**Before:** Preserved vehicle history  
**After:** Complete reset, user starts fresh

```javascript
if (isResetCommand) {
  user.state = 'idle';
  user.lastPlate = null;
  user.lastVehicle = null;
  await user.save();
  
  const welcomeReply = getMessage(user.language || 'he', 'welcome', {});
  return {
    reply: withRestartHint(welcomeReply, user.language || 'he'),
    handoff: false,
    handoff_message: null
  };
}
```

## 📊 JSON Response Format (Unchanged)

The Twilio Studio integration remains exactly the same:

```json
{
  "reply": "customer-facing message in Hebrew",
  "handoff": true,
  "handoff_message": "internal agent summary"
}
```

**Key Point:** Twilio Studio will send `reply` to the WhatsApp user. The `handoff_message` is available for internal systems but should NOT be sent to the customer.

## 🔍 Controller Verification ✅

**File:** `src/controllers/studio.controller.js`

The controller correctly passes through without modification:

```javascript
const response = await handleStudioMessage(normalizedPhone, messageBody);

return res.status(200).json(buildStudioResponse({
  handoff: response.handoff,
  reply: response.reply,              // ← Customer message
  handoffMessage: response.handoff_message  // ← Agent summary
}));
```

No transformation or override of the messages.

## 🧪 Test Scenarios

### Scenario 1: New User Part Request
```
User: Hi
Bot:  שלום! 👋
      בבקשה שלח לי את מספר הרישוי של הרכב (7-8 ספרות).
      [+ restart hint]

User: 1234567
Bot:  ✅ מצאתי את הרכב!
      🚗 אלפא רומיאו ALFA ROMEO 159
      ...
      [+ restart hint]

User: Filter
Bot:  מעולה! אנחנו כבר מחפשים עבורך את החלק "Filter" לרכב אלפא רומיאו ALFA ROMEO 159 2009. 
      נציג אנושי יחזור אליך עם הצעות לחלקים מתאימים 😊

[Customer sees: Friendly confirmation]
[Agent sees in dashboard: Structured summary with all details]
[PartRequest.agentSummary contains full summary]
```

### Scenario 2: Reset Command
```
[User is in any state]

User: חדש
Bot:  שלום! 👋
      בבקשה שלח לי את מספר הרישוי של הרכב (7-8 ספרות).
      [+ restart hint]

[State reset to idle]
[lastPlate cleared]
[lastVehicle cleared]
[Fresh start]
```

### Scenario 3: Reset with "New" (English)
```
User: New
Bot:  [Same as "חדש" - complete reset]
```

## 📝 Database Changes

### PartRequest Documents Now Include:

```javascript
{
  // ... existing fields ...
  origin: "studio",
  agentSummary: "🔔 לקוח מחפש חלק: \"Filter\"\n\n🚗 רכב: אלפא רומיאו...",
  // ... other fields ...
}
```

### User Documents on Reset:

```javascript
{
  phone: "972557700847",
  state: "idle",          // ← Reset
  lastPlate: null,        // ← Cleared
  lastVehicle: null,      // ← Cleared
  // ... other fields ...
}
```

## ✅ Quality Checks

- ✅ No linter errors
- ✅ Customer never sees agent summary
- ✅ Agent summary stored in PartRequest for dashboard
- ✅ Reset command works from all states
- ✅ Origin enum includes 'studio'
- ✅ JSON response format unchanged
- ✅ Controller doesn't modify messages

## 🚀 Benefits

1. **Better Customer Experience**
   - Sees friendly, contextual confirmation
   - No technical jargon or internal IDs
   - Professional and welcoming tone

2. **Better Agent Experience**
   - Structured summary with all key info
   - Easy to scan and understand at a glance
   - Available in PartRequest for dashboard

3. **Clean Data Separation**
   - Customer messages for WhatsApp
   - Agent summaries for internal systems
   - No confusion or leakage

4. **Complete Reset**
   - "חדש" or "New" clears all vehicle data
   - User starts completely fresh
   - No stale data from previous conversations

## 📋 Files Modified

1. `src/models/PartRequest.js` - Added agentSummary field
2. `src/services/studio.conversation.service.js` - Separated messages, updated reset logic
3. `CUSTOMER_AGENT_MESSAGE_SEPARATION.md` - This documentation

## 🔗 Related Documents

- `FEATURE_IMPROVEMENTS_SUMMARY.md` - Previous improvements
- `DEBUG_LOGGING_SUMMARY.md` - Debug logging implementation
- `STATE_MACHINE_IMPLEMENTATION.md` - State machine architecture

