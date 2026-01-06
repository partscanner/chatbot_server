# WhatsApp Providers — Provider Abstraction

---

## MessagingProvider Base Class

File: `src/providers/MessagingProvider.js`. Abstract base class defining common interface for all messaging providers.

All methods throw "must be implemented by subclasses" error. Implementations must override all methods.

---

## Abstract Methods

**`verifyWebhook(req, res)`:**
- Handles provider-specific webhook verification
- Returns `true` if verification handled, `false` otherwise
- For Meta: validates `hub.mode`, `hub.verify_token`, `hub.challenge`
- For Twilio: validates HMAC-SHA256 signature (TODO)

**`parseWebhook(body)`:**
- Converts provider-specific payload to normalized format
- Returns array of message objects
- Normalized fields: `messageId`, `from`, `timestamp`, `text`, `type`
- Optional fields: `imageId`, `caption`, `mimeType`, `originalButtonId`, `originalButtonTitle`

**`sendTextMessage(recipientPhone, messageKey, params, language)`:**
- Sends localized text message using i18n system
- Returns `{ success, messageId?, data?, error? }`
- Resolves message text from `messageKey` using specified language

**`sendVehicleChoiceMessage(options)`:**
- Sends vehicle choice prompt (interactive or text-based)
- Options: `to`, `lang`, `detailsBlock`
- Meta: interactive buttons, Twilio: text instructions
- Returns `{ success, messageId?, data?, bodyText?, error? }`

**`markMessageAsRead(messageId)`:**
- Sends read receipt if supported by provider
- Returns `{ success }` (always true even if unsupported)
- Meta: supported, Twilio: no-op

**`getProviderName()`:**
- Returns provider name string for logging
- Examples: `'Meta'`, `'Twilio'`

---

## Normalized Message Format

All providers parse webhooks to consistent format:

```
{
  messageId: string,    // Provider's unique identifier
  from: string,         // Sender phone (E.164, no prefix)
  timestamp: string,    // Unix timestamp or ISO string
  text: string,         // Message text content
  type: string,         // 'text', 'image', 'interactive', etc.
  // Optional based on type:
  imageId: string,
  caption: string,
  mimeType: string,
  originalButtonId: string,
  originalButtonTitle: string
}
```

Type values: `'text'`, `'image'`, `'interactive'`, `'unknown'`.

---

## Provider Factory

File: `src/config/whatsapp.js`. Function `getMessagingProvider()` creates and caches provider instances.

Singleton pattern: one instance per provider type. Function checks `config.messagingProvider` value (`'meta'` or `'twilio'`) and returns corresponding singleton.

Throws error for unknown provider names.

---

## Usage Pattern

Controllers and services import default export from `src/config/whatsapp.js`:

```
import messagingProvider from '../config/whatsapp.js';
```

Call methods directly on provider instance. Provider-specific behavior handled automatically based on configuration.

---

## Code Locations

- `src/providers/MessagingProvider.js` — Base class (131 lines)
- `src/providers/MetaProvider.js` — Meta implementation
- `src/providers/TwilioProvider.js` — Twilio implementation
- `src/config/whatsapp.js` — Provider factory (60 lines)

