# Twilio Studio vs Twilio API — Common Misconceptions

---

## Misconception 1: Studio is the Source of Truth

**Incorrect:** Studio manages conversation state

**Reality:** Backend manages all state (`User` or `Session` models), Studio only routes messages

---

## Misconception 2: Backend Sends Messages in Studio Flow

**Incorrect:** Backend calls Twilio API when Studio webhook called

**Reality:** Backend returns text to Studio, Studio sends the message

---

## Misconception 3: Studio Can Be Removed to Simplify

**Incorrect:** Removing Studio simplifies backend

**Reality:** Backend depends on Studio for inbound orchestration, removal requires major refactoring

---

## Misconception 4: All Messages Go Through Studio

**Incorrect:** Studio sends all outbound messages

**Reality:** Studio only sends in its own flow; agent replies and worker sends use backend Twilio API directly

---

## Misconception 5: Studio and Direct Webhook Share State

**Incorrect:** Both flows use same state storage

**Reality:** Studio flow uses `User` model (permanent), direct webhook uses `Session` model (temporary)

---

## Misconception 6: Studio Flow is in Code

**Incorrect:** Studio flow is version controlled

**Reality:** Studio flow configured in Twilio console (visual workflow, not code)

---

## Misconception 7: Backend Controls Studio Flow

**Incorrect:** Backend can modify Studio flow behavior

**Reality:** Backend can only return data via response contract, Studio decides flow execution

---

## Misconception 8: Studio is Required for All Providers

**Incorrect:** Meta provider can use Studio

**Reality:** Studio only works with Twilio, Meta requires direct webhook

---

## Misconception 9: Moving Backend Logic to Studio Simplifies

**Incorrect:** Moving bot logic to Studio reduces complexity

**Reality:** Studio cannot access MongoDB, execute complex logic, or call external APIs

---

## Misconception 10: Studio Webhook and Direct Webhook Are Interchangeable

**Incorrect:** Both webhooks work the same way

**Reality:** Different request formats, response contracts, state models, and sending patterns

---

## Misconception 11: One Flow Can Be Deprecated

**Incorrect:** Choose one flow, remove the other

**Reality:** Studio flow needed for Twilio inbound, direct webhook needed for Meta, agent replies, and worker sends

---

## Misconception 12: Provider Abstraction Makes Flows Identical

**Incorrect:** Provider abstraction means same code for all flows

**Reality:** Abstraction only for message sending, webhook handling still provider-specific

---

## Misconception 13: Studio Handles Handoff

**Incorrect:** Studio manages human handoff

**Reality:** Backend creates `Conversation` records, sets `User.mode`, notifies agents; Studio only sends messages

---

## Misconception 14: Async Jobs Are Optional

**Incorrect:** Async jobs workaround can be removed

**Reality:** Studio times out on long operations (n8n calls take 10-30 seconds), async infrastructure required

---

## Misconception 15: Studio Secret Validates All Requests

**Incorrect:** `X-Studio-Secret` header authenticates Studio

**Reality:** Shared secret is basic authentication (not cryptographic), anyone with secret can call webhook
