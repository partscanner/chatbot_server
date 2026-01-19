# Human Handoff — Triggers

**Last Updated:** January 2, 2026

---

## User-Based Handoff Triggers

**Service:** `src/services/studio.conversation.service.js`

### Trigger 1: Part Description for Saved Car

**Handler:** `handleAwaitingPartForSavedCar()`  
**User State:** `'awaiting_part_for_saved_car'`  
**Condition:** Non-empty part description text received

**Sequence:**
1. Validate text is not empty
2. Call `createHandoffConversation(user, partDescription, requestId)` — See handoff-creation.md
3. Optionally call `enqueueAutoLinksSend()` if feature enabled — See Topic 13
4. Set `user.mode = 'human'`
5. Set `user.state = 'idle'`
6. Save user
7. Return acknowledgment to user

---

### Trigger 2: Part Description for New Car

**Handler:** `handleAwaitingPartForNewCar()`  
**User State:** `'awaiting_part_for_new_car'`  
**Condition:** Non-empty part description text received

Same sequence as Trigger 1. Uses newly looked up vehicle instead of saved vehicle.

---

## Session-Based Handoff Trigger

**Service:** `src/services/conversation.service.js`

### Part Description Received

**Handler:** `handleAwaitingPartState()`  
**Session State:** `STATE_AWAITING_PART`  
**Condition:** Non-empty part description text received

**Sequence:**
1. Validate text is not empty
2. Store `session.partDescription = cleanText`
3. Send `'partReceived'` confirmation message
4. Create `PartRequest` record with fields:
   - `user` — user ID
   - `session` — session ID
   - `vehicle` — vehicle snapshot (plate, make, model, year, color)
   - `partDescription` — user's text
   - `origin` — `'whatsapp'`
   - `status` — `'pending'`
5. Set `session.mode = 'HUMAN'`
6. Call `notifyNewPartRequest()` (non-blocking, errors caught)

**State After:**
- `session.state` remains `STATE_AWAITING_PART`
- `session.mode = 'HUMAN'` prevents further bot processing

**Note:** Session-based flow does NOT call `createHandoffConversation()`. No `Conversation` record created here.

---

## When Handoff Does NOT Occur

Handoff does not trigger when:
- Validation fails (empty text, whitespace only)
- User sends reset command
- User in human mode already (no new handoff, see message-routing-after-handoff.md)
- API errors during handoff creation (user reset to `'idle'`, error sent)

---

## Mode Change Persistence

### User-Based
```javascript
user.mode = 'human';
user.state = 'idle';
await user.save();
```

Persists immediately after successful handoff conversation creation.

### Session-Based
```javascript
session.mode = 'HUMAN';
// No explicit save() call shown in handler
// Saved as part of session lifecycle in calling code
```

Mode persists on session document. State remains `STATE_AWAITING_PART`.

---

## Error Handling

### User-Based
If `createHandoffConversation()` throws:
- User still receives acknowledgment message
- `user.state` reset to `'idle'`
- `user.mode` remains `'bot'` (handoff did not complete)
- Error logged but not surfaced to user

### Session-Based
If `PartRequest.create()` throws:
- User already received confirmation
- Error logged as internal tracking failure
- Session mode remains `'HUMAN'` (confirmation already sent)
- Does not throw to caller

