# Topic 2 Summary — Architecture & Codebase Map

**Topic:** Architecture & Codebase Map  
**Date Completed:** January 2, 2026  
**Status:** ✅ Complete

---

## What This Topic Covers

Topic 2 documents the structural organization of the codebase:
- Where code lives (folder structure)
- How code is layered (routes → controllers → services → models)
- What naming conventions are used
- How dependencies flow between layers
- Open questions about patterns that are unclear from code

---

## Files in This Topic

### Core Documentation (6 files, 2,372 lines)

1. **`overview.md`** (184 lines)
   - Quick navigation guide: "Where does X go?"
   - Repository top-level structure
   - Core architectural principle (separation of concerns)
   - Mixed JS/TS explanation
   - Navigation tips

2. **`folder-structure.md`** (384 lines)
   - Complete `src/` directory breakdown
   - Purpose and contents of each folder
   - Entry files (`server.js`, `app.js`)
   - External folders (`scripts/`, `test-scripts/`, `docs/`)

3. **`layers-and-responsibilities.md`** (435 lines)
   - Four-layer architecture (HTTP, Business Logic, Data Access, Infrastructure)
   - What each layer does and doesn't do
   - Dependency flow rules
   - Request flow examples
   - Common violations to avoid

4. **`conventions.md`** (504 lines)
   - File, function, variable naming patterns
   - Code structure patterns (controllers, services, models)
   - Logging conventions (emoji prefixes)
   - Error handling patterns
   - Import order and export patterns
   - Testing conventions

5. **`dependency-guidelines.md`** (582 lines)
   - Unidirectional dependency flow (upper → lower layers)
   - What each layer may/may not import
   - Cross-service dependency patterns
   - Common violations with correct examples
   - External dependencies list
   - Singleton and DI patterns

6. **`notes.md`** (288 lines)
   - 21 open questions about unclear patterns
   - All questions factual, no speculation
   - Examples: Mixed JS/TS strategy, error handling inconsistency, legacy code identification

---

## What Was Documented

### Architecture
- **Layered architecture:** Routes → Controllers → Services → Models/Providers → Infrastructure
- **Clear separation of concerns** with unidirectional dependency flow
- **Provider abstraction** for messaging (Meta/Twilio)
- **Event-driven architecture** via Redis pub/sub
- **Mixed JS/TS codebase** (no documented rule for when to use each)

### Infrastructure
- **BullMQ + Redis** for async job processing
- **Socket.IO** for real-time agent dashboard updates
- **MongoDB + Mongoose** for data persistence
- **Express 5.x** web framework with ES modules

### Code Organization
- **Modular by technical concern** (not by feature)
- **Consistent file naming:** `[domain].[entity].[layer].js`
- **Emoji-based logging** for scannable logs
- **Async/await** used consistently throughout

### Special Modules
- **Reports module** — Self-contained, TypeScript, separate i18n
- **Scripts** — Operational scripts outside main application
- **Tests** — Node.js built-in test runner, 43+ test files

---

## What Was Explicitly NOT Documented

**Deferred to other topics:**
- Runtime behavior and startup sequence → Topic 3
- Environment configuration details → Topic 4
- Webhook processing logic → Topic 5
- Bot state machine details → Topic 6
- Human handoff mechanics → Topic 7
- Agent API endpoints → Topic 8
- Socket.IO event details → Topic 9
- Queue job types and handlers → Topic 10
- External API integrations → Topic 11
- Database models and schemas → Topic 12
- Security mechanisms → Topic 13
- Testing strategy → Topic 14
- Operations procedures → Topic 15
- Studio vs API differences → Topic 16
- Data contracts → Topic 17

---

## Changes Made

### Created
- New folder: `documentation/architecture-and-codebase-map/`
- 6 documentation files (2,372 lines total)
- This summary file

### Updated
- `documentation/index.md` — Added Topic 2 to completed topics, linked to folder

### No Files Moved or Deleted
- All existing documentation remains in place
- `documentation/user-and-session-model/` → Documented as part of Topic 12 (Data Models)
- `documentation/bot-conversation-flow/` → Documented as part of Topic 6 (State Machine)
- `documentation/human-handoff/` → Documented as part of Topic 7 (Human Handoff)

---

## Key Findings

### Strengths
- Clear layer separation enforced
- Provider abstraction for external services
- Consistent file naming across codebase
- Emoji-based logging makes logs scannable
- Async/await used consistently

### Inconsistencies Found
- Error handling patterns vary (throw vs. return error objects)
- No universal dependency injection pattern
- Request ID tracking partially implemented
- Mixed JS/TS with no documented rule
- JSDoc comments not universal
- Two config files (`env.js` vs. `runtimeEnv.js`)
- Two job systems (interval-based vs. BullMQ)

### Architecture Questions Documented
All documented in `notes.md` as open questions:
- Is session-based flow legacy vs. Studio flow?
- When to use TypeScript vs. JavaScript?
- What determines test location and framework choice?
- Should all services use dependency injection?
- Are there limits on service-to-service dependencies?
- How complex can model methods be?
- Which code is legacy/deprecated?

---

## Verification

All information verified against:
- Actual file structure via `list_dir` and `glob_file_search`
- Real file contents via `read_file` and `grep`
- `package.json` dependencies
- Import patterns in services, controllers, routes
- Naming conventions observed across 100+ files

**No behavior invented.** Everything documented exists in code or is explicitly marked as "Not found in code."

---

## Next Steps

**For developers:**
1. Read `overview.md` for quick navigation
2. Reference `folder-structure.md` when adding new files
3. Follow `layers-and-responsibilities.md` when designing new features
4. Apply patterns from `conventions.md` when writing code
5. Verify dependencies against `dependency-guidelines.md`

**For documentation:**
- Topic 3 (Runtime & Entry Points) — Document startup sequence
- Topic 4 (Environment Configuration) — Document env vars and guards
- Continue with remaining topics 5-17

---

**Total Documentation:** 2,372 lines + this summary  
**Status:** ✅ Complete and ready for use
