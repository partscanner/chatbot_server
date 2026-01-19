# External Integrations — Overview

---

## External Systems

Backend integrates with three external systems: WhatsApp messaging providers (Meta and Twilio), Israeli Government vehicle API for plate lookups, and n8n webhook for automated part searches.

---

## Integrations

**WhatsApp Providers:** Meta WhatsApp Cloud API and Twilio WhatsApp API with provider abstraction layer (`MessagingProvider`). Configuration-based provider selection.

**Government Vehicle API:** data.gov.il API for Israeli license plate lookups using active and inactive vehicle datasets.

**n8n Webhook:** Automated part search via SerpAPI (Amazon/eBay) triggered during customer handoff to agents.

---

## Excluded

Redis, BullMQ internals, Socket.IO, and Agent Panel APIs are covered in other topics. Configuration details in Topic 4, async job processing in Topic 10.

---

## Integration Points

WhatsApp providers handle:
- Webhook verification (provider-specific)
- Inbound message parsing to normalized format
- Outbound message sending (text, interactive buttons)
- Read receipts (when supported)

Government API handles:
- License plate validation and lookup
- Vehicle data retrieval (manufacturer, model, year, color)
- Dataset fallback (active → inactive)
- Response normalization

n8n webhook handles:
- Part search requests with vehicle context
- Search result ranking and filtering
- URL extraction and validation
- Success/failure response normalization

---

## Related Topics

Dependencies: Topic 4 (Environment Configuration - API URLs, auth tokens, timeouts).

Related: Topic 5 (Webhooks & Inbound Flow), Topic 7 (Human Handoff - n8n trigger), Topic 10 (Async Jobs - n8n execution context), Topic 12 (Data Models - vehicle storage).

