# Hearth & Pine — Corporate Secret Santa Platform

**Hearth & Pine** is a self-hosted, Docker-ready Secret Santa web application designed for large internal corporate teams (**300+ `@accenture.com` colleagues**) with **zero external cloud services, zero Firebase, and zero third-party databases**.

Every participant record, Secret Santa pairing, and anonymous chat message stays exclusively inside your own server's local SQLite database.

---

## Documentation Map

This repository includes complete **non-technical** and **technical** guides so both event hosts and engineering/security teams can understand, audit, and run the platform end-to-end:

| Document | Audience | What It Covers |
| :--- | :--- | :--- |
| **[README.md](./README.md)** (this file) | Everyone | Plain-English overview, visual flow, quick start (Docker & local), and repository structure |
| **[docs/USER_AND_OPERATIONS_GUIDE.md](./docs/USER_AND_OPERATIONS_GUIDE.md)** | Event Admins, Organisers & Participants (Non-Technical) | Step-by-step playbook for 300+ person events, Excel mail-merge instructions, 3-date timeline, QA testing, and day-to-day support |
| **[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)** | Engineers & Architects (Technical) | Full system architecture, Mermaid flowcharts, unified email-first auth, HMAC invite math, SQLite ER schema, REST & WebSocket API specs |
| **[docs/SECURITY_AND_DEPLOYMENT.md](./docs/SECURITY_AND_DEPLOYMENT.md)** | InfoSec, Pentest & DevOps Teams | Threat model, penetration-testing controls, zero-cloud compliance, HTTPS reverse-proxy setup, Docker deployment, and database backups |

---

## How It Works (Non-Technical Overview)

Think of Hearth & Pine as a private, locked digital gift-exchange hall that runs in **three automated phases**:

1. **Phase 1 — Invitation & Registration (Before Cutoff Date)**
   - The **Admin** pastes the list of `@accenture.com` team emails into the Admin Console and downloads a spreadsheet containing a unique, email-free personal invite link (`https://<your-host>/?code=ACC-XXXX-XXXX-XXXX`) for each person.
   - Colleagues open their link (or visit the site directly), enter their `@accenture.com` email, enter their one-time `ACC` code, complete their 7-field gift profile, and choose a **Secret PIN** for future sign-ins.
   - Returning users enter only their email and Secret PIN through the exact same single sign-in screen.
2. **Phase 2 — Match Reveal & Anonymous Live Chat (Between Match Reveal & Final Reveal)**
   - After Registration Cutoff, the Admin runs **Auto-Assign** (a mathematically guaranteed zero-self-match shuffle).
   - Once the **Match Reveal** clock hits zero, every participant sees their assigned **Recipient's** full delivery details and wishlist, and two private live-chat rooms unlock: **My Santa** and **My Recipient**.
   - An **Accidental Self-Reveal Guard** warns Santas before sending if they accidentally type their own name, email, or phone number.
3. **Phase 3 — Final Santa Reveal (On Exchange Day)**
   - Until this exact server timestamp passes, **nobody knows who their Secret Santa is** (and the server never sends the Santa's name over the network).
   - Once the Final Reveal date arrives, the sealed **Your Secret Santa** card automatically opens for every participant.

---

## Three-Tier Access & Privacy Model

| Role | Who Uses It | What They Can See | What They Can Do |
| :--- | :--- | :--- | :--- |
| **Participant** | Every colleague joining the exchange | Only their own profile, their assigned **Recipient** (after Match Reveal), their own anonymous chats, and their **Secret Santa** (only after Final Reveal) | Register once, edit their 7 profile fields, update gift progress (`Not Started` → `Delivered`), and chat anonymously |
| **Organiser** | Support volunteers helping colleagues | All registered participants' names, emails, phones, profile completion, and gift status — **never who is paired with whom** | Strictly view-only support directory (no edits, no exports, no pairing spoilers — Organisers can register separately and play!) |
| **Admin** | Event owner(s) | Everything, including Secret Santa pairings and full event controls | Generate bulk `ACC` codes, configure the 3 dates, run auto-assign / manual swaps, reset forgotten PINs, manage Organisers, export CSV |

---

## High-Level Architecture Flow

```mermaid
flowchart TB
    subgraph Users["Corporate Users (Browser)"]
        P["Participant<br/>(Unified Email-First Gate + 3-Col Workspace)"]
        O["Organiser<br/>(View-Only Support Dashboard)"]
        A["Admin<br/>(Full Console & Bulk ACC Generator)"]
    end

    subgraph App["Self-Hosted Docker Container (Port 3000)"]
        SPA["React 19 + TypeScript + Tailwind UI<br/>(In-Memory Session Tokens Only)"]
        API["Express REST API (/api/*)<br/>Rate Limits · Lockouts · Security Headers · RBAC"]
        WS["Native WebSocket Server (/ws/chat)<br/>CSWSH Origin Guard · Metadata-Masked Relay"]
        CRYPTO["Crypto & Validation Engine<br/>HMAC-SHA256 ACC Codes · scrypt PINs · Nonces"]
        DB[("Local SQLite Database (WAL Mode)<br/>/app/data/hearth-and-pine.db")]
    end

    P <-->|"HTTPS / WSS"| SPA
    O <-->|"HTTPS"| SPA
    A <-->|"HTTPS"| SPA

    SPA <-->|"Bearer Token (Memory Only)"| API
    SPA <-->|"First-Frame Token Auth"| WS

    API --> CRYPTO
    API --> DB
    WS --> DB
```

---

## Quick Start

### Option 1 — Run with Docker (Recommended for Internal Hosting)

1. Copy the environment template and set your own secrets:
   ```bash
   cp .env.example .env
   ```
   Edit `.env` to configure:
   - `APP_URL` — Your internal URL (e.g., `https://santa.internal.company.com`)
   - `EVENT_SIGNING_SECRET` — A long random string (32+ chars) so `ACC` invite codes stay identical even if you reset the database
   - `ADMIN_PASSCODE` — Optional Admin password (leave blank to claim the Admin password in the browser on first visit)

2. Build and start the container with persistent storage:
   ```bash
   docker compose up -d --build
   ```

3. Open `http://localhost:3000` (or your reverse-proxy HTTPS URL). All data persists in the Docker volume `santa_data` mapped to `/app/data/hearth-and-pine.db`.

### Option 2 — Run Locally (Development / Evaluation)

**Prerequisites:** Node.js `22+` and `npm`

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Create local environment config
cp .env.example .env

# 3. Start full-stack dev server (Express + WebSockets + Vite on port 3000)
npm run dev
```

### Verification Commands

```bash
# TypeScript static type check
npm run lint

# Production frontend bundle build
npm run build
```

---

## Environment Variables

| Variable | Required | Default | Purpose |
| :--- | :---: | :--- | :--- |
| `PORT` | No | `3000` | Port for HTTP API, WebSockets, and frontend |
| `DB_PATH` | No | `./data/hearth-and-pine.db` | Path to the local SQLite database file |
| `APP_URL` | Recommended | Auto-detected from request host | Base URL used when generating `/?code=ACC-...` links in Admin |
| `EVENT_SIGNING_SECRET` | Recommended | Auto-generated & saved in SQLite | Server-side HMAC-SHA256 secret for deterministic `ACC` invite codes |
| `ADMIN_PASSCODE` | Optional | First-run browser claim | Overrides the database-stored Admin password when set |

---

## Repository Structure

```text
.
├── server.ts                  # Express server, RBAC middleware, REST API, WebSocket relay
├── server/
│   ├── crypto.ts              # HMAC-SHA256 ACC codes, scrypt hashing, timing-safe checks, CSV sanitizer
│   ├── db.ts                  # SQLite schema (WAL mode), Sattolo derangement shuffle, atomic swaps
│   └── security.ts            # IP rate limiter, brute-force lockouts, one-time nonces, PIN policy, headers
├── src/
│   ├── App.tsx                # Root router, in-memory auth state, automatic ?code= URL scrubbing
│   ├── types.ts               # Shared TypeScript interfaces
│   ├── lib/
│   │   ├── api.ts             # Typed API client with Bearer token auth
│   │   └── selfRevealGuard.ts # Client-side accidental self-reveal detector for Secret Santa chat
│   └── components/
│       ├── AccessGate.tsx           # Unified email-first sign-in / registration flow (masked inputs)
│       ├── CountdownBar.tsx         # Live milestone countdown header
│       ├── ParticipantWorkspace.tsx # 3-column desktop / 3-tab mobile participant workspace
│       ├── MyProfileColumn.tsx      # 7-field editable profile & gift status tracker
│       ├── RecipientColumn.tsx      # Recipient dossier & sealed Final Santa Reveal card
│       ├── AnonymousChatColumn.tsx  # Dual-channel live WebSocket chat + self-reveal warning
│       ├── OrganiserDashboard.tsx   # Strictly view-only participant support directory
│       ├── AdminDashboard.tsx       # Bulk ACC generator, Excel guide, schedule, QA tools, pairings, CSV
│       └── StaffAuthModal.tsx       # Admin first-run claim / login & Organiser login
├── docs/
│   ├── ARCHITECTURE.md              # Technical architecture, Mermaid flows, DB schema & API reference
│   ├── USER_AND_OPERATIONS_GUIDE.md # Non-technical playbook for Admins, Organisers & Participants
│   └── SECURITY_AND_DEPLOYMENT.md   # Security controls, pentest checklist, Docker & backup runbook
├── Dockerfile                 # Multi-stage Alpine container image
├── docker-compose.yml         # Single-command deployment with persistent volume
└── .env.example               # Safe environment variable template
```

---

## Key Highlights

- **Zero External Cloud Dependencies**: Runs completely inside your private corporate network or Docker host.
- **Email-Free Invite URLs**: Personal links carry only `/?code=ACC-XXXX-XXXX-XXXX` (never the colleague's email) and are scrubbed from the browser address bar immediately upon load.
- **Unified Single Entry Flow**: Colleagues enter their `@accenture.com` email once; the app automatically routes registered users to masked Secret PIN sign-in and new users to masked one-time `ACC` code verification.
- **Hardened Against Penetration Testing**: Sliding-window rate limiting, account lockouts with `Retry-After`, constant-time `scrypt` verification, weak-PIN blocking, one-time verification nonces, cross-site WebSocket origin checks, and formula-safe CSV exports.
