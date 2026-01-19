# Topic 1 Documentation Summary

**Topic:** Project Overview  
**Date Completed:** January 2, 2026  
**Author:** Documentation Phase — Initial Setup

---

## Files Created

### 1. `/documentation/index.md`
**Purpose:** Documentation home page and table of contents  
**Contents:**
- Introduction to the documentation set
- All 17 documentation topics listed (titles only)
- Getting started guide for new developers
- Documentation principles and status

### 2. `/documentation/project-overview/project-overview.md`
**Purpose:** System overview and orientation for new developers  
**Contents:**
- What the backend is and what problem it solves
- High-level system architecture diagram (ASCII)
- Component relationships (User → Provider → Backend → Agent Panel → External Services)
- Bot vs Human flow explanation (conceptual level)
- Key design principles:
  - Separation of concerns (Routes → Controllers → Services → Providers → Models)
  - Provider abstraction (Meta/Twilio unified interface)
  - Async processing (BullMQ + Redis queue)
  - Safety-first (APP_ENV guards, SAFE_SEND, runtime validation)
- Clear statement of what this document does NOT cover

---

## What Was Documented

### Backend Purpose
- WhatsApp chatbot for automotive parts searching in Israel
- Collects vehicle information via license plate lookup
- Guides users through structured conversation
- Hands off to human agents when needed
- Provides real-time dashboard for agents

### System Components
1. **WhatsApp Users** — Send/receive messages via WhatsApp
2. **Messaging Providers** — Twilio or Meta WhatsApp Cloud API (abstracted)
3. **This Backend** — Node.js/Express server with MongoDB
4. **Agent Dashboard** — Separate frontend (Socket.IO real-time connection)
5. **External Services:**
   - Government API (`data.gov.il`) — Vehicle lookups by plate
   - n8n workflows — Automated parts search (Amazon, eBay)

### Two Operating Modes
1. **Bot Mode** (`User.mode = 'bot'`)
   - Automated state machine
   - Collects: license plate → vehicle details → part description
   - States: `awaiting_plate`, `awaiting_vehicle_choice`, `awaiting_part_for_saved_car`

2. **Human Mode** (`User.mode = 'human'`)
   - After part description collected
   - Creates `Conversation` record
   - All messages routed to agent dashboard
   - Agent responds manually

### Design Principles Documented
1. **Separation of Concerns** — Clear layered architecture
2. **Provider Abstraction** — `MessagingProvider` interface unifies Twilio and Meta APIs
3. **Async Where Needed** — BullMQ queue for long-running operations (n8n search takes 60-120s)
4. **Safety-First:**
   - `APP_ENV` enforcement (development/production split)
   - Database naming validation (must end with `_dev` or `_prod`)
   - CORS localhost check in production
   - SAFE_SEND mode (allowlist in development)
   - Fail-fast configuration validation

---

## Key Code References Used

### Configuration & Environment
- `src/config/runtimeEnv.js` — Environment validation, APP_ENV guards, SAFE_SEND logic
- `src/config/env.js` — Legacy config (referenced but not primary)
- `src/config/whatsapp.js` — Provider selection

### Application Entry Points
- `src/server.js` — Server startup, MongoDB connection, Socket.IO initialization
- `src/app.js` — Express app setup, route mounting, health endpoints

### Messaging & Providers
- `src/providers/MessagingProvider.js` — Abstract base class for provider abstraction
- `src/providers/MetaProvider.js` — Meta WhatsApp Cloud API implementation (inferred)
- `src/providers/TwilioProvider.js` — Twilio WhatsApp API implementation (inferred)
- `src/controllers/whatsapp.controller.js` — Webhook verification and message handling

### Conversation Flow
- `src/services/conversation.service.js` — Main conversation state machine (not deeply documented yet)
- `src/services/studio.conversation.service.js` — Studio-specific conversation handling
- `src/services/human.handoff.service.js` — Human mode message routing and handoff creation

### Infrastructure
- `src/infrastructure/queue/autoLinksQueue.js` — BullMQ queue for async auto-links
- `src/infrastructure/queue/worker.js` — Background worker process
- `src/infrastructure/queue/workerProcessor.js` — 9-step job processing pipeline
- `src/infrastructure/events/subscriber.js` — Redis Pub/Sub for domain events

### Data Models
- `src/models/User.js` — User schema (mode, state, language, vehicle data)
- `src/models/Conversation.js` — Agent conversation schema
- `src/models/ConversationMessage.js` — Individual messages in conversations
- (Other models referenced but not detailed in this overview)

---

## Assumptions Made

### 1. Agent Dashboard is External
**Assumption:** The "Agent Panel" or "Agent Dashboard" is a separate frontend application (not part of this repository).  
**Evidence:** 
- Socket.IO is initialized for real-time updates
- CORS configuration allows external origins
- No frontend code found in this repository

**Certainty:** High (based on architecture and CORS setup)

### 2. Primary Messaging Provider is Meta
**Assumption:** Meta WhatsApp Cloud API is the primary provider in production.  
**Evidence:**
- Configuration defaults to `MESSAGING_PROVIDER=meta`
- More extensive Meta-specific configuration in `runtimeEnv.js`

**Certainty:** Medium (could be either, but Meta seems primary)

### 3. n8n Integration is Optional
**Assumption:** The n8n parts search is an enhancement, not core to basic operation.  
**Evidence:**
- Feature flags: `N8N_ENABLED_DEV` / `N8N_ENABLED_PROD` default to false
- System works without n8n (handoff still succeeds)
- Documentation calls this "pre-handoff integration" (enhancement)

**Certainty:** High (feature-flagged and optional)

### 4. Queue/Worker is for Auto-Links Only
**Assumption:** The BullMQ queue + worker infrastructure is specifically for automated part link delivery, not general-purpose background jobs.  
**Evidence:**
- Queue name: `'auto-links'`
- Job type: `AutoLinksJobPayload`
- Feature flag: `AUTO_LINKS_ASYNC_ENABLED_*`

**Certainty:** High (very specific naming and purpose)

### 5. Israeli Market Focus
**Assumption:** This system is built specifically for the Israeli market.  
**Evidence:**
- Uses Israel government API for vehicle lookups
- License plate validation assumes Israeli format
- Localization: Hebrew (`he`) and English (`en`)
- Default language is Hebrew

**Certainty:** Very high (explicit in code)

---

## Uncertainties Found

### 1. Studio vs Standard Webhook
**Question:** Why are there two webhook endpoints?
- `/whatsapp/webhook` — Standard webhook (Meta/Twilio direct)
- `/studio/bot-webhook` — Studio-specific webhook (Twilio Studio)

**Investigation Needed:** Topic 6 (Webhook Processing) should clarify the difference and when each is used.

### 2. Session vs User State
**Question:** Are `Session` and `User` both used for state tracking?  
**Evidence:** Both models exist, both have state/mode fields.

**Investigation Needed:** Topic 4 (User & Session Model) should clarify the relationship.

### 3. Auto-Links Async vs Sync
**Question:** What exactly are "auto-links"?  
**Evidence:** Extensive queue infrastructure exists for async delivery, but the term "auto-links" is not explicitly defined.

**Best Guess:** Links to vehicle/part resources sent to customer before or during handoff.

**Investigation Needed:** Topic 3 (Human Handoff) or Topic 13 (Queue & Worker) should clarify.

### 4. Report Generation System
**Question:** What reports does the system generate?  
**Evidence:** 
- `scripts/generate-report.js` exists
- Admin reports routes exist
- SMTP configuration present

**Investigation Needed:** Topic 17 (Reports & Background Jobs) should document this.

---

## Next Steps

### For Documentation Phase:
1. **Topic 2:** Bot Conversation Flow — Deep dive into state machine, all states, transitions, validation logic
2. **Topic 3:** Human Handoff — When handoff triggers, conversation creation, message routing
3. **Topic 4:** User & Session Model — Clarify User vs Session, lifecycle, persistence

### For Code Clarity:
1. Consider adding inline comments explaining "auto-links" terminology
2. Document the Studio webhook use case in code comments
3. Add JSDoc comments to key service functions (if not already present)

---

## Validation

### Consistency Checks Performed:
✅ Cross-referenced `runtimeEnv.js` with `app.js` for environment handling  
✅ Verified provider abstraction by checking `MessagingProvider.js`  
✅ Confirmed queue infrastructure exists for async processing  
✅ Validated bot vs human mode logic in `studio.conversation.service.js`  
✅ Checked Socket.IO setup in `server.js` for real-time updates  

### Known Gaps (to be addressed in future topics):
- Exact state machine transitions (Topic 2)
- Complete API endpoint documentation (Topic 16)
- Database schema details (Topic 9)
- Deployment and operations (future documentation)

---

## Metadata

**Lines of Documentation:** ~470 (project-overview.md) + ~100 (index.md) = ~570 total  
**Code Files Reviewed:** 20+  
**External Documentation Reviewed:** Multiple files in `docs/` directory  
**Time Period Covered:** Current codebase state as of January 2, 2026  

---

**Status:** ✅ Topic 1 Complete — Ready for review and next topic

