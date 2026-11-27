# User & Operations Playbook (Non-Technical Guide)

This handbook explains how to run a smooth **300+ colleague Secret Santa exchange** using Hearth & Pine — written in plain language for **Event Admins**, **Organisers**, and **Participants**.

---

## 1. Event Timeline at a Glance

```mermaid
timeline
    title Hearth & Pine — 3-Phase Secret Santa Journey
    Phase 1 — Invites & Registration : Admin sets 3 dates & generates ACC codes
                                     : Colleagues receive personal links via Outlook/Teams
                                     : Colleagues register profile + Secret PIN before Cutoff
    Phase 2 — Match Reveal & Chat    : Admin runs Auto-Assign after Registration Cutoff
                                     : Match Reveal date arrives -> Recipient dossier unlocks
                                     : Anonymous live chat opens (My Santa & My Recipient)
                                     : Santas update gift progress (Chosen -> Delivered)
    Phase 3 — Final Santa Reveal     : Final Reveal date arrives on Gift Exchange Day
                                     : Sealed "Your Secret Santa" card opens automatically
```

---

## 2. Admin Playbook (Event Owner)

### Step A — First-Time Admin Access
1. Open the app and click **Staff Portal** in the top-right header.
2. Stay on the **Admin** tab:
   - If your IT/hosting team set `ADMIN_PASSCODE`, enter that password.
   - Otherwise, on your very first visit, choose a strong Admin password (minimum 8 characters) to lock the Admin Console.

### Step B — Set Your Event Name, Budget & 3 Milestone Dates
1. Open the **Schedule & QA Testing** tab.
2. Set:
   - **Event Title** (e.g., *Accenture Holiday Secret Santa 2026*)
   - **Gift Budget** (e.g., `₹1,000 – ₹1,500`)
   - **Registration Cutoff** — Deadline for colleagues to finish signing up.
   - **Match Reveal** — Exact date and time when everyone sees their Recipient and anonymous chat unlocks.
   - **Final Santa Reveal** — Exact date and time (typically your gift exchange party) when everyone discovers who their Secret Santa was.
3. Click **Save Event Schedule**.

### Step C — Generate `ACC` Invite Codes for 300+ Colleagues (Excel Mail-Merge)
Because corporate policies typically block Excel VBA/HMAC macros, Hearth & Pine generates every colleague's unique code directly on your private server:

1. Open the **ACC Codes & Excel Guide** tab.
2. Copy your column of `@accenture.com` emails from Excel and paste them into the bulk email box (supports up to 2,000 emails per batch; any non-`@accenture.com` email is automatically filtered and listed as rejected).
3. Click **Generate Unique ACC Codes**, then click **Download Mail-Merge CSV**.
4. Open the CSV in Excel. It contains:
   - `Email` — The colleague's `@accenture.com` email
   - `UniqueCode` — Their personal one-time code (`ACC-XXXX-XXXX-XXXX`)
   - `PersonalInviteURL` — Their ready-to-click, **email-free** invite link (`https://<your-host>/?code=ACC-XXXX-XXXX-XXXX`)
   - *(Tip)* If you ever need to rebuild the URL in Excel manually, use the copyable formula shown in Admin: `="https://<your-host>/?code=" & B2`
5. Use **Outlook Mail Merge** (Word → Mailings → Start Mail Merge → E-mail Messages) or a Power Automate flow to send each colleague their individual `PersonalInviteURL` and `UniqueCode`. A ready-to-copy message template is provided right inside the Admin tab.

> **Privacy Reminder:** Never share the master CSV publicly. Each colleague should receive only their own row.

### Step D — Optional: Add Support Organisers (No Spoilers!)
1. Open the **Organisers** tab.
2. Enter a volunteer's **Full Name**, **`@accenture.com` Email**, and an **Organiser Password** (min 8 chars).
3. Organisers can log in via **Staff Portal → Organiser** to check who has registered, whether profiles are complete, and gift progress — **without ever seeing who is matched to whom**.
4. Because pairings are hidden from Organisers, they can also receive an `ACC` code, register as a regular participant, and enjoy the game without spoilers!

### Step E — Practice Before Going Live (QA Testing Tools)
Inside **Schedule & QA Testing**, you can rehearse the entire event safely:
1. Click **Seed 6 Sample Participants** (all sample accounts use PIN `248619`).
2. Use the one-click phase presets (**Registration Open**, **Match Revealed**, **Final Santa Revealed**) to preview what participants see at each stage.
3. Before sending real invites to your team, click **Reset Test Data** to clear all sample records cleanly.

### Step F — Run Matching & Manage Exceptions
1. After Registration Cutoff passes, open **Registrations & Pairings** and click **Run Auto-Assign Shuffle**.
   - Every participant is automatically paired with one Recipient, and nobody can ever draw themselves.
2. **Need to adjust a pairing** (e.g., manager/report or spouses)? Use the **Manual Swap** tool to pick two Santas and preview the swap before confirming.
3. **Colleague forgot their PIN?** Find them in the participant list, click **Reset PIN**, enter a new 6+ character temporary PIN, and share it privately. Their old sessions are automatically signed out.
4. **Backup / Reporting:** Click **Export CSV** anytime to download a spreadsheet-safe snapshot of registrations and pairings.

---

## 3. Organiser Playbook (View-Only Support Team)

1. Click **Staff Portal → Organiser** and sign in with your `@accenture.com` email and the password assigned by your Admin.
2. Use the search bar and status filters (`Not Started`, `Chosen`, `Ordered`, `Shipped`, `Delivered`) to answer common colleague questions:
   - *"Did my registration go through?"* → Search their name or email.
   - *"Who hasn't ordered their gift yet before the deadline?"* → Filter by `Not Started` or `Chosen`.
   - *"Is my phone number or profile complete?"* → Check the **Profile** status indicator.
3. If a colleague needs a PIN reset or pairing swap, escalate to the **Admin** (Organisers intentionally have read-only access with zero edit or pairing visibility).

---

## 4. Participant Guide (For Colleagues)

### First-Time Registration
1. Click your personal invite link from your organizer's email (`https://<your-host>/?code=ACC-XXXX-XXXX-XXXX`), or open the app URL directly.
   - *Note:* For your privacy, the app immediately clears the `?code=...` text from your browser's address bar once loaded.
2. Enter your **`@accenture.com`** email address and click **Continue**.
3. Enter your **one-time `ACC` invite code** (already pre-filled if you clicked your personal link; masked for shoulder-surfing protection — click the eye icon to verify it) and click **Verify Invite Code**.
4. Fill out your **7 profile fields**:
   - **Full Name**
   - **Work Email** (locked to your verified `@accenture.com` address)
   - **Phone Number** (10–15 digits, for courier delivery)
   - **Delivery Address** (home address or office desk/tower drop-off details)
   - **Gift Wishes** (ideas within the event budget)
   - **Preferences & Allergies** (sizes, dietary notes, colors, things to avoid)
   - **Hobbies & Interests** (gives your Santa creative inspiration)
5. Create a **Secret PIN** (6–32 characters; avoid obvious sequences like `123456` or `111111`) and save it somewhere private.

### Returning Sign-In
1. Open the app, enter your **`@accenture.com`** email, and click **Continue**.
2. The app recognizes your account and asks for your **Secret PIN**.
3. Forgot your PIN? Contact your event Admin for a quick reset.

### Inside Your Workspace
- **Column 1 — My Profile & Gift Status**: Edit your wishes or delivery address anytime (your Secret Santa automatically sees updates!), and track your own gifting progress from *Not Started* to *Delivered*.
- **Column 2 — My Recipient & Sealed Santa Card**:
  - Before Match Reveal: Shows a live countdown until matches open.
  - After Match Reveal: Displays your assigned **Recipient's** full profile, wishes, and delivery address.
  - At the bottom sits your sealed **Your Secret Santa** card — it stays locked until the Final Santa Reveal date.
- **Column 3 — Anonymous Live Chat**:
  - Switch between **My Recipient** (ask your Recipient clarifying questions as *Secret Santa*) and **My Santa** (reply to your Santa without knowing who they are).
  - **Accidental Self-Reveal Guard**: If you accidentally type your own name, email, or phone number when messaging your Recipient, the app pauses and asks you to confirm or edit before sending so you don't spoil the surprise!
