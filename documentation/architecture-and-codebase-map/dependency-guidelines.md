# Architecture & Codebase Map — Dependency Guidelines

**Last Updated:** January 2, 2026

---

## Dependency Flow Rules

The architecture enforces unidirectional dependency flow from upper layers to lower layers:

```
Routes → Controllers → Services → Models/Providers → Infrastructure
                ↓          ↓            ↓                   ↓
              Utils      Utils        Utils              Config
```

**Rule:** Upper layers may depend on lower layers. Lower layers must NOT depend on upper layers.

---

## What Each Layer May Import

### Routes (`src/routes/`)

**May Import:**
- Controllers
- Middleware
- Express

**May NOT Import:**
- Services (bypass controllers)
- Models (bypass controllers)

**Example:**
```javascript
// ✅ Correct
import { handleWebhook } from '../controllers/whatsapp.controller.js';
import { agentAuth } from '../middleware/agentAuth.js';

router.post('/webhook', handleWebhook);
router.get('/conversations', agentAuth, getConversations);
```

```javascript
// ❌ Wrong
import { handleIncomingTextMessage } from '../services/conversation.service.js';

router.post('/webhook', async (req, res) => {
  // Business logic in route — should be in controller
  await handleIncomingTextMessage(...);
});
```

---

### Controllers (`src/controllers/`)

**May Import:**
- Services
- Models (for simple queries only, not complex logic)
- Config
- Utils
- Providers (rare, usually via services)

**May NOT Import:**
- Other controllers
- Routes
- Middleware (applied via routes, not imported)

**Example:**
```javascript
// ✅ Correct
import { handleIncomingTextMessage } from '../services/conversation.service.js';
import messagingProvider from '../config/whatsapp.js';

export async function handleWebhook(req, res) {
  const messages = messagingProvider.parseWebhook(req.body);
  await handleIncomingTextMessage(messages[0]);
  res.status(200).json({ success: true });
}
```

```javascript
// ❌ Wrong
import { verifyWebhook } from './whatsapp.controller.js';

export async function someOtherController(req, res) {
  // Controllers calling other controllers
  await verifyWebhook(req, res);
}
```

---

### Services (`src/services/`)

**May Import:**
- Models
- Other services
- Providers
- Integrations
- Utils
- Config
- Infrastructure (queue, events)
- Constants

**May NOT Import:**
- Controllers
- Routes
- Middleware
- Anything HTTP-specific (req, res)

**Example:**
```javascript
// ✅ Correct
import User from '../models/User.js';
import Session from '../models/Session.js';
import { fetchVehicleByPlate } from './vehicle.service.js';
import { notifyNewPartRequest } from './notification.service.js';
import messagingProvider from '../config/whatsapp.js';
import { getMessage } from '../i18n/index.js';
import { isValidIsraeliPlate } from '../utils/licensePlate.js';

export async function handleIncomingTextMessage({ from, text }) {
  const user = await User.findOrCreateByPhone(from);
  // ... business logic
}
```

```javascript
// ❌ Wrong
import { handleWebhook } from '../controllers/whatsapp.controller.js';

export async function someService(data) {
  // Services should not call controllers
  await handleWebhook(data);
}
```

---

### Models (`src/models/`)

**May Import:**
- Other models (for references)
- Utils (for validation, normalization)
- Mongoose

**May NOT Import:**
- Services
- Controllers
- Providers
- Config (with exceptions for MongoDB connection)

**Example:**
```javascript
// ✅ Correct
import mongoose from 'mongoose';
import { normalizePlate } from '../utils/licensePlate.js';

const userSchema = new mongoose.Schema({ ... });

userSchema.methods.upsertVehicle = function({ plate, ... }) {
  const normalizedPlate = normalizePlate(plate);
  // ... data manipulation only
};
```

```javascript
// ❌ Wrong
import { fetchVehicleByPlate } from '../services/vehicle.service.js';

userSchema.methods.addVehicle = async function(plate) {
  // Business logic and external API calls in model
  const vehicleData = await fetchVehicleByPlate(plate);
  this.vehicles.push(vehicleData);
};
```

---

### Providers (`src/providers/`)

**May Import:**
- Config
- Utils
- External SDK libraries (Twilio, axios)

**May NOT Import:**
- Services
- Controllers
- Models

**Example:**
```javascript
// ✅ Correct
import twilio from 'twilio';
import config from '../config/env.js';
import { formatUrlForWhatsapp } from '../utils/formatUrlForWhatsapp.js';

export class TwilioProvider extends MessagingProvider {
  async sendTextMessage(to, messageKey, params, language) {
    // Provider-specific implementation
  }
}
```

```javascript
// ❌ Wrong
import User from '../models/User.js';

export class TwilioProvider extends MessagingProvider {
  async sendTextMessage(to, messageKey, params, language) {
    // Provider should not access database
    const user = await User.findOne({ phone: to });
  }
}
```

---

### Utils (`src/utils/`)

**May Import:**
- Other utils
- External libraries (dayjs, uuid, etc.)

**May NOT Import:**
- Services
- Controllers
- Models
- Providers
- Config (with rare exceptions)

**Example:**
```javascript
// ✅ Correct
import dayjs from 'dayjs';

export function formatDate(date) {
  return dayjs(date).format('YYYY-MM-DD');
}
```

```javascript
// ❌ Wrong
import User from '../models/User.js';

export async function getUserVehicles(phone) {
  // Utils should not access database
  const user = await User.findOne({ phone });
  return user.vehicles;
}
```

---

### Config (`src/config/`)

**May Import:**
- Environment variables (process.env)
- Validation libraries (envalid)
- Providers (for singleton creation)
- External libraries

**May NOT Import:**
- Services
- Controllers
- Models

**Example:**
```javascript
// ✅ Correct
import { cleanEnv, str } from 'envalid';
import { MetaProvider } from '../providers/MetaProvider.js';
import { TwilioProvider } from '../providers/TwilioProvider.js';

const env = cleanEnv(process.env, { ... });

const messagingProvider = env.MESSAGING_PROVIDER === 'twilio' 
  ? new TwilioProvider() 
  : new MetaProvider();

export default messagingProvider;
```

```javascript
// ❌ Wrong
import { handleIncomingTextMessage } from '../services/conversation.service.js';

// Config should not depend on services
export const config = {
  handler: handleIncomingTextMessage
};
```

---

### Middleware (`src/middleware/`)

**May Import:**
- Models (for auth lookups)
- Config
- Utils (JWT, etc.)

**May NOT Import:**
- Services (usually)
- Controllers
- Routes

**Example:**
```javascript
// ✅ Correct
import Agent from '../models/Agent.js';
import { verifyToken } from '../utils/jwt.js';

export async function agentAuth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  const payload = verifyToken(token);
  const agent = await Agent.findById(payload.agentId);
  
  if (!agent) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  
  req.agent = agent;
  next();
}
```

---

## Infrastructure Layer Imports

### Queue (`src/infrastructure/queue/`)

**May Import:**
- Services (for job handlers)
- Models
- Providers
- Integrations
- Config
- Utils

**Pattern:** Worker imports service functions to execute jobs

### Events (`src/infrastructure/events/`)

**May Import:**
- Services (for event handlers)
- Models
- Config

**Pattern:** Subscriber imports services to handle events

### Redis (`src/infrastructure/redis/`)

**May Import:**
- Config only

---

## Cross-Service Dependencies

**Services may call other services:**

```javascript
// conversation.service.js
import { fetchVehicleByPlate } from './vehicle.service.js';
import { notifyNewPartRequest } from './notification.service.js';

export async function handleAwaitingPlateState(...) {
  const vehicleResult = await fetchVehicleByPlate(plate);
  // ...
  await notifyNewPartRequest(partRequest);
}
```

**Rule:** Keep service dependencies shallow. Avoid deep chains.

**Warning:** Circular dependencies between services are possible but should be avoided.

---

## Common Violations Found

### Controller Bypassing Service Layer

**Pattern:**
```javascript
// ❌ Controller with business logic
export async function someController(req, res) {
  const user = await User.findOne({ phone: req.body.phone });
  
  if (!user) {
    user = await User.create({ phone: req.body.phone });
  }
  
  // Complex state machine logic...
  if (user.state === 'awaiting_plate') {
    // ... many lines of logic
  }
  
  res.json({ success: true });
}
```

**Should Be:**
```javascript
// ✅ Controller delegates to service
export async function someController(req, res) {
  const result = await handleUserRequest(req.body);
  res.json(result);
}

// In service:
export async function handleUserRequest(data) {
  const user = await User.findOrCreateByPhone(data.phone);
  // ... business logic
}
```

---

### Service Depending on HTTP Context

**Pattern:**
```javascript
// ❌ Service function signature includes req/res
export async function handleMessage(req, res) {
  const body = req.body;
  // ... logic
  res.status(200).json({ success: true });
}
```

**Should Be:**
```javascript
// ✅ Service takes data, returns result
export async function handleMessage(messageData) {
  // ... logic
  return { success: true, data: result };
}

// Controller handles HTTP:
export async function controller(req, res) {
  const result = await handleMessage(req.body);
  res.status(200).json(result);
}
```

---

### Model with Business Logic

**Pattern:**
```javascript
// ❌ Model method calling external APIs
userSchema.methods.lookupVehicle = async function(plate) {
  const response = await fetch(`${GOV_API_URL}/vehicles/${plate}`);
  const data = await response.json();
  this.vehicles.push(data);
  await this.save();
};
```

**Should Be:**
```javascript
// ✅ Model method only manipulates data
userSchema.methods.addVehicle = function(vehicleData) {
  this.vehicles.push(vehicleData);
};

// Service handles external calls:
export async function addUserVehicle(user, plate) {
  const vehicleData = await fetchVehicleByPlate(plate);
  user.addVehicle(vehicleData);
  await user.save();
}
```

---

## Import Path Conventions

**Relative imports used throughout:**
```javascript
import User from '../models/User.js';
import { handleIncomingTextMessage } from '../services/conversation.service.js';
```

**File extensions required:** `.js` extension must be included (ES modules)

**No path aliases:** No `@/` or similar shortcuts configured

---

## Singleton Pattern for Config

**Messaging provider selected at startup:**
```javascript
// config/whatsapp.js
const messagingProvider = env.MESSAGING_PROVIDER === 'twilio'
  ? new TwilioProvider()
  : new MetaProvider();

export default messagingProvider;
```

**Imported as singleton everywhere:**
```javascript
import messagingProvider from '../config/whatsapp.js';

// Always same instance
await messagingProvider.sendTextMessage(...);
```

---

## External Dependencies

**Key dependencies from `package.json`:**

### Core
- `express` — Web framework
- `mongoose` — MongoDB ODM
- `ioredis` — Redis client

### Infrastructure
- `bullmq` — Queue and worker
- `socket.io` — Real-time communication

### External Services
- `twilio` — Twilio WhatsApp API
- `axios` — HTTP client (for Meta, n8n)

### Utilities
- `dayjs` — Date manipulation
- `jsonwebtoken` — JWT auth
- `bcrypt` — Password hashing
- `uuid` — ID generation
- `nodemailer` — Email sending
- `exceljs` — Excel report generation

### Validation & Config
- `envalid` — Environment validation
- `dotenv` — Environment loading

### Testing
- Node.js built-in test runner (no Jest/Mocha)
- `supertest` — HTTP testing
- `testcontainers` — MongoDB containers for tests

---

## Dependency Injection Pattern

**Not used systematically.** Dependencies typically imported directly:

```javascript
// Typical pattern:
import messagingProvider from '../config/whatsapp.js';

export async function sendMessage(to, text) {
  await messagingProvider.sendTextMessage(to, text);
}
```

**Exception:** Some services accept optional messenger parameter for testing:
```javascript
export async function handleIncomingTextMessage(
  data, 
  options = { messenger: defaultMessenger }
) {
  // ...
  await options.messenger.sendText({ ... });
}
```

**Pattern allows test doubles but not enforced universally.**

