# Security, Penetration-Testing Hardening & Deployment Guide

This document outlines the security architecture, penetration-testing controls, compliance guarantees, and production Docker deployment instructions for **Hearth & Pine**.

---

## 1. Corporate Policy & Zero-Cloud Guarantees

- **Zero External Cloud Services**: No Firebase, no external SaaS databases, no third-party analytics, no external email APIs, and no outbound telemetry.
- **Data Residency**: 100% of participant PII, pairings, and chat messages live inside a single local SQLite file (`DB_PATH`, defaulting to `/app/data/hearth-and-pine.db` inside your container volume).
- **Strict Domain Boundary**: Only `@accenture.com` email addresses are accepted across registration, login, invite generation, and Organiser accounts (validated on both client and server).
- **Email-Free URLs**: Personal invite links contain only `/?code=ACC-XXXX-XXXX-XXXX` — colleague email addresses are never exposed in URLs, browser history, or proxy access logs. Upon page load, `window.history.replaceState` immediately strips `?code=` from the browser address bar.

---

## 2. Penetration-Testing & Security Controls Matrix

| Threat / Attack Class | Implemented Defense | Where Enforced |
| :--- | :--- | :--- |
| **Brute-Force PIN / Password Guessing** | Sliding-window IP rate limits (`15 req / 10 min` on email lookup, `25 req / 15 min` on auth) plus account/IP lockouts (`5` failed PIN/staff logins or `6` failed invite codes → `15-minute` HTTP `429` lockout with `Retry-After`) | `server/security.ts`, `server.ts` |
| **Weak / Predictable PINs** | Mandatory `6–32` character PINs; rejects repeated characters (`111111`, `000000`), sequential patterns (`123456`, `654321`), and common words (`password`, `accenture`, `santa123`) | `server/security.ts` (`validateStrongPin`) |
| **Timing Attacks & Credential Storage** | All PINs, Admin passwords, and Organiser passwords hashed with unique 16-byte random salts via `crypto.scryptSync` (64-byte key) and verified via `crypto.timingSafeEqual`; missing accounts execute `runDummyVerify()` to equalize response latency | `server/crypto.ts` |
| **Step-1 Token Replay** | Step-1 invite proofs are HMAC-SHA256 signed with a 15-minute expiry and a 16-byte random nonce (`jti`). Successful registration consumes the nonce via `consumeOneTimeNonce()`, returning `409 Conflict` on any replay attempt | `server/crypto.ts`, `server/security.ts`, `server.ts` |
| **Session Theft (XSS / LocalStorage)** | Bearer tokens (256-bit random) are stored **only in React memory** (`useState`) — never in `localStorage`, `sessionStorage`, or non-HttpOnly cookies. Server stores only `SHA-256(token)` hashes with 14-day TTL | `src/App.tsx`, `server.ts` |
| **Shoulder-Surfing / Browser Autocomplete** | Secret PIN and one-time `ACC` code inputs are masked `type="password"` fields with accessible show/hide toggles, `spellCheck={false}`, and `autoComplete` controls | `src/components/AccessGate.tsx`, `src/components/AdminDashboard.tsx` |
| **Privilege Escalation (IDOR / RBAC)** | Every protected endpoint enforces `requireRole('participant' \| 'organiser' \| 'admin')` against server-side session records. Organiser endpoints never query `assignments`; participant endpoints scope queries strictly to `req.session.actor_id` | `server.ts` |
| **Premature Reveal / Client Clock Tampering** | Match Reveal and Final Santa Reveal gates evaluate strictly against server `Date.now()`. Prior to `santa_reveal_at`, the server never queries or serializes the Santa's name | `server.ts` (`buildParticipantWorkspace`) |
| **Anonymous Chat Metadata Leakage** | Outbound chat payloads strip all `participant_id`, `email`, and `thread_id` fields, projecting only `{ id, channel, senderRole, senderLabel, isMine, body, createdAt }` | `server.ts` (`projectMaskedMessage`) |
| **Cross-Site WebSocket Hijacking (CSWSH)** | `/ws/chat` verifies the HTTP `Origin` host against `Host` / `X-Forwarded-Host` during upgrade, caps payload size at `16 KB`, requires first-frame token authentication (no tokens in WS URLs), and disconnects unauthenticated sockets after 10 seconds | `server.ts` |
| **SQL Injection** | 100% parameterized prepared statements via `better-sqlite3` — zero string-interpolated SQL | `server/db.ts`, `server.ts` |
| **CSV / Excel Formula Injection** | All exported CSV cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` are prefixed with a leading single quote (`'`) and RFC-4180 escaped | `server/crypto.ts` (`sanitizeCsvCell`) |
| **HTTP Header & API Hygiene** | Disables `X-Powered-By`, sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `X-DNS-Prefetch-Control: off`, `Cache-Control: no-store` on `/api/*`, JSON body size caps (`256 KB` default, `2 MB` only on bulk invite generation), and returns JSON `404` for unknown `/api/*` paths | `server/security.ts`, `server.ts` |

---

## 3. Production Docker Deployment

### Step 1 — Prepare Environment Secrets

Generate strong random secrets on your host machine:

```bash
# Example using OpenSSL to generate strong secrets
openssl rand -hex 32   # Use for EVENT_SIGNING_SECRET
openssl rand -base64 24 # Use for ADMIN_PASSCODE
```

Create `.env` (already excluded from Git by `.gitignore`):

```env
APP_URL=https://santa.internal.accenture.com
ADMIN_PASSCODE=<your-strong-admin-passcode>
EVENT_SIGNING_SECRET=<your-64-hex-signing-secret>
DB_PATH=/app/data/hearth-and-pine.db
PORT=3000
```

### Step 2 — Launch Container

```bash
docker compose up -d --build
```

Verify container health:

```bash
docker compose ps
curl -I http://127.0.0.1:3000/api/event/public
```

### Step 3 — Reverse Proxy with TLS (HTTPS + WSS)

For production corporate deployments, place Hearth & Pine behind your internal Nginx, Envoy, or Load Balancer terminating TLS (HTTPS). Ensure WebSocket upgrade headers and `X-Forwarded-Host` / `X-Forwarded-Proto` are forwarded so:
- Invite URLs use `https://`
- WebSocket CSWSH Origin verification matches your public hostname

Example Nginx location block:

```nginx
server {
    listen 443 ssl http2;
    server_name santa.internal.accenture.com;

    # TLS certificates configured per internal PKI policy
    # add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    # add_header X-Frame-Options "DENY" always;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
    }

    location /ws/chat {
        proxy_pass http://127.0.0.1:3000/ws/chat;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 3600s;
    }
}
```

> **Note on `X-Frame-Options`:** The app server omits `X-Frame-Options: DENY` by default so preview iframes work during development. Add `X-Frame-Options: DENY` and `Strict-Transport-Security` at your corporate reverse proxy when deploying to production.

---

## 4. Database Backup & Recovery

Because SQLite runs in **WAL mode**, use SQLite's online backup API or copy the container volume cleanly:

```bash
# Safe snapshot while the container is running
docker exec hearth-and-pine-santa node -e "
  const Database = require('better-sqlite3');
  const db = new Database('/app/data/hearth-and-pine.db');
  db.backup('/app/data/backup-' + Date.now() + '.db').then(() => process.exit(0));
"

# Copy latest backup to host
docker cp hearth-and-pine-santa:/app/data ./santa-backups
```

To restore a backup:
1. Stop the container (`docker compose down`).
2. Replace `/app/data/hearth-and-pine.db` (and remove any stale `-wal`/`-shm` files).
3. Restart (`docker compose up -d`).
