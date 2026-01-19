# Operations & Troubleshooting — Notes

---

## Logging Limitations

### 1. No Structured Logging Library

**Observation:** Uses `console.log` directly

**Pattern:** Inconsistent formats across components

---

### 2. No Log Levels Enforcement

**Observation:** `LOG_LEVEL` environment variable exists but not universally respected

**Components using LOG_LEVEL:** Messaging guard, translation service

**Most components:** Ignore LOG_LEVEL, always log

---

### 3. No Correlation IDs

**Observation:** Request IDs used in some places (Studio webhook, pre-handoff)

**Not universal:** Most components don't use request IDs

---

### 4. Emoji Conventions Not Documented

**Observation:** Emoji prefixes used throughout codebase

**No standard:** Different components use different emojis

**Consistency:** Generally consistent within each component

---

### 5. No Log Sampling

**Observation:** All logs emitted

**High-volume endpoints:** May generate excessive logs

---

## Health Check Limitations

### 6. No Queue Depth Check

**Observation:** `/healthz` does not check BullMQ queue size

**Cannot detect:** Job backlog via health endpoint

---

### 7. No Socket.IO Health Check

**Observation:** `/healthz` does not verify Socket.IO connections

**Cannot detect:** Socket.IO issues via health endpoint

---

### 8. No External Service Checks

**Observation:** Health checks only test MongoDB and Redis

**Not checked:** WhatsApp providers, n8n, government API

---

### 9. Synchronous Health Checks

**Observation:** Health checks block request thread

**MongoDB ping:** Adds latency (~10-50ms)

**Redis ping:** Adds latency (~5-20ms)

**No caching:** Every request executes checks

---

### 10. Worker Has No Health Endpoint

**Observation:** Worker is background process with no HTTP server

**Monitoring:** Must rely on log output

**Cannot query:** Worker health after startup

---

## Monitoring Limitations

### 11. No Metrics Export

**Observation:** No Prometheus, StatsD, or other metrics export

**Monitoring:** Via logs and health endpoints only

---

### 12. No Tracing

**Observation:** No distributed tracing instrumentation

**Request tracing:** Limited to request IDs in some components

---

### 13. No APM Integration

**Observation:** No New Relic, Datadog, or similar APM

**Performance monitoring:** Not built into application

---

### 14. No Error Tracking

**Observation:** No Sentry or similar error tracking

**Error detection:** Via logs only

---

## Deployment Limitations

### 15. No Blue-Green Deployment Support

**Observation:** No built-in support for zero-downtime deploys

**Deployment:** Requires external orchestration

---

### 16. No Canary Deployment Support

**Observation:** No traffic splitting or gradual rollout

**Deployment:** All-or-nothing

---

### 17. No Feature Flags Service

**Observation:** Only one feature flag (`AUTO_LINKS_ASYNC_ENABLED`)

**Implementation:** Environment variable, not dynamic

---

### 18. No Configuration Reload

**Observation:** Changes require process restart

**No hot reload:** Cannot update config at runtime

---

## Process Management

### 19. No Clustering

**Observation:** Single process per component

**Scaling:** Horizontal only (multiple instances)

---

### 20. No Built-In Process Manager

**Observation:** No PM2 or similar in application

**Process management:** External platform responsibility

---

### 21. Worker Shutdown Has No Timeout

**Observation:** Worker waits indefinitely for active job

**Long-running jobs:** May delay shutdown

---

## Failure Detection

### 22. No Automatic Alerting

**Observation:** No built-in alerting mechanism

**Alerts:** Must be configured in external monitoring

---

### 23. No Circuit Breakers

**Observation:** No circuit breaker pattern for external services

**Failure handling:** Retries only (n8n, government API)

---

### 24. No Fallback Mechanisms

**Observation:** Limited fallback behavior

**n8n failure:** Falls back to human handoff

**Other failures:** No fallbacks

---

## Operational Gaps

### 25. No Backup/Restore Documentation

**Observation:** No documented backup procedures

**Database backups:** Platform responsibility

---

### 26. No Disaster Recovery Plan

**Observation:** No documented DR procedures

---

### 27. No Runbook

**Observation:** No operational runbook beyond this documentation

---

### 28. No On-Call Procedures

**Observation:** No documented on-call procedures or escalation

---

### 29. No Performance Baselines

**Observation:** No documented performance expectations

**Response times:** Not specified

**Throughput:** Not specified

---

### 30. No Capacity Planning

**Observation:** No documented capacity limits

**Scaling triggers:** Not specified

---

## Environment Management

### 31. No Staging Environment Documented

**Observation:** Code supports staging but not explicitly configured

**Environments:** Development and production only

---

### 32. No Environment Promotion Process

**Observation:** No documented process for promoting changes

---

### 33. Environment Variables Not Versioned

**Observation:** `.env` file not in git

**Configuration management:** Manual

---

## Security Operations

### 34. No Secret Rotation Procedures

**Observation:** No documented secret rotation process

**JWT secrets:** Static

**Provider credentials:** Static

---

### 35. No Audit Logging

**Observation:** No audit trail for admin actions

**Agent actions:** Logged but not structured for audit

---

### 36. No Rate Limiting Monitoring

**Observation:** Rate limiting exists but no monitoring of hits

**Cannot detect:** Rate limit abuse patterns

---

## Database Operations

### 37. No Index Monitoring

**Observation:** No monitoring of database index usage

**Performance:** May degrade without detection

---

### 38. No Query Performance Monitoring

**Observation:** No slow query logging or monitoring

---

### 39. No Connection Pool Monitoring

**Observation:** Mongoose connection pool not monitored

**Cannot detect:** Connection pool exhaustion

---

## Redis Operations

### 40. No Redis Persistence Configuration Documented

**Observation:** Redis persistence not specified in application

**Data loss:** Possible if Redis restarts

---

### 41. No Redis Memory Monitoring

**Observation:** No monitoring of Redis memory usage

**Cannot detect:** Memory pressure

---

### 42. No Queue Monitoring

**Observation:** No monitoring of BullMQ queue depth or processing time

**Cannot detect:** Queue backlog building

---

## Observability Gaps

### 43. No Request/Response Logging

**Observation:** Webhook payloads logged but not systematically

**API requests:** Not logged

---

### 44. No Performance Profiling

**Observation:** No built-in profiling capability

---

### 45. No Memory Leak Detection

**Observation:** No heap snapshot or memory monitoring

---

## Related Topics

- Topic 3 (Runtime & Entry Points) — Startup sequence, shutdown
- Topic 4 (Environment Configuration) — Environment variables, guards
- Topic 10 (Async Jobs & Auto-links) — Worker processing
- Topic 13 (Security) — Authentication, security mechanisms
- Topic 14 (Testing & QA) — Manual smoke tests, failure detection

