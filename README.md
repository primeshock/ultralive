# Ultra Live

Multi-tenant SaaS virtual classroom & live streaming platform (Skyroom / Alocom / Adobe Connect model) built on **Node.js + Express + MongoDB + Socket.io + LiveKit SFU/Ingress/Egress** and **Next.js 16 + React 19 + Tailwind v4**.

---

## Quick Install (Fresh Ubuntu 22.04+ / Debian 12+ Server)

Run as `root` on any fresh VPS to install Node.js 22, MongoDB 7, Docker + LiveKit SFU/Ingress/Egress, Nginx, Let's Encrypt SSL, PM2, and the `ultralive` CLI automatically:

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/primeshock/ultralive/koosha-live-v2/install.sh)
```

### Non-Interactive / Custom Options
```bash
# Install directly with a domain & Let's Encrypt SSL
bash <(curl -fsSL https://raw.githubusercontent.com/primeshock/ultralive/koosha-live-v2/install.sh) \
  --domain example.com --email admin@example.com

# Useful flags:
#   --domain example.com    Configure domain + automatic Let's Encrypt SSL
#   --email you@mail.com    Let's Encrypt contact e-mail
#   --owner-user NAME       Initial master owner username (default: admin)
#   --owner-pass PASS       Initial master owner password (min 8 chars)
#   --no-ufw                Skip UFW firewall setup (for cloud firewalls)
#   --skip-egress           Skip LiveKit Egress container (saves RAM on 1-vCPU VPS)
#   --fresh                 Backup existing DB, wipe, and perform a clean install
#   --yes                   Non-interactive mode (uses defaults / generates password)
```

> **Note:** Re-running the installer on an existing Ultra Live server preserves your database and updates in place. Custom Nginx routes placed in `/etc/nginx/ultralive-custom/*.conf` are automatically preserved across `ultralive domain` and `ultralive ssl`.

---

## 1. Architecture & Stack

| Layer | Technology | Path |
| :--- | :--- | :--- |
| **Backend API & Realtime** | Node.js, Express 4, Mongoose 8 (`maxPoolSize: 50`), Socket.io 4, `livekit-server-sdk@2.19` | `unlimited-stream-backend/` |
| **Frontend App** | Next.js 16.3 (`--webpack`), React 19.2, Tailwind v4, `livekit-client@2.22`, `pdfjs-dist` | `unlimited-stream-front/` |
| **Media & Recording** | LiveKit SFU + RTMP Ingress + Room Composite Egress + Redis (Docker, `network_mode: host`) | `/opt/livekit` |
| **Server CLI & Ops** | Bash CLI (`ultralive`), atomic side-build `update.sh`, PM2 (`ecosystem.config.js`), Nginx | `deploy/ultralive`, `update.sh`, `install.sh` |
| **Load Testing** | Controlled LiveKit student simulator | `load-test/` |

**Streaming Modes:**
- **Desktop Room (Default):** Interactive WebRTC classroom (cameras, mics, screen share, whiteboard + PDF annotations, file sharing, polls/quizzes, hand-raise queue, quick reactions, recording).
- **Studio Room (Plan + Class Gated):** `OBS -> LiveKit RTMP Ingress -> LiveKit SFU -> Browser` with live chat, polls, files, and host-initiated student calls. Legacy RTMP/HLS (`node-media-server`) remains as rollback code only.

---

## 2. Completed Phases (Status Report)

| Phase | Scope | Key Files | Status |
| :--- | :--- | :--- | :--- |
| **Phase 1** | **Unified `Ultra Live` Branding** — Replaced legacy `Koosha` strings across UI, metadata, docs, and load-test runner (preserving infra/env backward compatibility). | `front/src/app/layout.js`, `load-test/runner.js`, `backend/src/services/loadTestJobs.js` | Done |
| **Phase 2** | **Multi-Tenant SaaS Plans & Studio Gating** — Added `Organization.plan` (`maxStudents`, `maxConcurrentWebcams`, `maxClasses`, `maxConcurrentUsers`, `allowStudioMode`, `allowRecording`, `expiresAt`) and `Class.studioEnabled`. Enforced server-side on student/class creation, webcam grants, mode switch, and OBS ingress. | `models/Organization.js`, `models/Class.js`, `utils/orgPlan.js`, `routes/organization.routes.js`, `components/organization-management.jsx`, `components/meeting/mode-switch.jsx` | Done |
| **Phase 3** | **Organization Panel & Per-Class Roles** — Per-class operator assignment (`adminIds`), permanent presenters (`presenterUserIds`), student editing (name, phone, password reset), bulk group enrollment, strict tenant isolation. | `routes/organization-management.routes.js`, `utils/streamTarget.js`, `routes/phase2.routes.js`, `components/organization-workspace.jsx` | Done |
| **Phase 4** | **Unified 2-Mode Class Access & Guest Entry** — Consolidated fragmented access fields into 2 clean modes: *Members Only* vs *Guest Open* (display name required, optional mandatory mobile `09xxxxxxxxx` stored privately in DB, optional guest self-rename toggle). Synced Main Admin Panel with Desktop & Studio in-room AccessPanel. | `routes/session.routes.js`, `routes/admin.routes.js`, `app/channel/[username]/page.js`, `components/meeting/rail.jsx`, `components/management-panel.jsx` | Done |
| **Phase 5** | **IP Logging, 3-Dot Info Menu & CSV Export** — Proxy-safe IP extraction (`clientIp.js`), per-session attendance metadata (`ip`, `phone`, `isGuest`, `userAgent`), staff-only 3-dot participant info & live rename menu, per-session UTF-8 BOM CSV export. | `utils/clientIp.js`, `utils/participantMeta.js`, `models/RoomSession.js`, `models/Attendance.js`, `components/meeting/panels.jsx`, `routes/phase2.routes.js` | Done |
| **Phase 6** | **Global "Allow All Microphones" & Presenter Fixes** — Adobe Connect-style room-wide mic toggle synced across existing & joining users; presenters retain mic/cam/screen rights across refreshes/reconnects; fixed mic-only acquisition when camera is unavailable. | `services/livekit.js`, `routes/livekit.routes.js`, `routes/meeting.routes.js`, `components/meeting/meeting-room.jsx` | Done |
| **Phase 7** | **Polls Above Chat & Staff Voting** — Pinned collapsible poll/quiz card above chat for all roles in Desktop & Studio rooms; enabled other admins/staff to vote (`staff:<userId>`) while viewing live stats. | `routes/poll.routes.js`, `components/meeting/class-poll.jsx`, `meeting-room.jsx`, `studio-room.jsx` | Done |
| **Phase 8** | **Competitive Classroom Features** — Room Lock (`roomLocked`), one-click Mute All, single-device enforcement for org students, `maxConcurrentUsers` cap, multi-user whiteboard grant (`boardWriters`), FIFO numbered hand-raise queue (`#1, #2...`), quick reactions (`👏 👍 ❤️ ❓`), and optional in-class Mic/Cam Test modal. | `routes/meeting.routes.js`, `routes/livekit.routes.js`, `components/meeting/device-test-modal.jsx`, `room-header.jsx`, `panels.jsx` | Done |
| **Scale & Admin Redesign** | **High-Scale Prep, Tests & `framed-sheet` Admin UI** — Mongo pool (`maxPoolSize: 50`), `/api/classes/overview` aggregate, redesigned Admin & Server Console using `tasteskill v2` (`framed-sheet`), fixed Load Testing channel bug (`slug`), added `npm test` backend unit suite (9/9 passing), hardened one-click `update.sh`, added `ultralive reset-username` CLI. | `config/db.js`, `tests/unit.test.js`, `app/globals.css`, `components/management-panel.jsx`, `deploy/ultralive`, `update.sh`, `routes/system.routes.js` | Done |
| **Phase 8.5** | **UI Cohesion, Diagnostics, Network Popover, Chat Reactions & Noise Cancellation** — Distinct Diagnostics icon & modal, clickable Ping/Jitter/Packet-Loss popover, Instagram-style chat reaction bubble with admin toggle, built-in Noise Suppression / Echo Cancellation / Auto-Gain, IP-based moderation ban & People-tab moderation drawer, non-mirrored camera, speaker output mute toggle, visible participant count pill. | `meeting-room.jsx`, `room-header.jsx`, `panels.jsx`, `tiles.jsx`, `device-test-modal.jsx`, `moderation.js` | Done |
| **Stability & Deep Debugging** | **7-Issue Stability & Feature Pass** — Fixed Guest Access auth/caching/HTTPS cookie bug, eliminated blocking middleware & SSR `/api/site` latency, Socket.IO & LiveKit reconnection hardening, server-authoritative 30-min empty-room lifecycle (`classLifecycle.js`, class stays open when admin leaves), screen-share system/tab audio + autoplay unlock, inline whiteboard text box (no `window.prompt`), separate Pointer vs Select/Move/Resize tool with 4-corner handles, and admin-controlled multi-device support with race-safe auto-numbering (`Guest`, `Guest 2`, ...). | `classLifecycle.js`, `multiDevice.js`, `annotated-surface.jsx`, `board-store.js`, `use-room.js`, `middleware.js`, `layout.js`, `livekit.routes.js`, `session.routes.js` | Done |
| **RBAC, Timer & Installer** | **Unified RBAC, Classroom-First Personnel UI, Timer & Multi-Server Installer** — Single-source-of-truth `rbac.js` isolating Classroom Admins (`ADMIN_L2`) & Presenters (`PRESENTER`) strictly per classroom across HTTP, Socket.IO, and LiveKit; 2-step Classroom-First Personnel UI separated from System Admins (`ORGANIZATION_OWNER` / `ADMIN_L1`); server-authoritative `classStartedAt` timer; browser-synced fullscreen toggle; hardened `install.sh` + `/etc/nginx/ultralive-custom/*.conf`. | `utils/rbac.js`, `organization-management.routes.js`, `organization-workspace.jsx`, `room-header.jsx`, `stage.jsx`, `install.sh`, `deploy/ssl-lib.sh` | Done |

---

## 3. Remaining Roadmap (Next Phases)

### Phase 9 — Server & Admin Security Hardening (Isolated Admin Access)
- **Decouple Admin Portal from Public Site:** Move admin/owner login off the main public domain/routes (e.g., dedicated subdomain or secret path + IP allowlist / Nginx basic auth / optional 2FA TOTP) so admin panels are never discoverable from the public marketing site.
- **Endpoint Rate Limiting & Brute-Force Protection:** Strict rate limits on `/api/auth/login`, `/api/session/guest/:channel`, `/api/session/join`, `/api/livekit/token`, and `/api/livekit/monitor-token/:token`.
- **Full Security Audit:** Verify zero IDOR across all routes, enforce `COOKIE_SECURE=true` + HTTPS/WSS in production, HTTP security headers (CSP, HSTS), token invalidation on password change (`tokenVersion`), and automated SSH/UFW/Fail2Ban hardening in `deploy/`.

### Phase 10 — Public SaaS Sales & Organization Marketing Website
- **Dedicated Commercial Landing Page (`/`):** Product showcase, live classroom feature highlights, transparent SaaS subscription tiers (aligned with `Organization.plan` quotas), organization onboarding / demo request flow, and customer login portal separated from internal Super Admin routes.
- **Self-Serve / Billing Readiness:** Plan comparison, invoice/subscription renewal workflow, and automated organization provisioning hooks.

---

## 4. Compact File Map (Token-Efficient Reference)

```text
deploy/ultralive                 Server CLI (status, logs, update, ssl, domain, backup, restore, reset-owner, reset-username, doctor, tune)
update.sh                        Zero-downtime atomic update (backup -> lockfile clean -> ff-only pull -> side build -> swap -> PM2 reload -> health check + auto-rollback)
install.sh                       Fresh Ubuntu/Debian installer (Node, Mongo, Docker LiveKit/Ingress/Egress, Nginx, SSL, PM2)
unlimited-stream-backend/
  src/app.js                     Express mount + trust proxy + middleware
  src/config/db.js               MongoDB connection pool (maxPoolSize: 50)
  src/models/                    Organization, Class, User, Student, StudentGroup, ClassEnrollment, RoomSession, LiveSession, Attendance, Poll, Recording, SiteSettings
  src/routes/                    organization, organization-management, phase2, admin, session, meeting, livekit, poll, pollVote, system, master, auth
  src/services/                  livekit.js, chat.js, moderation.js, classLifecycle.js, backup.js, loadTestJobs.js
  src/utils/                     rbac.js, multiDevice.js, orgPlan.js, clientIp.js, participantMeta.js, streamTarget.js, classAccess.js, joinToken.js
  scripts/                       seed-owner.js, reset-owner-username.js, backup.js, restore.js
  tests/                         unit.test.js (npm test — 9/9), moderation.integration.js (npm run test:integration)
unlimited-stream-front/
  src/app/                       admin/, channel/[username]/, monitor/[token]/, login/, student/, layout.js, globals.css
  src/components/                management-panel.jsx, organization-management.jsx, organization-workspace.jsx, system-panel.jsx
  src/components/meeting/        meeting-room.jsx, studio-room.jsx, rail.jsx, room-header.jsx, panels.jsx, class-poll.jsx, mode-switch.jsx, device-test-modal.jsx, annotated-surface.jsx
  src/lib/                       api.js, auth-context.jsx, socket.js, livekit-settings.js, livekit-stats.js
```

---

## 5. Operations, CLI & Verification

### Server CLI (`sudo ultralive`)
```bash
sudo ultralive                 # Interactive menu
sudo ultralive status          # CPU, RAM, Disk, PM2, Docker, SSL expiry
sudo ultralive update          # Safe zero-downtime update with auto-rollback
sudo ultralive reset-owner     # Reset owner password
sudo ultralive reset-username  # Change owner username in-place
sudo ultralive tune            # Raise ulimit / Nginx limits for 300+ users
sudo ultralive doctor          # Deep LiveKit, Egress, WSS & limits check
sudo ultralive backup          # Full DB + media archive to /root/ultralive-backups
```

### One-Click Panel Update
Enable `ALLOW_PANEL_UPDATE=true` in `unlimited-stream-backend/.env`. In **Admin Panel -> سیستم و بکاپ**, clicking **به‌روزرسانی اکنون** runs `update.sh` detached via `setsid`:
1. Backs up DB & media (`backups/pre-update-*.tar.gz`, keeping last 5).
2. Cleans auto-modified `package-lock.json` and fast-forwards `origin/<branch>`.
3. Installs dependencies and builds Next.js in `.next-build` while the live site stays online.
4. Atomically swaps `.next`, reloads PM2, updates `/usr/local/bin/ultralive`, and verifies `http://127.0.0.1:5050/api/health`. Automatically rolls back on any failure.

### Local Verification Commands
```bash
# Backend unit tests & load check
cd unlimited-stream-backend && npm test && node -e "require('./src/app.js'); console.log('OK')"

# Frontend lint & production build
cd unlimited-stream-front && npm run lint && npm run build
```

---

## 6. Security & Agent Rules
- Never commit `.env`, `/opt/livekit/.keys`, passwords, JWT/WP/LiveKit secrets, or `.taste-skill/`.
- Never run `git reset --hard` on production VPS.
- Always enforce `organizationId` scoping on every query and mutation.
- Run `npm test`, `npm run lint`, and `npm run build` before pushing.
