# Data Contracts & Formats — Summary

---

## Topic Overview

Data shapes, headers, and payload contracts between backend and external systems.

---

## Files

- `overview.md` — Topic scope, integrations covered
- `whatsapp-webhooks.md` — Meta and Twilio WhatsApp webhook payloads
- `twilio-studio-webhook.md` — Studio bot webhook contract
- `government-vehicle-api.md` — Vehicle lookup request/response
- `n8n-contract.md` — Parts search request/response
- `normalization.md` — Phone, timestamp, message type, vehicle data normalization
- `notes.md` — Validation status, message type support, quirks

---

## Integrations Documented

**Inbound webhooks:**
- Meta WhatsApp Cloud API (nested payload)
- Twilio WhatsApp API (flat payload)
- Twilio Studio (flat payload, custom parsing)

**Outbound APIs:**
- Government Vehicle API (data.gov.il)
- n8n parts search webhook

---

## Contract Overview

**WhatsApp Webhooks:**
- Meta: Nested `entry[].changes[].value.messages[]`
- Twilio: Flat `{ MessageSid, From, Body, NumMedia }`
- Normalized: `{ messageId, from, timestamp, text, type }`

**Studio Webhook:**
- Request: `{ From, Body, WaId, ConversationSid, FlowSid, ExecutionSid }`
- Response: `{ success, handoff, reply, handoff_message }`
- Parsing: `express.text()` with regex fallback

**Government API:**
- Request: GET with `filters={"mispar_rechev":12345678}`
- Response: `{ success, result: { records: [{...}] } }`
- Fields: `mispar_rechev`, `tozeret_nm`, `kinuy_mishari`, `shnat_yitzur`, `tzeva_rechev`, `misgeret`, `degem_manoa`

**n8n Integration:**
- Request: `{ searchline, car_type }` (English)
- Response NEW: `{ success, urls[], count }`
- Response LEGACY: `{ success, results[] }`
- Normalized: `{ success, urls, count, results }`

---

## Normalization

**Phone numbers:** All formats → digits-only

**Timestamps:** Meta (Unix seconds) → milliseconds, Twilio/Studio generated locally

**Message types:** Meta supports `text`/`button`/`list`, Twilio supports `text` only

**Vehicle data:** Hebrew → English, year string → integer

**License plates:** Any format → digits-only number

---

## Implementation Notes

**Studio webhook:** Uses `express.text()` parser, handles raw newlines in JSON via regex fallback

**Government API:** Plate must be numeric value (not string), not documented in official API

**n8n contracts:** NEW and LEGACY both supported, normalization provides unified interface

**Phone normalization:** Three formats observed, converted to digits-only, no format validation

---

## Related Topics

- Topic 5 (Webhooks & Inbound Flow)
- Topic 10 (Async Jobs & Auto-links)
- Topic 11 (External Integrations)
- Topic 12 (Data Models)
- Topic 13 (Security)
- Topic 16 (Twilio Studio vs API)
