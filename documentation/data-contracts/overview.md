# Data Contracts & Formats — Overview

---

## Purpose

Documents exact data shapes, headers, and payload contracts between backend and external systems.

---

## Integrations Covered

**Inbound:**
- WhatsApp webhooks (Meta, Twilio)
- Twilio Studio webhook

**Outbound:**
- Government Vehicle API (data.gov.il)
- n8n parts search

---

## File Organization

- `whatsapp-webhooks.md` — Meta and Twilio WhatsApp webhook payloads
- `twilio-studio-webhook.md` — Studio bot webhook contract
- `government-vehicle-api.md` — Vehicle lookup request/response
- `n8n-contract.md` — Parts search request/response
- `normalization.md` — Internal normalized formats
- `notes.md` — Observations, missing validations
- `SUMMARY.md` — Topic summary

---

## Common Patterns

**Phone number normalization:**
- Input: `whatsapp:+972557700847`, `+972557700847`, `972557700847`
- Output: `972557700847` (digits only)

**Timestamp formats:**
- Meta: Unix timestamp string (seconds)
- Twilio: Not provided (generated locally)
- Internal: Unix timestamp string (milliseconds)

**Field casing:**
- Meta: lowercase (`from`, `body`)
- Twilio: PascalCase (`From`, `Body`)
- Studio: Both supported (normalized)

---

## Related Topics

- Topic 5 (Webhooks & Inbound Flow) — Webhook processing
- Topic 10 (Async Jobs & Auto-links) — n8n integration flow
- Topic 11 (External Integrations) — Provider implementations
- Topic 16 (Twilio Studio vs API) — Studio webhook differences

