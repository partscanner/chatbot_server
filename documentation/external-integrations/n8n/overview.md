# n8n Integration — Overview

---

## Purpose

n8n webhook integration for automated part search during customer handoff to human agents. Searches Amazon and eBay via SerpAPI, ranks results, returns top 3 URLs.

Used to provide customers with part search results before agent takes over conversation.

---

## When Triggered

Triggered during customer handoff to human agent after bot collects vehicle and part details. Specifically:
- Customer enters part description
- Bot validates plate and vehicle
- Bot triggers handoff
- Handoff service enqueues async job (Topic 10)
- Worker executes n8n search
- Worker sends results to customer
- Worker creates conversation for agent

Not triggered for initial messages, agent replies, or system notifications.

---

## Feature Flags

Controlled by `AUTO_LINKS_ASYNC_ENABLED` environment variable. If disabled, system falls back to synchronous processing or skips n8n entirely.

Additional dev-only flag: `N8N_FORCE_NO_RESULTS_DEV` simulates no-results scenario for testing.

---

## Integration Architecture

Two-layer design:

**n8n client** (`src/integrations/n8n/client.js`): HTTP client for webhook calls. Never throws, returns normalized responses. Handles timeout, retry, error classification.

**PreHandoff service** (`src/services/preHandoff.service.js`): Orchestration layer. Normalizes input (translates Hebrew to English), calls n8n client, classifies outcome, builds customer message.

---

## Request Flow

1. Worker calls `executePreHandoff(user, partDescription, requestId)`
2. PreHandoff service normalizes vehicle/part data to English
3. PreHandoff service calls `searchParts(payload, requestId)`
4. n8n client POSTs to n8n webhook URL
5. n8n executes SerpAPI searches (Amazon, eBay)
6. n8n ranks results via GPT
7. n8n returns top 3 URLs
8. n8n client normalizes response
9. PreHandoff service classifies outcome
10. Worker formats and sends message to customer

---

## Configuration

Required environment variables (from Topic 4):
- `N8N_WEBHOOK_URL` — n8n webhook URL
- `N8N_AUTH_TOKEN` — Bearer token for authentication (optional)
- `N8N_TIMEOUT_MS` — Request timeout (default 15,000ms)
- `N8N_RETRY_COUNT` — Max retry attempts (default 1)
- `N8N_RETRY_DELAY_MS` — Base delay for exponential backoff (default 1,000ms)

---

## Response Outcomes

Four possible status values:

**`success_with_results`**: n8n returned 1-3 URLs
**`no_results`**: n8n succeeded but returned zero URLs
**`failed`**: n8n request failed (timeout, network, invalid response)
**`disabled`**: n8n integration disabled in configuration

Worker handles all outcomes: sends appropriate message to customer, creates conversation for agent.

---

## Integration Points

Called from:
- `src/infrastructure/queue/workerProcessor.js` — Worker job processing (step 6)
- `src/services/preHandoff.service.js` — Orchestration layer

Results stored in:
- `AutoLinksRequest` model — Request state and results
- `Conversation.preHandoff` field — Full n8n response for agent reference
- `Conversation.automation` field — Derived flags for dashboard filtering

See Topic 10 for complete async job flow.

---

## Code Locations

- `src/integrations/n8n/client.js` — HTTP client (318 lines)
- `src/integrations/n8n/types.js` — Type definitions (58 lines)
- `src/integrations/n8n/index.js` — Exports
- `src/services/preHandoff.service.js` — Orchestration (325 lines)
- `src/reports/i18n/translator.js` — Translation pipeline for normalization

