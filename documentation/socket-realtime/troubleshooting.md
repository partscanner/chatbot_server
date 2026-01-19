# Socket.IO Realtime — Troubleshooting

**Last Updated:** January 5, 2026

---

## Common Production Issues

### Socket Connected But No Updates

**Symptoms:**
- Agent dashboard shows "connected" indicator
- No real-time updates appear
- Manual refresh loads data correctly from REST API

**Possible causes:**

#### 1. Agent Not in `'agents'` Room

**Check:**
```javascript
// In Socket.IO connection handler
socket.join('agents');
```

**Verify:** Connection logs should show:
```
[AgentSocket] Agent connected: agent@example.com (abc123)
```

**If missing:** Socket authenticated but not joined to room

**Fix:** Ensure `socket.join('agents')` called after authentication

#### 2. Socket.IO Instance Not Stored in Express

**Check:**
```javascript
// In server.js
app.set('io', io);
```

**Verify in controller:**
```javascript
const io = req.app.get('io');
console.log('io instance:', io ? 'present' : 'missing');
```

**If `io` is `null`:** Controllers won't emit events (silent failure)

**Fix:** Ensure `app.set('io', io)` called during startup

#### 3. Events Emitted to Wrong Room

**Check emissions:**
```javascript
io.to('agents').emit('eventName', payload);
```

**Common mistake:**
```javascript
io.emit('eventName', payload); // Wrong: emits to default namespace, not room
```

**Fix:** Always use `io.to('agents').emit()`

#### 4. Frontend Not Listening to Event

**Check event names match:**
- Server: `io.to('agents').emit('conversation:updated', ...)`
- Client: `socket.on('conversation:updated', ...)`

**Common mistake:** Event name typo or mismatch

**Fix:** Verify exact event names in client and server

---

### Auth Mismatch

**Symptoms:**
- Dashboard connection fails
- Console error: "Authentication required" or "Invalid token"
- REST API calls succeed with same token

**Diagnosis:**

#### Token Not Sent in Handshake

**Check client code:**
```javascript
// Correct
io.connect(url, { auth: { token: jwt } });

// Wrong
io.connect(url); // No token
io.connect(url, { headers: { Authorization: `Bearer ${jwt}` } }); // Wrong property
```

**Fix:** Pass token in `auth` object, not headers

#### Token Expired

**Check token expiration:**
```javascript
const decoded = jwt.decode(token); // Don't verify, just decode
console.log('Token expires:', new Date(decoded.exp * 1000));
```

**If expired:** Client must re-login via REST API to get fresh token

**Why REST API works:** Agent already re-logged in for REST, but dashboard still using old token

**Fix:** Dashboard should refresh token after 401 from REST API

#### CORS Rejection

**Check server logs:**
```
[CORS] Blocked origin: https://dashboard.example.com
```

**Verify allowed origins:**
```javascript
// In runtimeEnv.js
console.log('Allowed origins:', config.cors.allowedOrigins);
```

**If dashboard origin not in list:** Socket.IO rejects connection during handshake

**Fix:** Add dashboard origin to `ALLOWED_ORIGINS_DEV` or `ALLOWED_ORIGINS_PROD`

#### Agent Inactive

**Check database:**
```javascript
db.agents.findOne({ email: 'agent@example.com' });
// Check: isActive === true
```

**If `isActive = false`:** Authentication succeeds but connection rejected

**Logs:**
```
[AgentSocket] Connection rejected: Agent inactive
```

**Fix:** Update agent in database: `db.agents.updateOne({ email }, { $set: { isActive: true } })`

---

### Redis / Worker Down

**Symptoms:**
- HTTP controller events work (agent actions update in real-time)
- Worker job results don't appear in dashboard
- Jobs complete successfully (visible in REST API) but no Socket.IO events

**Diagnosis:**

#### Worker Can't Publish to Redis

**Check worker logs:**
```
[EVENTS] ❌ Failed to publish event: Connection refused
```

**If Redis connection failed:** Worker can't publish events

**Verify Redis:**
```bash
redis-cli -h <host> -p <port> ping
# Should return: PONG
```

**Fix:** Ensure Redis accessible from worker process

#### No Subscriber Listening

**Check worker logs:**
```
[EVENTS] ⚠️  WARNING: No subscribers listening (event will be lost)
[EVENTS]    Subscribers notified: 0
```

**Cause:** HTTP server not running or subscriber not started

**Check HTTP server logs:** Should show:
```
[SUBSCRIBER] ✅ Subscribed to channel
[SUBSCRIBER] 🎧 Listening for domain events...
```

**If missing:** Subscriber failed to start or crashed

**Fix:** Restart HTTP server, verify subscriber startup logs

#### Subscriber Redis Connection Lost

**Check HTTP server logs:**
```
[SUBSCRIBER] ❌ Redis error: Connection closed
[SUBSCRIBER] 🔌 Redis connection closed
```

**Automatic recovery:** Subscriber reconnects automatically

**During reconnection:** Events published are lost

**After reconnect:**
```
[SUBSCRIBER] ✅ Connected to Redis
[SUBSCRIBER] ✅ Subscribed to channel
```

**Fix:** Wait for reconnection, future events will deliver

#### Subscriber Crashed

**Check HTTP server process:** Still running?

**Check logs:** Any unhandled exceptions?

**If subscriber crashed but HTTP server still up:**
- REST API works
- HTTP controller Socket.IO events work
- Worker events don't deliver

**Fix:** Restart HTTP server (subscriber starts with server)

---

### Events Received But UI Not Updating

**Not a Socket.IO issue:** Events delivered successfully

**Frontend problem:**
- Check browser console for JavaScript errors
- Verify event handler registered
- Check if UI update logic has bugs

**Verify events received:**
```javascript
// In browser console
socket.on('conversation:updated', (data) => {
  console.log('Event received:', data);
});
```

**If logs appear:** Socket.IO working, frontend needs debugging

---

## Diagnostic Commands

### Check Socket.IO Connections

**In browser console:**
```javascript
socket.connected // true if connected
socket.id // Socket ID
```

**Server-side:** No built-in admin UI (would need custom endpoint)

### Check Redis Pub/Sub

**Subscribe to channel manually:**
```bash
redis-cli
> SUBSCRIBE domain:events
# Now trigger worker job, should see message appear
```

**Publish test event:**
```bash
redis-cli
> PUBLISH domain:events '{"eventType":"test","conversationId":"123","timestamp":1234567890,"data":{}}'
# Returns: (integer) 1  <- number of subscribers
```

**If returns 0:** No subscribers listening

### Check Domain Event Subscriber Status

**Not exposed via API:** Would need to add debug endpoint

**Alternative:** Check logs for subscriber status messages

**Possible future endpoint:**
```javascript
// Not implemented
GET /health/subscriber
// Would return: { isSubscribed, channel, redisConnected }
```

---

## Common Production Mistakes

### 1. Multiple HTTP Servers Without Redis Adapter

**Scenario:** Load balancer with 2+ HTTP server instances

**Problem:**
- Agent connected to Server A
- Worker publishes event → Server B's subscriber receives
- Server B emits Socket.IO event
- Agent on Server A doesn't receive

**Solution:** Configure Socket.IO Redis adapter (not currently implemented)

### 2. Forgot to Start Worker

**Scenario:** HTTP server running, worker not started

**Problem:**
- Conversations created, agents reply → real-time updates work
- Auto-links jobs queued but not processed
- No worker events ever emitted

**Detection:** Check BullMQ queue: `await queue.getWaitingCount()`

**Solution:** Start worker: `npm run worker`

### 3. Firewall Blocks WebSocket

**Scenario:** Production firewall or proxy blocks WebSocket upgrade

**Problem:**
- REST API works (HTTP/HTTPS)
- Socket.IO connection fails or falls back to polling

**Detection:**
- Browser dev tools → Network tab → Check connection upgrade
- Should see: "101 Switching Protocols"

**Solution:** Configure firewall/proxy to allow WebSocket (`Upgrade: websocket` header)

### 4. CORS Misconfiguration

**Scenario:** `ALLOWED_ORIGINS` doesn't include dashboard URL

**Problem:**
- REST API works (CORS allows request after OPTIONS preflight)
- Socket.IO connection rejected immediately

**Detection:**
```
[CORS] Blocked origin: https://dashboard.example.com
```

**Solution:** Add origin to environment variable, restart server

### 5. Token in Wrong Format

**Scenario:** Frontend sends token with "Bearer " prefix

**Problem:**
```javascript
// Client sends:
{ auth: { token: 'Bearer eyJhbG...' } }

// Server expects:
{ auth: { token: 'eyJhbG...' } }
```

**Server behavior:** Token verification fails (invalid format)

**Solution:** Strip "Bearer " prefix before sending to Socket.IO

---

## Debugging Checklist

**When Socket.IO events not received:**

1. ✅ Agent dashboard connected? (Check browser indicator)
2. ✅ Authentication successful? (Check server logs for agent email)
3. ✅ Agent in `'agents'` room? (Check connection handler logs)
4. ✅ Socket.IO instance stored in Express? (`req.app.get('io')` not null?)
5. ✅ Events emitted to correct room? (`io.to('agents')`)
6. ✅ Event names match server and client?
7. ✅ For worker events: Worker running and publishing? (`subscriberCount > 0`)
8. ✅ For worker events: Subscriber connected to Redis? (Check subscriber logs)
9. ✅ For worker events: Subscriber emitting Socket.IO events? (Check emission logs)
10. ✅ Frontend listening to events? (Check browser console logs)

---

## Logging Patterns

**Successful flow (HTTP controller event):**
```
[AgentAPI] ✅ Reply sent successfully
[AgentSocket] Emitting message:new for conversation: 676f1234...
[AgentSocket] Emitting conversation:updated for: 676f1234...
```

**Successful flow (worker event):**
```
[EVENTS] 📤 Publishing domain event
[EVENTS]    Type: conversation:updated
[EVENTS]    ConversationId: 676f1234...
[EVENTS] ✅ Event published (5ms)
[EVENTS]    Subscribers notified: 1

[SUBSCRIBER] 📨 Message received
[SUBSCRIBER]    Event type: conversation:updated
[SUBSCRIBER]    ConversationId: 676f1234...
[SUBSCRIBER] 🔄 Handling CONVERSATION_UPDATED
[SUBSCRIBER] ✅ Socket.IO event emitted
```

**Failed flow (no subscriber):**
```
[EVENTS] 📤 Publishing domain event
[EVENTS] ✅ Event published (2ms)
[EVENTS]    Subscribers notified: 0
[EVENTS] ⚠️  WARNING: No subscribers listening (event will be lost)
```

**Failed flow (invalid event):**
```
[SUBSCRIBER] 📨 Message received
[SUBSCRIBER] ❌ Invalid event payload: ["eventType must be a non-empty string"]
```

---

## Recovery Procedures

### Subscriber Crashed

1. Restart HTTP server (subscriber starts automatically)
2. Verify subscriber logs show successful subscription
3. Trigger test event (agent action or worker job)
4. Confirm agent dashboard receives update

### Redis Connection Lost

1. Wait for automatic reconnection (subscriber retries)
2. Check logs for successful reconnect
3. No manual intervention needed
4. Events during outage are lost (no recovery possible)

### Agent Connection Issues

1. Agent refreshes browser (reconnects)
2. If token expired, agent re-logs in via REST API
3. Dashboard reconnects with new token
4. Agent should see current state (loaded from REST API)

### Worker Events Not Delivering

1. Verify worker running: `ps aux | grep worker`
2. Verify Redis accessible: `redis-cli ping`
3. Check worker logs for publish success
4. Check HTTP server logs for subscriber status
5. Manually subscribe to Redis channel to verify messages published
6. If subscriber not receiving, restart HTTP server

---

## Performance Monitoring

**Metrics to track (not currently implemented):**
- Socket.IO connection count
- Event emission count by type
- Redis Pub/Sub message rate
- Socket.IO event delivery latency
- Subscriber processing time

**Current visibility:** Console logs only

**Future improvement:** Expose metrics via `/health/socket` endpoint

