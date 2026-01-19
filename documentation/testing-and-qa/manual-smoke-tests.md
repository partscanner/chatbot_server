# Testing & QA — Manual Smoke Tests

---

## Purpose

Manual verification procedures for critical flows that lack automated end-to-end tests.

These procedures verify the system works correctly after code changes or deployment.

---

## Prerequisites

**Environment setup:**
- Backend running (`npm start`)
- Worker running (`npm run worker`)
- MongoDB connected
- Redis connected
- WhatsApp provider configured (Meta or Twilio)

**Test phone number:**
- WhatsApp-enabled phone number for testing
- Not a production customer number

**Agent account:**
- Active agent account in database
- Agent dashboard access

---

## Smoke Test 1: Inbound Message → Bot Response

**Purpose:** Verify webhook reception and bot state machine

**Steps:**

1. **Send WhatsApp message to bot number**
   - From test phone, send: "שלום" (or "hello")
   - Expected: Bot receives message

2. **Check backend logs**
   ```
   ✅ [WEBHOOK] Received message from 972501234567
   📝 [BOT] Processing message for user in state: initial
   ✅ [BOT] Sent welcome message
   ```

3. **Verify bot response received**
   - Test phone receives welcome message
   - Message contains language selection buttons (if applicable)

4. **Continue conversation**
   - Send plate number: "12345678"
   - Expected: Bot asks for vehicle confirmation

5. **Check user state**
   ```bash
   # In MongoDB
   db.users.findOne({ phone: "972501234567" })
   ```
   - Verify `state` field updated
   - Verify `lastPlate` stored

**Success criteria:**
- Message received by backend
- Bot responds appropriately
- User state transitions correctly
- No errors in logs

**Failure symptoms:**
- No log entry for webhook
- Bot doesn't respond
- Error in logs: "Cannot read property 'state'"
- User state not updated

---

## Smoke Test 2: Bot → Human Handoff

**Purpose:** Verify handoff trigger and conversation creation

**Steps:**

1. **Trigger handoff from bot conversation**
   - Send message that triggers handoff (e.g., "דבר עם נציג" / "talk to agent")
   - Or complete bot flow to handoff point

2. **Check backend logs**
   ```
   📝 [HANDOFF] Creating conversation for user 972501234567
   ✅ [HANDOFF] Conversation created: 507f1f77bcf86cd799439011
   ✅ [SOCKET] Emitted new_conversation event
   ```

3. **Verify conversation created in database**
   ```bash
   db.conversations.findOne({ userPhone: "972501234567" })
   ```
   - `status` should be "open"
   - `assignedAgent` should be null or assigned
   - `createdAt` should be recent

4. **Check agent dashboard**
   - Open agent dashboard
   - Verify conversation appears in list
   - Verify conversation shows correct phone number
   - Verify last message visible

5. **Verify customer receives handoff confirmation**
   - Test phone receives message: "מעביר אותך לנציג..." (or equivalent)

**Success criteria:**
- Handoff triggered correctly
- Conversation created in database
- Conversation visible in agent dashboard
- Customer receives confirmation message
- Socket.IO event emitted

**Failure symptoms:**
- No conversation created
- Conversation not visible in dashboard
- Error: "Conversation not found"
- Socket.IO event not received
- Customer doesn't receive confirmation

---

## Smoke Test 3: Agent Reply → Customer Receives Message

**Purpose:** Verify agent message sending and delivery

**Prerequisites:**
- Open conversation exists (from Smoke Test 2)
- Agent logged into dashboard

**Steps:**

1. **Agent sends reply**
   - In agent dashboard, open conversation
   - Type message: "שלום, איך אוכל לעזור?"
   - Click send

2. **Check backend logs**
   ```
   📝 [AGENT] Agent 507f191e810c19729de860ea sending message
   ✅ [WHATSAPP] Message sent: wamid.HBgLOTcyNT...
   ✅ [SOCKET] Emitted message_sent event
   ```

3. **Verify message saved in database**
   ```bash
   db.conversationmessages.findOne({ conversationId: ObjectId("...") })
   ```
   - `direction` should be "outbound"
   - `agentId` should match logged-in agent
   - `status` should be "sent"
   - `providerMessageId` should be present

4. **Verify customer receives message**
   - Test phone receives agent's message
   - Message content matches what agent sent

5. **Verify dashboard updates**
   - Message appears in conversation thread
   - Timestamp shown
   - "Sent" status indicator

**Success criteria:**
- Message sent successfully
- Customer receives message
- Message saved in database
- Dashboard updates in real-time
- No errors in logs

**Failure symptoms:**
- Message not sent
- Error: "Failed to send message"
- Customer doesn't receive message
- Message not visible in dashboard
- providerMessageId missing

---

## Smoke Test 4: Auto-Links Flow (Async)

**Purpose:** Verify async auto-links job processing

**Prerequisites:**
- Worker process running
- Redis connected
- n8n configured (or mocked)

**Steps:**

1. **Trigger auto-links request**
   - Complete bot flow to part request
   - Or manually create AutoLinksRequest in database

2. **Check backend logs (HTTP server)**
   ```
   ✅ [QUEUE] Auto-links job enqueued: 507f1f77bcf86cd799439011
   ```

3. **Check worker logs**
   ```
   📝 [WORKER] Processing auto-links job: 507f1f77bcf86cd799439011
   ✅ [N8N] Fetched 3 results
   ✅ [WORKER] Auto-links completed: links_found
   ✅ [WORKER] Conversation created: 507f191e810c19729de860ea
   ```

4. **Verify AutoLinksRequest status**
   ```bash
   db.autolinksrequests.findOne({ _id: ObjectId("...") })
   ```
   - `status` should be "links_found" or "no_links"
   - `results` array should contain links (if found)
   - `processedAt` should be set

5. **Verify conversation created**
   ```bash
   db.conversations.findOne({ autoLinksRequestId: ObjectId("...") })
   ```
   - Conversation should exist
   - `status` should be "open"
   - First message should contain links

6. **Verify customer receives message**
   - Test phone receives message with links
   - Links formatted correctly for WhatsApp

7. **Check agent dashboard**
   - Conversation appears in dashboard
   - Links visible in first message

**Success criteria:**
- Job enqueued successfully
- Worker processes job
- Links fetched from n8n
- Conversation created
- Customer receives links
- Dashboard shows conversation

**Failure symptoms:**
- Job not enqueued
- Worker doesn't process job
- Error: "n8n request failed"
- Conversation not created
- Customer doesn't receive links
- AutoLinksRequest stuck in "queued" status

---

## Smoke Test 5: Socket.IO Real-Time Updates

**Purpose:** Verify real-time updates in agent dashboard

**Prerequisites:**
- Agent logged into dashboard
- Socket.IO connection established

**Steps:**

1. **Verify connection**
   - Open browser console in agent dashboard
   - Check for: "Socket connected"
   - Check backend logs for: "✅ [SOCKET] Agent connected"

2. **Trigger new conversation**
   - Send WhatsApp message that triggers handoff
   - Or create conversation via API

3. **Verify dashboard updates without refresh**
   - New conversation appears in list automatically
   - No page refresh required

4. **Send message from customer**
   - From test phone, send reply to agent
   - Verify message appears in dashboard immediately

5. **Check browser console**
   - Look for: "Received new_message event"
   - No errors related to Socket.IO

6. **Check backend logs**
   ```
   ✅ [SOCKET] Emitted new_message to room: conversation_507f...
   ```

**Success criteria:**
- Socket.IO connection established
- New conversations appear automatically
- New messages appear without refresh
- No connection errors
- Events received in correct rooms

**Failure symptoms:**
- "Socket disconnected" in console
- Dashboard doesn't update automatically
- Error: "Socket.IO connection failed"
- Events not received
- Need to refresh page to see updates

---

## Smoke Test 6: Environment Configuration

**Purpose:** Verify environment-specific behavior

**For development:**

```bash
npm run smoke:env:dev
```

**Expected output:**
```
✅ APP_ENV/NODE_ENV Consistency   development/development
✅ DB Name Suffix                 chatbot_partscanner_dev
✅ CORS Localhost                 Allowed
✅ SAFE_SEND                      ON
✅ /health at root                Returns healthy
✅ Webhook endpoint               Responds
```

**For production:**

```bash
npm run smoke:env:prod
```

**Expected output:**
```
✅ APP_ENV/NODE_ENV Consistency   production/production
✅ DB Name Suffix                 chatbot_partscanner_prod
✅ CORS Localhost                 Blocked
✅ SAFE_SEND                      OFF
✅ /health at root                Returns healthy
✅ Webhook endpoint               Responds
```

**Success criteria:**
- All checks pass
- Environment values correct
- Database suffix matches environment
- SAFE_SEND behavior correct

**Failure symptoms:**
- APP_ENV mismatch
- Wrong database suffix
- CORS misconfigured
- SAFE_SEND wrong for environment

---

## Smoke Test 7: Report Generation

**Purpose:** Verify report generation works

```bash
npm run smoke:report:env
```

**Expected output:**
```
✅ i18n Metrics Logged        Stats available
✅ XLSX Generated             /reports/smoke-test-xxx.xlsx
✅ Testing Column Last        Last header: Testing
✅ Headers Complete           All headers present
✅ Native Excel Date          Found Date type
✅ IFERROR Formula            Found IFERROR
✅ Percentage Format          Found % format
```

**Manual verification:**
- Open generated Excel file
- Verify headers present
- Verify data formatted correctly
- Verify formulas work

**Success criteria:**
- Excel file generated
- All columns present
- Formulas valid
- No errors in generation

**Failure symptoms:**
- File not generated
- Missing columns
- Formula errors
- Encoding issues

---

## Failure Detection Methods

**Log monitoring:**
- Watch for ❌ emoji in logs
- Check for "Error:" or "Failed:" messages
- Monitor for stack traces

**Database inspection:**
- Check record creation timestamps
- Verify status fields updated
- Look for orphaned records

**Dashboard observation:**
- Check for error messages
- Verify real-time updates working
- Look for missing data

**Customer testing:**
- Verify messages received
- Check message formatting
- Confirm bot responses appropriate

---

## Common Regression Symptoms

**Bot not responding:**
- Check webhook endpoint accessible
- Verify provider credentials
- Check bot service logs

**Handoff not working:**
- Check conversation creation logs
- Verify database write permissions
- Check Socket.IO connection

**Messages not sending:**
- Check SAFE_SEND mode
- Verify provider API credentials
- Check message formatting

**Dashboard not updating:**
- Check Socket.IO connection
- Verify Redis pub/sub working
- Check browser console for errors

**Worker not processing:**
- Check worker process running
- Verify Redis connection
- Check BullMQ queue status

---

## Post-Deployment Checklist

After deploying code changes:

1. ✅ Run `npm run smoke:env:prod`
2. ✅ Verify health endpoint: `curl https://api.example.com/health`
3. ✅ Test inbound webhook (Smoke Test 1)
4. ✅ Test handoff (Smoke Test 2)
5. ✅ Test agent reply (Smoke Test 3)
6. ✅ Check worker processing (Smoke Test 4)
7. ✅ Verify Socket.IO (Smoke Test 5)
8. ✅ Monitor logs for 5 minutes
9. ✅ Check error rate in monitoring

---

## Related Documentation

- `docs/ENVIRONMENTS/SMOKES.md` — Smoke test script documentation
- Topic 3 (Runtime & Entry Points) — Startup verification
- Topic 4 (Environment Configuration) — Environment validation
- Topic 6 (Bot Conversation Flow) — Bot state machine
- Topic 7 (Human Handoff) — Handoff process

