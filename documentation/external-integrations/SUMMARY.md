# External Integrations — Summary

---

## Topic 11 Overview

Backend integrations with WhatsApp messaging providers, Israeli Government vehicle API, and n8n webhook.

---

## Files

**Overview:**
- `overview.md` — Integration summary and scope

**WhatsApp Providers:**
- `whatsapp-providers/overview.md` — Provider abstraction and selection
- `whatsapp-providers/provider-abstraction.md` — Base class and normalized format
- `whatsapp-providers/meta.md` — Meta WhatsApp Cloud API implementation
- `whatsapp-providers/twilio.md` — Twilio WhatsApp API implementation

**Government Vehicle API:**
- `government-vehicle-api/overview.md` — API purpose and search strategy
- `government-vehicle-api/request-and-response.md` — Request construction, retry logic, normalization
- `government-vehicle-api/data-persistence.md` — Where and how vehicle data is stored

**n8n Integration:**
- `n8n/overview.md` — Purpose, trigger points, architecture
- `n8n/request-payload.md` — Payload structure and translation pipeline
- `n8n/response-handling.md` — Response contracts and outcome classification
- `n8n/failure-modes.md` — Error types, retry logic, worker error handling

**Notes:**
- `notes.md` — Open questions about provider switching, translation failures, retry strategies

---

## WhatsApp Providers

Two providers: Meta WhatsApp Cloud API and Twilio WhatsApp API. Provider selection via `MESSAGING_PROVIDER` environment variable.

`MessagingProvider` base class defines common interface. Meta supports interactive buttons (nested payload), Twilio falls back to text instructions (flat payload).

Operations: webhook verification, message parsing, outbound sending, read receipts (Meta only).

---

## Government Vehicle API

data.gov.il API for Israeli license plate lookups using two datasets (active and optional inactive fallback).

Request uses `filters` parameter with plate as numeric value (field: `mispar_rechev`). Response provides manufacturer, model, year, color normalized via `normalizeMakeModel()`.

Exponential backoff with 2 retries, 10-second timeout. Data persisted in `User.vehicles` and `Session` fields.

---

## n8n Integration

Automated part search via SerpAPI webhook. Triggered during customer handoff, executed asynchronously in worker process.

Request payload `{ searchline, car_type }` in English (translation pipeline converts Hebrew). Response supports two contracts: `{ success, urls[], count }` (new) or `{ success, results[] }` (legacy).

Four outcomes: `success_with_results`, `no_results`, `failed`, `disabled`. Client never throws, returns normalized responses. One retry with 1000ms delay, 15-second timeout.

---

## Architecture Patterns

WhatsApp uses provider abstraction with singleton factory. Government API uses direct HTTP calls with dataset fallback. n8n uses two-layer design (HTTP client + orchestration).

Error handling: WhatsApp returns `{ success, error }`, Government API returns `{ found, error }`, n8n returns normalized responses with five error codes.

Configuration via environment variables (Topic 4). Async job processing documented in Topic 10.

