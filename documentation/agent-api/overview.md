# Agent API — Overview

**Last Updated:** January 5, 2026

---

## What the Agent API Is

HTTP endpoints for agent dashboard frontend to authenticate agents, retrieve conversations, send messages to customers, and manage conversation state.

**Base Path:** `/agent`  
**Authentication:** Required for all endpoints (JWT via `Authorization` header)

---

## Who Uses It

**Agent Dashboard Frontend:** Browser-based UI where human agents view and respond to customer conversations.

**Not Used By:**
- Customers (use WhatsApp)
- Bot logic (internal service calls)
- External services

---

## What It Controls

### Read Operations

**Conversations:**
- List conversations with pagination and filters
- Get single conversation details
- Retrieve message history

**Agents:**
- List active agents (for assignment dropdown)
- Get current agent profile

### Write Operations

**Messages:**
- Send WhatsApp messages from agent to customer
- Messages persisted in database and sent via messaging provider

**Conversation State:**
- Close conversations (returns user to bot mode)
- Assign conversations to specific agents
- Update workflow status (`in_progress`, `won`, `lost`)

---

## What It Does NOT Control

**Bot State Machine:** Topic 6

**Human Handoff Creation:** Topic 7
- API operates on conversations created by handoff logic
- Does not create initial `Conversation` records

**Socket.IO Real-Time Updates:** Topic 9
- API emits Socket.IO events after state changes
- Does not handle WebSocket connections directly

**Background Jobs:** Topic 10
- No interaction with BullMQ or async processing

**Security Mechanisms:** Topic 13
- API enforces authentication but doesn't define security policy

---

## API Response Format

**Success Response:**
```json
{
  "success": true,
  [data fields]
}
```

**Error Response:**
```json
{
  "success": false,
  "error": "Error message"
}
```

**Pattern:** All endpoints return JSON with `success` boolean field.

---

## Endpoints Summary

**Authentication:**
- `POST /auth/login` — Agent login
- `GET /auth/me` — Get current agent profile

**Agents:**
- `GET /agent/agents` — List active agents

**Conversations:**
- `GET /agent/conversations` — List conversations (paginated, filtered)
- `GET /agent/conversations/:id` — Get conversation details
- `GET /agent/conversations/:id/messages` — Get message history
- `PATCH /agent/conversations/:id/close` — Close conversation
- `PATCH /agent/conversations/:id/assign` — Assign/unassign agent
- `PATCH /agent/conversations/:id/workflow-status` — Update workflow status

**Messages:**
- `POST /agent/conversations/:id/reply` — Send message from agent

---

## Related Topics

- **Topic 7 (Human Handoff)** — How conversations are created before agents access them
- **Topic 9 (Socket.IO Realtime)** — How real-time updates are pushed to dashboard
- **Topic 12 (Data Models)** — `Conversation`, `ConversationMessage`, `Agent` schemas
- **Topic 13 (Security)** — Authentication details and security hardening

