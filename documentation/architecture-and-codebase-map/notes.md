# Architecture & Codebase Map — Open Questions

**Last Updated:** January 2, 2026

---

## Mixed JavaScript/TypeScript

**Observation:** Codebase is primarily JavaScript with some TypeScript files:
- `.ts` files: Database connection, rate limiting, report models, date utils
- `.js` files: Everything else

**Questions:**
- Is there a migration plan to TypeScript?
- What determines when to use `.ts` vs `.js`?
- Are `.ts` files compiled or run directly?

**No clear rule documented.**

---

## Testing Strategy

**Observation:** Tests use Node.js built-in test runner, not Jest or Mocha.

**Questions:**
- Why built-in test runner vs. established frameworks?
- Are there coverage requirements?
- Integration tests use TestContainers — is this standard for all integration tests?

**Pattern chosen but not explained.**

---

## Error Handling Consistency

**Observation:** Services use different error handling patterns:
- Some throw errors
- Some return `{ success: false, error: '...' }` objects
- Some log and return null
- Some don't handle errors

**Questions:**
- Is there a preferred pattern?
- Should all services throw, or return error objects?
- When should errors be logged in services vs. controllers?

**No consistent pattern enforced.**

---

## Logging Standards

**Observation:** Emoji prefixes used consistently (`✅`, `❌`, `⚠️`, `📝`, `🚗`).

**Questions:**
- Is this documented somewhere?
- Should all logs use emojis?
- Are there standards for log levels (info, warn, error)?

**Pattern exists but undocumented.**

---

## Request ID Tracking

**Observation:** `generateRequestId()` exists and is used in some places.

**Questions:**
- Should request IDs be passed through all function calls?
- Are request IDs logged consistently?
- Is there middleware to attach request IDs to `req` object?

**Partially implemented, not consistently applied.**

---

## Dependency Injection

**Observation:** Some services accept optional parameters for testing (e.g., `messenger`).

**Questions:**
- Should all external dependencies be injectable?
- Is there a standard pattern for DI in services?
- Should config singletons be injectable?

**Ad-hoc approach, no standard.**

---

## Service-to-Service Dependencies

**Observation:** Services call other services directly.

**Questions:**
- Are there limits on dependency depth?
- Should circular dependencies be allowed?
- Is there a dependency graph documented?

**No guidelines found.**

---

## Model Method Scope

**Observation:** Some model methods are simple data operations, others more complex.

**Example:** `user.upsertVehicle()` does normalization and array manipulation.

**Questions:**
- How complex can model methods be?
- Should normalization be in utils instead?
- Where is the line between model method and service function?

**No clear boundary defined.**

---

## Controller-Service Boundary

**Observation:** Some controllers call models directly for simple queries.

**Example:** Loading user/conversation for auth check.

**Questions:**
- Is it okay for controllers to query models directly?
- Should all database access go through services?
- What defines "simple enough" for direct model access?

**Pattern varies across controllers.**

---

## Config vs. Runtime Environment

**Observation:** Both `config/env.js` and `config/runtimeEnv.js` exist.

**Questions:**
- What's the difference between these two?
- Why two separate config files?
- Which should be used for new configuration?

**Separation unclear.**

---

## Provider Abstraction Completeness

**Observation:** `MessagingProvider` abstracts Twilio vs. Meta, but some provider-specific code remains.

**Questions:**
- Are there operations not abstracted?
- Should providers handle all messaging logic, or just sending?
- Where should webhook parsing live — provider or controller?

**Abstraction may be incomplete.**

---

## Infrastructure Event Types

**Observation:** `infrastructure/events/eventTypes.js` defines domain events.

**Questions:**
- What events exist?
- Which services publish/subscribe?
- Is event-driven architecture used consistently?

**Event system exists but usage unclear.**

---

## Queue Job Types

**Observation:** `infrastructure/queue/` contains BullMQ implementation.

**Questions:**
- What job types exist?
- Are all async operations queued, or only some?
- Is there a guideline for when to use queue vs. direct execution?

**Job system exists but usage patterns unclear.**

---

## Reports Module Isolation

**Observation:** `src/reports/` is self-contained with its own TypeScript models.

**Questions:**
- Why is reports module TypeScript while rest is JavaScript?
- Should reports module be a separate service/repo?
- Are report models duplicates of main models?

**Reports module architecturally separate.**

---

## Script vs. Application Boundary

**Observation:** `scripts/` contains operational scripts that import from `src/`.

**Questions:**
- Should scripts depend on `src/` code?
- Are scripts part of the application or separate?
- Should script logic be in services instead?

**No clear separation.**

---

## Test Location

**Observation:** Tests in `src/__tests__/` rather than alongside code or in `test/`.

**Questions:**
- Why `src/__tests__/` vs. `test/` at root?
- Should tests be colocated with code (e.g., `service.js` + `service.test.js`)?
- Does test location matter for Node.js test runner?

**Convention chosen but not justified.**

---

## Middleware Application

**Observation:** Middleware applied in `app.js` and in route files.

**Questions:**
- When should middleware be in `app.js` vs. route files?
- Should auth middleware be per-route or per-router?
- Is there a performance consideration?

**No documented guideline.**

---

## Constants Location

**Observation:** State constants in `services/conversation.states.js`, button constants in `constants/whatsappButtons.js`.

**Questions:**
- When should constants be in `constants/` vs. service files?
- Should all constants be centralized?
- Are state constants domain constants or service-specific?

**No consistent pattern.**

---

## Async Job Scheduling

**Observation:** `noAnswerJob` scheduled in `server.js`, other jobs via BullMQ.

**Questions:**
- When to use interval-based vs. queue-based jobs?
- Should all background jobs use BullMQ?
- Is `noAnswerJob` legacy?

**Two job systems exist.**

---

## Database Connection

**Observation:** `db/conn.ts` (TypeScript) and `db/mongo.js` (JavaScript) exist.

**Questions:**
- Are both used?
- Is one legacy?
- Why TypeScript for database connection?

**Duplication unclear.**

---

## Unused or Legacy Code

**Observation:** Some patterns suggest evolution over time.

**Questions:**
- Is session-based flow legacy vs. Studio flow?
- Are both webhook flows maintained equally?
- Is there deprecated code still in use?

**Not documented which code is legacy.**

