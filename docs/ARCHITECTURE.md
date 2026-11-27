# Technical Architecture & Engineering Reference

This document provides a complete technical blueprint of **Hearth & Pine**: architecture diagrams, authentication & invite cryptography, database schema, server-enforced reveal rules, real-time WebSocket chat protocol, and the full REST API surface.

---

## 1. System Architecture Overview

Hearth & Pine uses a **single-container monolithic architecture** so corporate teams can deploy and audit one self-contained Node.js process with zero external cloud dependencies.

```mermaid
graph LR
    subgraph Client["Browser Client (React 19 SPA)"]
        UI["UI Components<br/>(AccessGate, Workspace, Admin, Organiser)"]
        MEM["In-Memory Auth State<br/>(React useState — zero localStorage)"]
        GUARD["Self-Reveal Guard<br/>(Regex & token scan before send)"]
    end

    subgraph Server["Node.js 22 + Express Server (Port 3000)"]
        SEC["Security Layer<br/>Headers · Rate Limits · Lockouts · 256KB/2MB Body Caps"]
        AUTH["Auth & RBAC Router<br/>requireRole('participant' | 'organiser' | 'admin')"]
        BIZ["Domain Logic<br/>Phase Gate · Derangement · Atomic Swap · CSV Sanitizer"]
        WSS["WebSocket Relay (/ws/chat)<br/>Origin Check · 16KB Max Frame · Metadata Masking"]
    end

    subgraph Storage["Local Persistence"]
        SQLITE[("SQLite 3 (better-sqlite3)<br/>WAL Mode · Foreign Keys ON")]
    end

    UI --> MEM
    UI --> GUARD
    MEM -->|"Authorization: Bearer <token>"| SEC
    UI <-->|"WSS JSON frames"| WSS
    SEC --> AUTH --> BIZ --> SQLITE
    WSS --> BIZ
```

### Technology Stack

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Frontend** | React 19, TypeScript, Tailwind CSS v4, Vite 8, Lucide Icons | Fast SPA, strict static typing, responsive 3-column desktop / 3-tab mobile layout |
| **Backend** | Node.js 22, Express 4, TypeScript (`tsx`) | Single-process HTTP + WebSocket server with zero external services |
| **Real-Time** | Native `ws` WebSocket server (`/ws/chat`) | Instant anonymous messaging without Socket.IO overhead or third-party relays |
| **Database** | SQLite 3 via `better-sqlite3` (`WAL` mode) | Synchronous ACID transactions, zero network exposure, trivial single-file backups |
| **Cryptography** | Node.js built-in `node:crypto` (`scrypt`, `HMAC-SHA256`, `timingSafeEqual`) | Audited standard-library primitives with zero third-party crypto dependencies |

---

## 2. Unified Email-First Authentication & Invite Code Flow

Colleagues never choose between separate "Register" and "Sign In" tabs. They enter their `@accenture.com` email once, and the backend routes them to the correct masked input step.

```mermaid
sequenceDiagram
    actor User as Colleague (@accenture.com)
    participant UI as AccessGate (React)
    participant API as Express Server
    participant Crypto as server/crypto.ts
    participant DB as SQLite

    Note over User,UI: Optional: User opens /?code=ACC-XXXX-XXXX-XXXX<br/>App stores code in React state & immediately strips ?code= via history.replaceState

    User->>UI: Enters @accenture.com email
    UI->>API: POST /api/auth/check-email { email }
    API->>API: Rate limit (15 / 10 min) + strict @accenture.com regex
    API->>DB: SELECT id FROM participants WHERE normalized_email = ?
    API-->>UI: { normalizedEmail, exists, registrationOpen }

    alt exists === true (Returning Participant)
        UI-->>User: Prompt for masked Secret PIN
        User->>UI: Enters Secret PIN
        UI->>API: POST /api/auth/login { email, pin }
        API->>API: Check IP+email lockout (5 failures = 15 min 429)
        API->>Crypto: verifySecret(pin, pin_hash) [scrypt + timingSafeEqual]
        API->>DB: INSERT INTO sessions (SHA-256 token_hash, role='participant')
        API-->>UI: { token, role, workspace }
    else exists === false & registrationOpen === true (First-Time Registration)
        UI-->>User: Prompt for masked ACC-XXXX-XXXX-XXXX code (pre-filled if opened via link)
        User->>UI: Submits ACC code
        UI->>API: POST /api/auth/verify-invite { email, inviteCode }
        API->>API: Check IP+email lockout (6 failures = 15 min 429)
        API->>Crypto: HMAC-SHA256(secret, "hearth-and-pine:v1:" + email) == inviteCode
        API->>Crypto: signStep1Proof(email, 15-min expiry, 16-byte nonce)
        API-->>UI: { verified: true, verificationToken }

        UI-->>User: Show 7-field Profile + Create Secret PIN form
        User->>UI: Submits profile + Secret PIN (6–32 chars, strong PIN check)
        UI->>API: POST /api/auth/register { email, verificationToken, profile..., pin }
        API->>Crypto: verifyStep1Proof() + validateStrongPin()
        API->>API: consumeOneTimeNonce(nonce) [blocks replay with 409]
        API->>DB: INSERT INTO participants (scrypt pin_hash, unique email & phone)
        API->>DB: INSERT INTO sessions
        API-->>UI: 201 { token, role, workspace }
    else exists === false & registrationOpen === false
        UI-->>User: Display Registration Closed notice
    end
```

### Deterministic Email-Free Invite Code Design

- **Formula**: `HMAC-SHA256(EVENT_SIGNING_SECRET, "hearth-and-pine:v1:" + normalizedEmail)`
- **Formatting**: First 12 uppercase hex characters grouped as `ACC-XXXX-XXXX-XXXX` (48 bits of keyed cryptographic MAC entropy per email).
- **Why no database invite table is needed**: The Admin can bulk-generate codes for 300–2,000 colleagues in seconds and export them to Excel. The server verifies any `(email, code)` pair in constant time using `crypto.timingSafeEqual`, without ever placing the email address in the personal link (`https://<host>/?code=ACC-XXXX-XXXX-XXXX`).

---

## 3. Event Lifecycle & Server-Enforced Reveal State Machine

All phase visibility rules are enforced **strictly on the server** using `Date.now()` against timestamps stored in `event_settings`. Modifying client clocks or inspecting browser network traffic can never reveal hidden information early.

```mermaid
stateDiagram-v2
    [*] --> Phase1_Registration: Event Created (is_matched = 0)

    state Phase1_Registration {
        [*] --> Open: now < registration_cutoff_at
        Open --> CutoffClosed: now >= registration_cutoff_at
    }

    Phase1_Registration --> Paired_PreReveal: Admin runs POST /api/admin/match/auto (is_matched = 1)

    state Paired_PreReveal {
        note right of Paired_PreReveal
            Pairings exist in SQLite,
            but now < match_reveal_at.
            API returns recipient: null,
            santaReveal: null, chat: 403.
        end note
    }

    Paired_PreReveal --> Phase2_MatchRevealed: now >= match_reveal_at

    state Phase2_MatchRevealed {
        note right of Phase2_MatchRevealed
            API returns Recipient 7-field dossier.
            Anonymous WebSocket chat unlocked.
            API strictly returns santaReveal: null.
        end note
    }

    Phase2_MatchRevealed --> Phase3_SantaRevealed: now >= santa_reveal_at

    state Phase3_SantaRevealed {
        note right of Phase3_SantaRevealed
            API unlocks santaReveal: { fullName }.
            Sealed card opens in Participant Workspace.
        end note
    }
```

### Auto-Assignment Algorithm (Zero Self-Matches)

`runAutoAssignDerangement()` in `server/db.ts` uses **Sattolo's Fisher-Yates algorithm** seeded with `crypto.randomInt`:
- Produces a uniformly random **single-cycle derangement** across all $N \ge 2$ participants (`ids[i] -> ids[(i + 1) % N]`).
- Guarantees zero fixed points (`santa_id != recipient_id` is additionally enforced by a SQLite `CHECK` constraint).
- Manual swaps (`POST /api/admin/match/swap`) execute inside a single SQLite transaction, rejecting any swap that would cause a self-assignment while re-keying `thread_id` cleanly.

---

## 4. Real-Time Metadata-Masked WebSocket Chat

Participants have two independent channels once Match Reveal unlocks:
- **`my-recipient`**: You are speaking **as Secret Santa** to your assigned Recipient.
- **`my-santa`**: You are speaking **as Recipient** to your unknown Secret Santa.

```mermaid
sequenceDiagram
    participant Santa as Participant A (Santa)
    participant WSS as /ws/chat (server.ts)
    participant DB as SQLite (chat_messages)
    participant Rec as Participant B (Recipient)

    Santa->>WSS: Upgrade /ws/chat (Origin verified against Host)
    Santa->>WSS: { type: "auth", token: "<bearer>" }
    WSS->>DB: Lookup SHA-256(token) in sessions
    WSS-->>Santa: { type: "auth:ok" }

    Note over Santa: Client runs selfRevealGuard.ts before sending<br/>(warns if message contains Santa's own name/email/phone)

    Santa->>WSS: { type: "chat:send", channel: "my-recipient", body: "Coffee or tea?" }
    WSS->>DB: Resolve assignment WHERE santa_id = Participant A
    WSS->>DB: INSERT chat_messages (thread_id, sender_role='santa', body)

    WSS-->>Santa: { senderLabel: "You (Secret Santa)", isMine: true, channel: "my-recipient", body }
    WSS-->>Rec: { senderLabel: "Secret Santa", isMine: false, channel: "my-santa", body }
    Note over Rec: Zero user IDs, emails, or thread IDs ever leave the server!
```

---

## 5. SQLite Database Schema (`server/db.ts`)

SQLite runs with `journal_mode = WAL`, `foreign_keys = ON`, and `busy_timeout = 5000`.

```mermaid
erDiagram
    event_settings {
        INTEGER id PK "Always 1"
        TEXT event_title
        TEXT gift_budget
        TEXT allowed_domain "accenture.com"
        INTEGER registration_cutoff_at "Epoch ms"
        INTEGER match_reveal_at "Epoch ms"
        INTEGER santa_reveal_at "Epoch ms"
        INTEGER is_matched "0 or 1"
        TEXT admin_password_hash "scrypt salt:hash (nullable)"
        TEXT event_signing_secret "HMAC secret"
        INTEGER updated_at
    }

    participants {
        TEXT id PK "usr_<24hex>"
        TEXT normalized_email UK
        TEXT email
        TEXT full_name
        TEXT phone
        TEXT normalized_phone UK
        TEXT address
        TEXT wishes
        TEXT preferences
        TEXT interests
        TEXT pin_hash "scrypt salt:hash"
        TEXT gift_status "not_started|chosen|ordered|shipped|delivered"
        INTEGER created_at
        INTEGER updated_at
    }

    assignments {
        TEXT id PK "asg_<20hex>"
        TEXT santa_id UK,FK "!= recipient_id"
        TEXT recipient_id UK,FK "!= santa_id"
        TEXT thread_id UK "thr_<32hex>"
        INTEGER created_at
    }

    chat_messages {
        TEXT id PK "msg_<20hex>"
        TEXT thread_id FK
        TEXT sender_role "santa | recipient"
        TEXT body
        INTEGER created_at
    }

    organisers {
        TEXT id PK "org_<20hex>"
        TEXT normalized_email UK
        TEXT email
        TEXT full_name
        TEXT password_hash "scrypt salt:hash"
        INTEGER created_at
    }

    sessions {
        TEXT token_hash PK "SHA-256 of 64-hex Bearer token"
        TEXT role "participant | organiser | admin"
        TEXT actor_id
        INTEGER expires_at "14-day TTL"
        INTEGER created_at
    }

    participants ||--o| assignments : "gives as santa_id"
    participants ||--o| assignments : "receives as recipient_id"
    assignments ||--o{ chat_messages : "owns thread_id"
```

---

## 6. REST & WebSocket API Reference

All API endpoints live under `/api/*`. Unmatched `/api/*` paths strictly return HTTP `404` JSON. All authenticated endpoints require `Authorization: Bearer <token>`.

### Public & Participant Authentication
| Method | Endpoint | Rate Limit / Lockout | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/event/public` | Public | Returns public event title, budget, 3 milestone timestamps, phase flags, and total participant count |
| `POST` | `/api/auth/check-email` | 15 req / 10 min per IP | Validates `@accenture.com` email and returns `{ normalizedEmail, exists, registrationOpen }` |
| `POST` | `/api/auth/verify-invite` | 25 req / 15 min + 6-fail lockout | Verifies `(email, inviteCode)` via HMAC and issues a 15-minute single-use `verificationToken` |
| `POST` | `/api/auth/register` | 25 req / 15 min + one-time nonce | Validates profile & strong PIN, consumes verification nonce, creates participant + session (`201`) |
| `POST` | `/api/auth/login` | 25 req / 15 min + 5-fail lockout | Authenticates returning participant via `scrypt` PIN check (`429` + `Retry-After` on lockout) |
| `POST` | `/api/auth/logout` | Any Bearer | Deletes current session hash from SQLite |

### Participant Workspace (`role = 'participant'`)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/workspace` | Returns participant's own profile, `recipient` (only after Match Reveal), and `santaReveal` (only after Final Reveal) |
| `PUT` | `/api/profile` | Updates editable profile fields (Name, Phone, Address, Wishes, Preferences, Interests; Email stays locked) |
| `PUT` | `/api/gift-status` | Updates Santa's gift tracker (`not_started`, `chosen`, `ordered`, `shipped`, `delivered`) |
| `GET` | `/api/chat/:channel` | Fetches metadata-masked message history for `my-santa` or `my-recipient` (unlocked after Match Reveal) |
| `POST` | `/api/chat/:channel` | HTTP fallback for posting an anonymous message; broadcasts live to connected WebSockets |
| `WS` | `/ws/chat` | Real-time bidirectional chat (`auth`, `ping`, `chat:send` → `auth:ok`, `pong`, `chat:message`) |

### Organiser Dashboard (`role = 'organiser'` — Strictly View-Only)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/organiser/login` | Authenticates Admin-created Organiser (`@accenture.com` + password) with 5-fail lockout |
| `GET` | `/api/organiser/overview` | Returns event summary, gift-status counts, and participant support list — **pairings are never queried or returned** |

### Admin Console (`role = 'admin'`)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/admin/status` | Reports `{ needsSetup, envOverride }` for first-run Admin password claim |
| `POST` | `/api/admin/claim` | One-time Admin password claim (only succeeds if `ADMIN_PASSCODE` is unset and DB hash is `NULL`) |
| `POST` | `/api/admin/login` | Authenticates Admin password with 5-fail IP lockout |
| `GET` | `/api/admin/overview` | Full overview: invite URL templates, Excel formula, participants, assignments, and organiser accounts |
| `PUT` | `/api/admin/settings` | Updates event title, gift budget, and all 3 milestone timestamps |
| `POST` | `/api/admin/invites/generate` | Generates deterministic `ACC` codes & email-free URLs for up to 2,000 emails (`2mb` JSON cap) |
| `POST` | `/api/admin/match/auto` | Runs Sattolo single-cycle derangement across all registered participants |
| `POST` | `/api/admin/match/swap` | Atomically swaps Recipients between two chosen Santas (blocks self-assignment) |
| `POST` | `/api/admin/participants/:id/reset-pin` | Resets a participant's Secret PIN (enforces strong PIN rules & revokes old sessions) |
| `DELETE` | `/api/admin/participants/:id` | Removes a participant prior to matching |
| `POST` | `/api/admin/organisers` | Creates a view-only Organiser account (`@accenture.com`, min 8-char password) |
| `DELETE` | `/api/admin/organisers/:id` | Revokes an Organiser account and immediately deletes its sessions |
| `GET` | `/api/admin/export.csv` | Downloads formula-sanitized CSV of participants and pairings |
| `POST` | `/api/admin/testing/seed` | Seeds 6 sample `@accenture.com` test colleagues (sample PIN: `248619`) for QA walkthroughs |
| `POST` | `/api/admin/testing/clear` | Clears test participants/assignments/chats to reset for launch |
