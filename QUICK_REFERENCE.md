# Quick Reference: New Features

## 🔄 Global Reset Command

**Keywords:** Type `חדש` (Hebrew) or `New` (English) - works from any state

**What happens:**
- State resets to `idle`
- User history preserved (lastVehicle, lastPlate)
- Fresh conversation starts
- If saved vehicle exists → shows menu (1️⃣ / 2️⃣)
- If no saved vehicle → asks for plate

## 💬 User Experience Changes

### Restart Hint on All Messages
Every non-handoff reply now ends with:
```
לפתיחת שיחה חדשה אפשר לכתוב בכל רגע "חדש" או "New".
```

### Improved Handoff Confirmation
**Old:** Generic confirmation  
**New:** Contextual confirmation with part and vehicle details

**Example:**
```
מעולה! התחלתי לחפש עבורך את החלק "Filter" לרכב אלפא רומיאו ALFA ROMEO 159 2009.
נציג אנושי יחזור אליך בהמשך עם הצעות לחלקים המתאימים.
```

## 🎯 Agent Experience Changes

### Structured Handoff Message
Agents now see a clean summary:
```
🔔 לקוח מחפש חלק: "Filter"

🚗 רכב: אלפא רומיאו ALFA ROMEO 159 2009
📛 מספר רישוי: 1234567
📱 לקוח: 972557700847
```

This appears in the handoff panel, NOT sent to the user.

## 🗄️ Database Changes

### PartRequest Origin
All part requests from Studio now saved with:
```javascript
origin: 'studio'
```

This enables:
- Channel-specific analytics
- Different handling per origin
- Better tracking and reporting

## 📋 Testing Checklist

- [ ] Send "חדש" from awaiting_plate state
- [ ] Send "New" from menu_for_saved_car state  
- [ ] Send "NEW" (uppercase) - should work
- [ ] Complete full flow and verify handoff message
- [ ] Check restart hint appears on all replies
- [ ] Verify user never sees internal agent summary
- [ ] Confirm PartRequest created with origin='studio'

## 🔗 Key Files

- **State Machine:** `src/services/studio.conversation.service.js`
- **Messages:** `src/i18n/he.json`
- **Model:** `src/models/PartRequest.js`
- **Controller:** `src/controllers/studio.controller.js`

## 📊 Response Format (Unchanged)

```json
{
  "reply": "message with restart hint",
  "handoff": false,
  "handoff_message": null
}
```

No changes to Twilio Studio integration required!

