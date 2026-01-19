# User & Session Model — Overview

**Last Updated:** January 2, 2026

---

## What User Represents

`User` represents a customer's persistent identity and history in the system. A user exists across multiple conversations and persists indefinitely.

**Primary Key:** Phone number (unique)  
**Lifespan:** Permanent (never deleted)  
**Scope:** All interactions for a specific phone number

---

## What Session Represents

`Session` represents a single conversation flow within the standard webhook path. A session has a defined lifecycle with expiration.

**Primary Key:** MongoDB ObjectId  
**Lifespan:** Temporary (expires after 30 minutes of inactivity)  
**Scope:** One conversation flow (plate → vehicle → part description)

---

## Why Both Exist

The system implements two separate entry points with different persistence requirements:

### User-Based (Studio Webhook)
**Entry:** `/studio/bot-webhook`  
**Service:** `studio.conversation.service.js`  
**State Storage:** `User.state`, `User.mode`  
**Persistence:** Indefinite

Twilio Studio expects stateless webhook responses. State must persist on `User` document between calls. No session concept in this flow.

### Session-Based (Standard Webhook)
**Entry:** `/whatsapp/webhook`  
**Service:** `conversation.service.js`  
**State Storage:** `Session.state`, `Session.mode`  
**Persistence:** 30 minutes (configurable via `SESSION_TTL_MINUTES`)

Original implementation. Sessions provide isolated conversation contexts with automatic expiration.

---

## Independent but Related

`User` and `Session` are separate models with different responsibilities:

**User stores:**
- Identity (phone)
- Permanent history (vehicles array)
- Studio flow state (state, mode)
- Cross-conversation data

**Session stores:**
- Conversation-specific state
- Temporary vehicle snapshot
- Standard webhook flow state
- Part description

A user can have:
- Zero sessions (Studio flow only)
- One active session (standard webhook flow)
- Multiple closed sessions (historical)

---

## Data Flow Between Models

### Session → User (Copy)
When vehicle is confirmed in session-based flow:
```javascript
user.upsertVehicle({
  plate, make, model, year, color, isActiveData
});
```

Vehicle data copied from `Session` into `User.vehicles` array.

### User → Session (Reference)
When session is created:
```javascript
const hasLastVehicle = user.lastUsedVehiclePlate && 
                      user.vehicles.find(v => v.plate === user.lastUsedVehiclePlate);

if (hasLastVehicle) {
  initialState = STATE_AWAITING_VEHICLE_CHOICE;
}
```

Session checks `User` data but does not modify it.

---

## Source of Truth

**User:**
- Source of truth for customer identity
- Source of truth for vehicle history
- Source of truth for Studio flow state

**Session:**
- Source of truth for standard webhook conversation state
- Temporary working memory for single conversation
- Expires and is discarded

Neither is subordinate. They serve different purposes in different flows.

---

## Relationship to Topics

- **Topic 2 (Bot Conversation Flow)** — Documents how state fields are used in bot logic
- **Topic 3 (Human Handoff)** — Documents how mode fields trigger handoff
- **Topic 13 (Queue & Worker)** — May reference user data for async jobs

This topic documents the models themselves, not their behavioral usage.

