# Architecture & Codebase Map — Overview

**Last Updated:** January 2, 2026

---

## What This Covers

**Codebase organization:** Folder structure, layered architecture, coding conventions, dependency guidelines.

---

## Quick Guidance: Where Does Code Go?

### Adding a New API Endpoint
1. Define route in `src/routes/*.routes.js`
2. Implement handler in `src/controllers/*.controller.js`
3. Add business logic in `src/services/*.service.js`
4. Access data via `src/models/*.js`

### Adding a New External Integration
1. Create client in `src/integrations/[service-name]/`
2. Use from service layer only (not controllers directly)

### Adding Background Job Logic
1. Define queue in `src/infrastructure/queue/`
2. Implement worker logic in same folder
3. Publish jobs from services

### Adding Helper Functions
1. Domain-specific helpers → `src/services/`
2. Generic utilities → `src/utils/`
3. Configuration → `src/config/`

### Adding Database Model
1. Create schema in `src/models/`
2. Use Mongoose for all MongoDB operations

### Adding Middleware
1. Authentication/authorization → `src/middleware/`
2. Apply in `src/app.js` or specific route files

---

## What This Topic Covers

**Included:**
- Folder structure and responsibilities
- Layer separation (routes/controllers/services/models/etc.)
- Naming and code conventions
- Dependency flow patterns

**Not Included:**
- Runtime behavior (see Topic 3)
- Environment setup (see Topic 4)
- Specific feature documentation (see feature-specific topics)

---

## Repository Top-Level Structure

```
chatbot_partScanner/
├── src/              # All application code
├── scripts/          # Operational and testing scripts
├── test-scripts/     # Manual end-to-end test scripts
├── documentation/    # Official documentation (this folder)
├── reports/          # Generated report output (only on local)
├── index.js          # Entry point (delegates to src/server.js)
├── package.json      # Dependencies and npm scripts
└── tsconfig.json     # TypeScript config (mixed JS/TS codebase)
```

**Entry Point:** `index.js` → imports and runs `src/server.js`

---

## Core Principle: Separation of Concerns

The codebase follows a layered architecture where each layer has a specific responsibility:

**Routes** → define HTTP endpoints and bind controllers  
**Controllers** → handle HTTP request/response, validate input  
**Services** → implement business logic, orchestrate operations  
**Models** → define database schemas and data access  
**Providers** → abstract external services (messaging, APIs)  
**Utils** → generic helper functions  
**Config** → environment and configuration loading

Each layer should only depend on layers below it, not above.

---

## Mixed JavaScript/TypeScript

The codebase is primarily **JavaScript (ES modules)** with some **TypeScript** files.

**JS files (`.js`):**
- Most application code
- All models, services, controllers, routes
- Uses ES module syntax (`import`/`export`)

**TS files (`.ts`):**
- Database connection (`src/db/conn.ts`)
- Rate limiting middleware (`src/middleware/rateLimit.ts`)
- Report models (`src/reports/models/*.ts`)
- Date utilities (`src/utils/dates.ts`)

**Build:** No build step. Node.js runs `.js` files directly. TypeScript files transpiled at runtime or run via `ts-node` equivalent.

**Node Version:** Requires Node.js 18+

---

## Navigation Tips

### By Feature
- **Bot conversation** → `src/services/conversation.service.js` + `studio.conversation.service.js`
- **Human handoff** → `src/services/human.handoff.service.js`
- **Agent dashboard API** → `src/controllers/agent.controller.js` + `src/routes/agent.routes.js`
- **Webhooks** → `src/controllers/whatsapp.controller.js` + `studio.controller.js`
- **Background jobs** → `src/infrastructure/queue/`

### By Concern
- **Authentication** → `src/middleware/` (adminAuth, agentAuth, studioAuth)
- **Database models** → `src/models/`
- **External APIs** → `src/integrations/` + `src/services/vehicle.service.js`
- **Message sending** → `src/providers/` + `src/services/outbound.message.service.js`
- **Real-time updates** → `src/services/socket.service.js`

### By Layer
- **API surface** → `src/routes/` + `src/controllers/`
- **Business logic** → `src/services/`
- **Data access** → `src/models/`
- **Infrastructure** → `src/infrastructure/` + `src/config/`

---

## Files Outside `src/`

### `scripts/`
Operational scripts run manually or via npm scripts:
- Environment validation (`env-verify.js`, `env-doctor.js`)
- Smoke tests (`smoke-*.js`)
- Reporting (`generate-report.js`)
- i18n management (`i18n-dict.js`, `i18n-cache-promote.js`)
- Data fixes (`backfill-workflow-status.js`, `fix-conversation-unread.js`)

**Not part of application runtime.** Run separately via `node scripts/[name].js`

### `test-scripts/`
Manual end-to-end test scripts:
- `send-test-message.js` — Send test WhatsApp message
- `simulate-webhook.js` — Simulate webhook payload
- `test-phase*.js` — Test queue/worker phases

**Not automated tests.** Run manually for testing.

### `docs/`
Historical documentation from development phases:
- Environment audit trails
- Feature investigation notes
- Phase summaries

**Not maintained.** Use `documentation/` instead.

---

## Next Steps

- **Folder Structure** — Detailed breakdown of `src/` organization
- **Layers & Responsibilities** — How routes/controllers/services/models interact
- **Conventions** — Naming patterns and code style
- **Dependency Guidelines** — Import rules and architecture boundaries

