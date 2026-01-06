# Backend Documentation

**Project:** Chatbot Part Scanner  
**Last Updated:** January 6, 2026  
**Language:** English

---

## About This Documentation

This documentation describes the Chatbot Part Scanner backend. It covers architecture, data flow, integrations, and operations.

Written for developers who need to understand, modify, or maintain this codebase.

**Principles:**
- Based on actual code behavior
- Explains concepts and design decisions
- Includes code locations for verification
- Updated as the system evolves

---

## Documentation Topics

17 topics covering different aspects of the system:

### Foundation
1. **Project Overview** — What this backend is, system architecture, design principles → [`project-overview/`](./project-overview/)
2. **Architecture & Codebase Map** — Folder structure, layers, conventions, code organization → [`architecture-and-codebase-map/`](./architecture-and-codebase-map/)
3. **Runtime & Entry Points** — Application startup, server initialization, entry files → [`runtime-entry-points/`](./runtime-entry-points/)
4. **Environment Configuration** — APP_ENV, runtime guards, safety mechanisms → [`environment-configuration/`](./environment-configuration/)

### Inbound Flow
5. **Webhooks & Inbound Flow** — How incoming WhatsApp messages are received and processed → [`webhooks-and-inbound-flow/`](./webhooks-and-inbound-flow/)
6. **State Machine (Bot)** — Automated conversation state machine → [`bot-conversation-flow/`](./bot-conversation-flow/)
7. **Human Handoff & Conversations** — Conversation transition to human agents → [`human-handoff/`](./human-handoff/)

### Outbound & Realtime
8. **Agent API** — Endpoints for agent dashboard and human agent interactions → [`agent-api/`](./agent-api/)
9. **Socket.IO Realtime** — Real-time updates for agent dashboard → [`socket-realtime/`](./socket-realtime/)

### Async & External
10. **Async Jobs & Auto-links** — BullMQ async job processing, Redis queue, auto-links workflow → [`async-jobs-and-auto-links/`](./async-jobs-and-auto-links/)
11. **External Integrations** — WhatsApp providers, Government API (vehicle lookup), n8n → [`external-integrations/`](./external-integrations/)

### Data & Security
12. **Data Models** — MongoDB schemas and relationships (all 8 models) → [`data-models/`](./data-models/)
13. **Security** — Authentication, authorization, webhook validation, rate limiting, safety → [`security/`](./security/)

### Operations
14. **Testing & QA** — Test structure, coverage, running tests, smoke tests → [`testing-and-qa/`](./testing-and-qa/)
15. **Operations & Troubleshooting** — Logging, health checks, failures, deployment → [`operations-and-troubleshooting/`](./operations-and-troubleshooting/)

### Special Topics
16. **Twilio Studio vs Twilio API** — Why both exist, Studio orchestration, backend API usage → [`twilio-studio-vs-api/`](./twilio-studio-vs-api/)
17. **Data Contracts & Formats** — Webhook payloads, API contracts, normalization → [`data-contracts/`](./data-contracts/)

---

## Getting Started

Recommended reading order for new developers:

1. **Project Overview** — Understand what the system does
2. **Architecture & Codebase Map** — Learn where code lives
3. **State Machine (Bot)** — Understand core conversation flow
4. **Data Models** — Understand database structure

From there, read topics relevant to the area you're working on.

---

## Maintenance

This documentation is maintained alongside code changes. Update relevant topics when modifying behavior.
