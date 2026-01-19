# Environment Configuration — SAFE_SEND Mode

**Last Updated:** January 5, 2026

---

## What SAFE_SEND Does

**Code Comment (runtimeEnv.js line 426):**
"Phase 3: SAFE_SEND Messaging Guard Configuration"

**Current Behavior:** When enabled, blocks outbound messages to recipients not in allowlist.

---

## SAFE_SEND Configuration

**Code Path:** Lines 425-449

### Enable/Disable Logic

**Code:**
```javascript
const safeSendRaw = process.env.SAFE_SEND;
const safeSendEnabled = safeSendRaw !== undefined
  ? safeSendRaw === 'true'
  : isDev; // Default: true in dev, false in prod
```

**Defaults:**
- Development: `SAFE_SEND=true` (enabled)
- Production: `SAFE_SEND=false` (disabled)

**Override:**
- Set `SAFE_SEND=true` to enable explicitly
- Set `SAFE_SEND=false` to disable explicitly

### Recipient Allowlist

**Code:**
```javascript
const recipientAllowlistRaw = process.env.WHATSAPP_RECIPIENT_ALLOWLIST || '';
const recipientAllowlist = recipientAllowlistRaw
  .split(',')
  .map((p) => p.trim().replace(/\D/g, '')) // Normalize to digits only
  .filter(Boolean);
```

**Current Behavior:**
- Reads comma-separated list from `WHATSAPP_RECIPIENT_ALLOWLIST`
- Normalizes each phone number to digits only (removes `+`, `-`, spaces, etc.)
- Empty list if variable not set

**Example:**
```
WHATSAPP_RECIPIENT_ALLOWLIST=+972501234567,+1-555-123-4567,972509999999
```
Results in: `['972501234567', '15551234567', '972509999999']`

### Automatic Test Recipient

**Code:**
```javascript
const testWhatsappTo = process.env.TEST_WHATSAPP_TO || '';
if (testWhatsappTo) {
  const normalized = testWhatsappTo.replace(/\D/g, '');
  if (normalized && !recipientAllowlist.includes(normalized)) {
    recipientAllowlist.push(normalized);
  }
}
```

**Current Behavior:** If `TEST_WHATSAPP_TO` set, automatically adds to allowlist (avoids duplication).

---

## SAFE_SEND Enforcement

**Function:** `checkRecipientAllowed(recipient)`

**Code Path:** Lines 920-943

**Code:**
```javascript
export function checkRecipientAllowed(recipient) {
  // If SAFE_SEND is disabled, all recipients are allowed
  if (!config.safeSend.enabled) {
    return { allowed: true, reason: 'SAFE_SEND=off' };
  }

  // Normalize recipient to digits only
  const normalizedRecipient = recipient.replace(/\D/g, '');

  // Check if in allowlist
  if (config.safeSend.allowlist.includes(normalizedRecipient)) {
    return { allowed: true, reason: 'in allowlist' };
  }

  // Not allowed
  return {
    allowed: false,
    reason: `blocked by SAFE_SEND (not in allowlist of ${config.safeSend.allowlist.length} numbers)`,
  };
}
```

**Current Behavior:**
- If `SAFE_SEND` disabled → all recipients allowed
- If `SAFE_SEND` enabled → only allowlisted recipients allowed
- Returns object: `{ allowed: boolean, reason: string }`

**Usage:** Called before sending message to check if recipient allowed.

---

## Message Logging

**Function:** `logMessagingSend(params)`

**Code Path:** Lines 945-978

**Code:**
```javascript
export function logMessagingSend(params) {
  const {
    action = 'send',
    provider = config.messagingProvider,
    recipient,
    messageKey,
    allowed,
    reason,
    success,
    error,
  } = params;

  const logEntry = {
    ts: new Date().toISOString(),
    env: config.appEnv,
    provider,
    phoneId: provider === 'meta' ? redact(config.whatsapp.phoneNumberId) : redact(config.twilio.accountSid),
    recipient: redactPhone(recipient),
    messageKey,
    safeSend: config.safeSend.enabled ? 'on' : 'off',
    allowed,
    reason,
    success,
    error: error || undefined,
  };

  if (config.logLevel === 'debug' || !success) {
    console.log(`[MSG] ${action}:`, JSON.stringify(logEntry));
  }
}
```

**Current Behavior:**
- Logs message send attempts with SAFE_SEND status
- Always logs failures
- Logs all sends if `LOG_LEVEL=debug`
- Redacts phone numbers and provider IDs

**Example Log:**
```json
[MSG] send: {
  "ts": "2026-01-05T12:00:00.000Z",
  "env": "development",
  "provider": "meta",
  "phoneId": "12***34",
  "recipient": "***1234",
  "messageKey": "welcome",
  "safeSend": "on",
  "allowed": false,
  "reason": "blocked by SAFE_SEND (not in allowlist of 2 numbers)",
  "success": false
}
```

---

## Configuration Export

**Code Path:** Lines 690-695

**Exported Object:**
```javascript
safeSend: {
  enabled: safeSendEnabled,
  allowlist: recipientAllowlist,
  testRecipient: testWhatsappTo ? testWhatsappTo.replace(/\D/g, '') : null,
}
```

**Access:**
```javascript
import config from './config/runtimeEnv.js';

if (config.safeSend.enabled) {
  // Check allowlist
}
```

---

## Boot Banner Display

**Code Path:** Line 824

**Code:**
```javascript
console.log(`║  SafeSend:   ${(config.safeSend.enabled ? 'ON (' + config.safeSend.allowlist.length + ' allowed)' : 'OFF').padEnd(52)}║`);
```

**Example Output:**
```
║  SafeSend:   ON (3 allowed)
```

or

```
║  SafeSend:   OFF
```

---

## Where SAFE_SEND Is Enforced

**Not found in runtimeEnv.js.** Enforcement happens in messaging services.

**Observed Pattern:** Services import `checkRecipientAllowed()` and call before sending.

**Example Pattern:**
```javascript
import { checkRecipientAllowed } from '../config/runtimeEnv.js';

async function sendMessage(recipient, text) {
  const check = checkRecipientAllowed(recipient);
  
  if (!check.allowed) {
    console.warn(`Message blocked: ${check.reason}`);
    return { blocked: true, reason: check.reason };
  }
  
  // Proceed with send
  await provider.sendMessage(recipient, text);
}
```

---

## SAFE_SEND Use Cases

### Development Testing

**Default State:** `SAFE_SEND=true` (enabled)

**Current Behavior:**
- Prevents accidental messages to real customers during development
- Only test numbers in allowlist receive messages
- Failed sends logged but don't throw errors

### Production

**Default State:** `SAFE_SEND=false` (disabled)

**Current Behavior:**
- All customers can receive messages
- No allowlist checking

### Production Testing

**Manual Override:** Set `SAFE_SEND=true` in production

**Current Behavior:**
- Enables allowlist checking in production
- Only allowlisted numbers receive messages
- Useful for canary deployments or limited rollouts

---

## Configuration Variables Summary

| Variable | Type | Default | Purpose |
|----------|------|---------|---------|
| `SAFE_SEND` | boolean string | `true` (dev), `false` (prod) | Enable/disable guard |
| `WHATSAPP_RECIPIENT_ALLOWLIST` | comma-separated phones | `''` (empty) | Allowed recipients |
| `TEST_WHATSAPP_TO` | phone number | `''` (empty) | Auto-added to allowlist |

---

## Phone Number Normalization

**Code Pattern:** All phone numbers normalized to digits only

**Examples:**
- `+972501234567` → `972501234567`
- `+1-555-123-4567` → `15551234567`
- `972 50 123 4567` → `972501234567`

**Current Behavior:** Only digits compared. Format doesn't matter.

