# Bot Conversation Flow — Overview

**Last Updated:** January 5, 2026

---

## What Bot Mode Is

Bot mode is automated conversation handling driven by a finite state machine. The system tracks where each user is in the conversation flow and generates appropriate responses based on their current state and input.

While `User.mode = 'bot'`, all incoming messages are processed by state handlers. No human agent involvement. No manual responses.

Bot mode ends when the user provides a part description. At that point, the system transitions to human mode and routes all subsequent messages to the agent dashboard.

---

## Two Separate State Systems

This codebase maintains two independent state machines:

### Session-Based (Legacy)
**File:** `src/services/conversation.service.js`  
**Storage:** `Session.state` (MongoDB)  
**Entry Point:** `/whatsapp/webhook`  
**Used By:** Standard Meta/Twilio webhook integration

States stored as constants:
- `STATE_AWAITING_PLATE`
- `STATE_AWAITING_VEHICLE_CHOICE`
- `STATE_AWAITING_PART`
- `STATE_COMPLETED`

### User-Based (Studio)
**File:** `src/services/studio.conversation.service.js`  
**Storage:** `User.state` (MongoDB)  
**Entry Point:** `/studio/bot-webhook`  
**Used By:** Twilio Studio integration

States stored as strings:
- `'idle'`
- `'awaiting_plate'`
- `'menu_for_saved_car'`
- `'awaiting_part_for_saved_car'`
- `'awaiting_part_for_new_car'`

Both systems implement similar conversation logic but store state differently and use slightly different state naming conventions.

---

## When Bot is Active

Bot activates when:
- New user sends first message
- Existing user starts new conversation (previous session expired or completed)
- User sends reset command (`/start`, `/restart`, `reset`)
- User's mode field is explicitly set to `'bot'`

Bot remains active while:
- Collecting license plate
- Fetching vehicle data from government API
- Confirming vehicle details
- Waiting for part description

---

## When Bot Flow Ends

Bot flow ends immediately after user provides part description:

**Session-Based:**
```
handleAwaitingPartState() → session.mode = 'HUMAN'
```

**User-Based:**
```
handleAwaitingPartForSavedCar() → user.mode = 'human', user.state = 'idle'
handleAwaitingPartForNewCar() → user.mode = 'human', user.state = 'idle'
```

After transition:
- Handoff service creates `Conversation` record
- Messages route to agent dashboard
- State machine no longer applies
- Bot responses cease entirely

See Topic 3 (Human Handoff) for post-bot behavior.

---

## Entry Points

### Standard Webhook
**Route:** `POST /whatsapp/webhook`  
**Controller:** `src/controllers/whatsapp.controller.js::handleWebhook()`  
**Service:** `src/services/conversation.service.js::handleIncomingTextMessage()`

Webhook receives message → Parses payload → Finds/creates session → Routes to state handler → Sends response

### Studio Webhook
**Route:** `POST /studio/bot-webhook`  
**Controller:** `src/controllers/studio.controller.js` (inferred)  
**Service:** `src/services/studio.conversation.service.js::handleStudioMessage()`

Webhook receives message → Finds/creates user → Checks mode → Routes to state handler → Returns response object

Studio webhook returns structured JSON for Twilio Studio to process. Standard webhook sends WhatsApp message directly.

---

## Conversation Goals

Bot collects three pieces of information:

1. **License Plate** — 7-8 digit Israeli license plate
2. **Vehicle Confirmation** — Make, model, year, color from government database
3. **Part Description** — Free text describing needed part

Once collected, handoff to human agent for fulfillment.

