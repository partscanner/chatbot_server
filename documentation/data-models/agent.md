# Data Models — Agent

---

## Purpose

Human agent for dashboard authentication and conversation assignment. Currently single-agent system, designed for extensibility.

---

## Key Fields

| Field | Type | Purpose |
|-------|------|---------|
| `email` | String | Unique login email (lowercase) |
| `name` | String | Agent display name |
| `passwordHash` | String | Bcrypt hashed password |
| `role` | String | `'agent'` or `'admin'` |
| `isActive` | Boolean | Account active flag |

---

## Relationships

**References:** None

**Referenced by:**
- Conversation (`conversation.assignedAgent`)
- ConversationMessage (`conversationMessage.agentId`)

---

## Lifecycle

**Creation:** Manual (script or admin action)  
**Deletion:** No automatic deletion logic observed in codebase  
**Activation:** `isActive` flag controls login access

**Role enum:** `'agent'`, `'admin'`

---

## Security

Password hashed with bcrypt (10 rounds) before save. `passwordHash` excluded from queries by default (`select: false`).

Pre-save hook hashes password automatically if modified.

---

## Methods

- `comparePassword(candidatePassword)` — Verify password
- `toPublicProfile()` — Return sanitized agent data (no password)

---

## Indexes

- `email` (unique)

---

## Used By

- **Topic 8** (Agent API) — Authentication and authorization
- **Topic 9** (Socket.IO) — Socket authentication

---

## Notes

Single-agent system currently. Schema supports multiple agents (extensibility built in).

Conversation assignment nullable (unassigned conversations available to all agents).

Role field exists but permission logic not fully implemented (both roles have same access).

