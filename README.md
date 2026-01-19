# Chatbot Part Scanner Backend

WhatsApp chatbot for automotive parts lookup and agent handoff. Handles automated conversation flows, vehicle data retrieval from Israeli government APIs, parts search via n8n, and human agent escalation.

**Author:** Alen Wuhl

---

## Running Locally

**Prerequisites:**
- Node.js 18+
- MongoDB
- Redis

**Setup:**

```bash
# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env with your credentials

# Start MongoDB and Redis
# (via Docker, local install, or cloud)

# Run HTTP server
npm start

# Run worker (separate process)
npm run worker

# Run in development mode
npm run dev
```

**Health check:**
```bash
curl http://localhost:3000/health
```

---

## Documentation

**All system documentation is in `/documentation`.**

This is the primary source of truth for understanding the codebase.

**Recommended reading order:**

1. **Project Overview** — What this backend does
2. **Architecture & Codebase Map** — Where code lives and how it's organized
3. **State Machine (Bot)** — How automated conversations work
4. **Data Models** — MongoDB schema and relationships

From there, read topics relevant to your work:
- Working on webhooks? → Topics 5, 16, 17
- Working on agents? → Topics 7, 8, 9
- Working on integrations? → Topics 10, 11, 17
- Working on security? → Topic 13
- Deploying or troubleshooting? → Topics 14, 15

Full topic list: [`/documentation/index.md`](./documentation/index.md)

---

## Key Commands

```bash
# HTTP server
npm start

# Worker (async jobs)
npm run worker

# Development mode (auto-reload)
npm run dev

# Tests
npm test

# Generate reports
npm run report:excel -- --from=2025-01-01 --to=2025-12-31
```

See [`docs/REPORTING.md`](./docs/REPORTING.md) for report generation details.

---

## Project Structure

```
src/
├── routes/            # HTTP endpoints
├── controllers/       # Request handlers
├── services/          # Business logic
├── models/            # MongoDB schemas
├── providers/         # WhatsApp providers (Twilio, Meta)
├── integrations/      # External APIs (n8n)
├── infrastructure/    # Queue, Redis, Socket.IO
├── middleware/        # Auth, rate limiting
├── utils/             # Shared utilities
└── config/            # Environment configuration

documentation/         # Complete system documentation
```

See **Topic 2 (Architecture & Codebase Map)** for detailed structure and conventions.

---

## Environment Configuration

**Required environment variables:**

- `APP_ENV` — `development` or `production`
- `NODE_ENV` — Node.js environment
- `MONGODB_URI` — MongoDB connection string
- `REDIS_URL` — Redis connection string
- `MESSAGING_PROVIDER` — `twilio` or `meta`
- Provider credentials (Twilio or Meta)
- n8n webhook URL and auth token
- Government API resource IDs

See **Topic 4 (Environment Configuration)** for complete variable list and safety mechanisms.

---

## Deployment

Two processes required:

1. **HTTP server** — Handles webhooks and agent API
2. **Worker** — Processes async jobs (auto-links search)

Both need access to MongoDB and Redis. See **Topic 15 (Operations & Troubleshooting)** for deployment details.

---

## Architecture Notes

- **Two runtimes:** HTTP server and worker run separately
- **Provider abstraction:** Supports Twilio and Meta WhatsApp APIs
- **Studio integration:** Uses Twilio Studio for inbound orchestration (Twilio only)
- **Async jobs:** BullMQ + Redis for long-running operations
- **Real-time:** Socket.IO for agent dashboard updates
- **Safety guards:** SAFE_SEND and APP_ENV checks prevent accidental production messages

See **Topic 1 (Project Overview)** for high-level architecture.

---

## Documentation Philosophy

The `/documentation` folder contains 17 topics covering every aspect of this system. It's code-based, neutral, and maintained alongside code changes.

When modifying behavior, update the relevant documentation topic.

When onboarding, read the documentation before diving into code.

---

## License

ISC
