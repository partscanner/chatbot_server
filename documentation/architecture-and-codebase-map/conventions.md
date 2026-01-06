# Architecture & Codebase Map — Conventions

**Last Updated:** January 2, 2026

---

## Naming Conventions

### File Names

**Pattern:** Descriptive, lowercase with dots for qualification

**Controllers:** `[domain].[entity].controller.js`
- `whatsapp.controller.js`
- `agent.controller.js`
- `admin.partRequests.controller.js`

**Routes:** `[domain].[entity].routes.js`
- `whatsapp.routes.js`
- `agent.routes.js`
- `human.reply.routes.js`

**Services:** `[domain].[entity].service.js`
- `conversation.service.js`
- `human.handoff.service.js`
- `notification.service.js`
- `studio.conversation.service.js`

**Models:** `[Entity].js` (PascalCase)
- `User.js`
- `Session.js`
- `Conversation.js`
- `ConversationMessage.js`

**Providers:** `[Provider]Provider.js`
- `MessagingProvider.js`
- `MetaProvider.js`
- `TwilioProvider.js`

**Utils:** `[function].js` (camelCase or descriptive)
- `licensePlate.js`
- `jwt.js`
- `formatN8nResults.js`
- `webhookParser.js`

**Middleware:** `[name]Auth.js` or `[name].js`
- `adminAuth.js`
- `agentAuth.js`
- `studioAuth.js`
- `rateLimit.ts`

**Config:** `[name].js`
- `env.js`
- `runtimeEnv.js`
- `whatsapp.js`

---

## Function Naming

### Exported Functions

**Services:** Verb-noun, describes action
```javascript
export async function handleIncomingTextMessage(...)
export async function createHandoffConversation(...)
export async function fetchVehicleByPlate(...)
export async function notifyNewPartRequest(...)
```

**Controllers:** HTTP action, sometimes with entity
```javascript
export async function verifyWebhook(req, res)
export async function handleWebhook(req, res)
export async function getConversations(req, res)
export async function sendMessage(req, res)
export async function login(req, res)
```

**Utils:** Verb-noun or descriptive
```javascript
export function isValidIsraeliPlate(text)
export function normalizePlate(plate)
export function generateRequestId()
export function parseWebhookPayload(body)
```

### Internal Functions

**Prefixed with action verb:**
```javascript
async function getOrCreateSession(user)
async function saveInboundMessage(...)
function isSessionExpired(session)
```

**State handlers (services):** `handle[State]` or `handle[State]State`
```javascript
async function handleAwaitingPlateState(...)
async function handleAwaitingVehicleChoice(...)
async function handleIdle(...)
```

---

## Variable Naming

**camelCase for all variables:**
```javascript
const user = await User.findOne(...);
const session = await Session.create(...);
const messageBody = req.body.text;
const partDescription = session.partDescription;
```

**PascalCase for models and classes:**
```javascript
import User from '../models/User.js';
import Session from '../models/Session.js';
import { MetaProvider } from '../providers/MetaProvider.js';
```

**UPPER_SNAKE_CASE for constants:**
```javascript
export const STATE_AWAITING_PLATE = 'AWAITING_PLATE';
export const STATE_AWAITING_VEHICLE_CHOICE = 'AWAITING_VEHICLE_CHOICE';
export const SESSION_TTL_MINUTES = 30;
```

---

## Module Exports

### ES Modules
**All code uses ES module syntax:**
```javascript
import express from 'express';
import User from '../models/User.js';
export async function handleWebhook(req, res) { ... }
export default router;
```

**No CommonJS:** No `require()` or `module.exports`

### Export Patterns

**Named exports (preferred for services, controllers, utils):**
```javascript
export async function createHandoffConversation(...) { ... }
export async function handleHumanModeMessage(...) { ... }
```

**Default export (used for routes, models, singletons):**
```javascript
// Routes
const router = express.Router();
// ... route definitions
export default router;

// Models
const User = mongoose.model('User', userSchema);
export default User;

// Config singletons
const messagingProvider = /* ... */;
export default messagingProvider;
```

**Mixed (rare):**
```javascript
// conversation.service.js
export async function handleIncomingTextMessage(...) { ... }
export const defaultMessenger = { ... };
```

---

## Code Structure Patterns

### Controllers

**Standard structure:**
```javascript
import dependency from 'path';
import { serviceFunction } from '../services/service.js';

export async function controllerFunction(req, res) {
  try {
    // 1. Extract and validate input
    const { field } = req.body;
    
    if (!field) {
      return res.status(400).json({ error: 'Field required' });
    }
    
    // 2. Call service
    const result = await serviceFunction(field);
    
    // 3. Return response
    return res.status(200).json(result);
    
  } catch (error) {
    console.error('❌ Error in controllerFunction:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
```

### Services

**Standard structure:**
```javascript
import Model from '../models/Model.js';
import { helperFunction } from '../utils/helper.js';

export async function serviceFunction(input) {
  // 1. Validate business rules
  if (!validateInput(input)) {
    throw new Error('Invalid input');
  }
  
  // 2. Perform operations
  const entity = await Model.findOne({ field: input });
  
  // 3. Transform/process
  const result = processEntity(entity);
  
  // 4. Persist changes
  await entity.save();
  
  // 5. Return result
  return result;
}
```

### Models

**Standard structure:**
```javascript
import mongoose from 'mongoose';

const modelSchema = new mongoose.Schema({
  field: { type: String, required: true },
  // ... fields
}, { timestamps: true });

// Indexes
modelSchema.index({ field: 1 });

// Instance methods
modelSchema.methods.doSomething = function() {
  // ... method logic
};

// Static methods
modelSchema.statics.findBySomething = async function(value) {
  return this.findOne({ field: value });
};

// Hooks
modelSchema.pre('save', function(next) {
  // ... pre-save logic
  next();
});

const Model = mongoose.model('Model', modelSchema);
export default Model;
```

---

## Logging Conventions

### Console Logging Pattern

**Consistent emoji prefixes for log types:**

**Success/Progress:**
```javascript
console.log('✅ Valid plate received:', plate);
console.log('📝 Creating new user:', phone);
console.log('🚗 Vehicle lookup successful');
console.log('🔄 Updating existing vehicle');
console.log('➕ Adding new vehicle');
```

**Warnings:**
```javascript
console.warn('⚠️  Webhook verification not handled');
console.warn('⚠️  Cannot upsert vehicle without plate');
```

**Errors:**
```javascript
console.error('❌ Error saving message:', error);
console.error('❌ Error in findOrCreateByPhone:', error);
```

**State/Lifecycle:**
```javascript
console.log('⏰ Session expired for user');
console.log('🔒 Closing session');
console.log('💬 Processing text message');
```

**Pattern Observed:** Emoji indicates log type at a glance, making logs scannable

### Error Logging

**Always log with context:**
```javascript
try {
  await operation();
} catch (error) {
  console.error('❌ Error in specificOperation:', error);
  throw error; // or handle
}
```

**Include relevant identifiers:**
```javascript
console.log(`📝 Creating new session for user ${user.phone}`);
console.log(`🚗 User has saved vehicle ${user.lastUsedVehiclePlate}`);
```

---

## Async/Await Convention

**Prefer async/await over promises:**
```javascript
// Preferred
async function fetchData() {
  const result = await Model.findOne({ ... });
  return result;
}

// Avoid
function fetchData() {
  return Model.findOne({ ... })
    .then(result => result)
    .catch(error => { ... });
}
```

**All database operations use async/await**

---

## Error Handling Conventions

### Controllers
**Catch all errors, return HTTP status:**
```javascript
try {
  // ... logic
} catch (error) {
  console.error('❌ Error:', error);
  return res.status(500).json({ error: 'Internal server error' });
}
```

### Services
**Throw errors, let caller handle:**
```javascript
if (!input) {
  throw new Error('Input required');
}
```

**Or return result objects:**
```javascript
return { success: false, error: 'Validation failed' };
```

**Pattern varies by service** (no strict convention)

---

## Import Order (Observed Pattern)

**Typical order in service files:**
1. Models
2. Other services
3. Utils
4. Config
5. Constants

**Example:**
```javascript
import User from '../models/User.js';
import Session from '../models/Session.js';
import { fetchVehicleByPlate } from './vehicle.service.js';
import { isValidIsraeliPlate } from '../utils/licensePlate.js';
import messagingProvider from '../config/whatsapp.js';
import { STATE_AWAITING_PLATE } from './conversation.states.js';
```

---

## Route Mounting Convention

**Routes mounted in `app.js` with base path:**
```javascript
app.use('/whatsapp', whatsappRoutes);
app.use('/webhooks/twilio/whatsapp', whatsappRoutes); // Alias
app.use('/studio', studioRoutes);
app.use('/agent', agentRoutes);
app.use('/auth', authRoutes);
app.use('/admin/part-requests', adminAuth, adminPartRequestsRoutes);
```

**Pattern:** Base path in `app.js`, specific paths in route files

---

## Request ID Convention

**Request IDs generated and tracked:**
```javascript
import { generateRequestId } from '../utils/requestId.js';

const requestId = generateRequestId();
console.log(`[${requestId}] Processing message`);
```

**Used for:** Tracking requests through logs (not consistently applied everywhere)

---

## Configuration Access

**Environment variables accessed via config modules:**
```javascript
import config from '../config/env.js';
import runtimeEnv from '../config/runtimeEnv.js';

const apiUrl = config.GOV_API_URL;
const appEnv = runtimeEnv.appEnv; // 'development' | 'production'
```

**Direct `process.env` access avoided** (except in config files)

---

## Comment Conventions

**JSDoc-style for public functions:**
```javascript
/**
 * Handles incoming text message from WhatsApp.
 * 
 * @param {Object} params - Message parameters
 * @param {string} params.from - Sender phone number
 * @param {string} params.text - Message text
 * @returns {Promise<Object>} Processing result
 */
export async function handleIncomingTextMessage({ from, text }) {
  // ...
}
```

**Inline comments for complex logic:**
```javascript
// Check if user has saved vehicles
const hasLastVehicle = user.lastUsedVehiclePlate && 
                      user.vehicles && 
                      user.vehicles.find(v => v.plate === user.lastUsedVehiclePlate);
```

**Not consistent across all files**

---

## Testing Conventions

**Test file naming:** `[name].test.js`

**Test location:** `src/__tests__/`

**Test framework:** Node.js built-in test runner

**Pattern:**
```javascript
import { test } from 'node:test';
import assert from 'node:assert';

test('should do something', async () => {
  const result = await functionUnderTest();
  assert.strictEqual(result, expected);
});
```

---

## Notes on Inconsistencies

- **Error handling:** No single pattern (some services throw, some return error objects)
- **Logging:** Emoji prefixes used consistently but not documented formally
- **Comments:** JSDoc present but not universal
- **Request IDs:** Generated but not consistently passed through all calls
- **TypeScript:** Mixed codebase, no clear rule on when to use `.ts` vs `.js`

