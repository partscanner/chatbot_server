# User & Session Model — Open Questions

**Last Updated:** January 2, 2026

---

## Model Duplication

**Observation:** `User` and `Session` both have:
- `state` field (different values, different casing)
- `mode` field (different casing)
- `language` field (same values)

**Questions:**
- Is this duplication intentional for two separate flows?
- Should these eventually be unified?
- Is Session-based flow considered legacy?

---

## Casing Inconsistency

**User fields:**
- `mode` — `'bot'` | `'human'` (lowercase)
- `state` — `'idle'`, `'awaiting_plate'`, etc. (lowercase)

**Session fields:**
- `mode` — `'BOT'` | `'HUMAN'` (uppercase)
- `state` — `'AWAITING_PLATE'`, etc. (uppercase constants)

**Question:** Is this inconsistency intentional or historical artifact?

---

## Unused State Value

**Session.state:**
- `'COMPLETED'` defined in enum
- Never assigned in code
- Sessions transition from `'AWAITING_PART'` directly to `mode = 'HUMAN'`

**Question:** Is `'COMPLETED'` legacy code that should be removed?

---

## Session Mode Reset

**Observation:** Code shows `session.mode` being set to `'HUMAN'` but no code path for resetting to `'BOT'`.

**Questions:**
- How do sessions return to bot mode?
- Are sessions intended to be single-use (create new session after handoff)?
- Is there manual admin action to reset mode?

---

## Vehicle Data Redundancy

**Observation:**
- `User.lastPlate` / `User.lastVehicle` — temporary working fields
- `User.lastUsedVehiclePlate` — reference to vehicles array
- `Session.licensePlate` / `Session.vehicle*` — temporary snapshot

Three overlapping vehicle storage mechanisms.

**Questions:**
- Why does User have both `lastVehicle` (object) and `lastUsedVehiclePlate` (reference)?
- Could session reference user's vehicles instead of copying?
- Is `lastVehicle` only for Studio flow context?

---

## Language Detection

**Observation:**
- `User.language` persists
- `Session.language` temporary
- Language detected from first message via `detectLanguage()`
- Never revalidated after initial detection

**Questions:**
- Can user change language mid-conversation?
- What happens if user switches from Hebrew to English messages?
- Is language locked after first detection?

---

## Session Confirmation Flag

**Field:** `Session.awaitingNewSessionConfirmation`

**Observation:**
- Defined in schema
- Default: false
- Never set to true in code examined
- Purpose unclear from schema alone

**Question:** What flow uses this flag? Is it legacy?

---

## User Creation Defaults

**Observation:** `User` created with `language: 'he'` default even if first message is in English.

**Sequence:**
1. User created with default `language: 'he'`
2. `detectLanguage()` called on message
3. Language possibly updated

**Question:** Should user creation wait for language detection, or is default correct approach?

---

## Multiple Active Sessions

**Observation:** `Session.findActiveByUser()` query:
```javascript
{ user: userId, status: 'active' }
```

Returns single session. But multiple active sessions technically possible if created without checking.

**Question:** Is there enforcement preventing multiple active sessions? Or is single session guaranteed by application logic only?

---

## Timestamp Auto-Update

**User and Session both:**
- Have `updatedAt` field
- Update via pre-save hook on every save

**Session also has:**
- `lastInteractionAt` — updated manually in handlers

**Question:** Why is `lastInteractionAt` separate from `updatedAt`? Could `updatedAt` be used for expiration checks?

---

## Vehicle Array Growth

**Observation:** `User.vehicles` array grows indefinitely. No cleanup or archiving mechanism visible.

**Questions:**
- Is there a maximum size?
- Are old vehicles ever removed?
- What happens with users who have dozens of vehicles over years?

---

## Data Migration Between Flows

**Observation:** User can interact via both Studio webhook and standard webhook, creating divergent state.

**Questions:**
- What happens if user starts conversation in standard webhook, then messages from Studio webhook?
- Is there synchronization?
- Which state takes precedence if conflict occurs?

---

## Session Closure Reasons

**Method:** `session.markClosed(reason)`

**Reasons observed in code:**
- `'expired'`
- `'completed'`

**Questions:**
- What other closure reasons exist?
- Where is `'completed'` set? (Not found in examined code)
- Are there statistics on closure reasons?

---

## User State Persistence

**Observation:** `User.state` never resets to `'idle'` automatically in standard webhook flow. Only Studio flow has reset command.

**Question:** Do users in standard webhook flow accumulate stale state over time?

