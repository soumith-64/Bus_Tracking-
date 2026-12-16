# Smart College Bus Tracking — Team Winter Warriors

An installable Progressive Web App (PWA) for **Anna Engineering College, Chennai** that tells students and parents **where their college bus is**, **whether it has left**, and **when it will arrive**, without waiting outside too long or calling drivers while they drive.

---

## Key Features by Role

- **Student (`/student`)** — College Google sign-in (or demo login), one-time route + boarding stop selection, large status card (`Not started` / `Left college` / `N stops away` / `Arriving` / `Arrived` / `Delayed`) with smooth live ETA countdown, muted live map with gliding rotating bus marker, stop timeline with bouncing *"Your stop"* pin, smart push alerts (`Bus started`, `10 min away`, `Delay > 10 min`, `Route change/breakdown`), and 6-character Parent Invite Code generator.
- **Parent (`/parent`)** — Join with a 6-character code from their child (no college email required), read-only view of their child's linked route status, live map, stop timeline, and a dedicated **"Reached college"** alert toggle.
- **Driver (`/driver`)** — Oversized stationary-only controls (`Start Trip`, `Pause / Resume`, `Report Delay` with 4 presets: `Traffic`, `Breakdown`, `Weather`, `Roadblock`, `End Trip`), always-visible live GPS privacy indicator, battery-friendly 6 s GPS throttling with 45 s stationary auto-pause, and IndexedDB offline GPS queue with exponential-backoff retry.
- **Transport Office Admin (`/admin`)** — Clearly labelled demo data banner (`3 routes`, `15 stops`, `3 buses`), live 3-bus fleet dashboard, interactive Leaflet map editor to place/reorder stops, bus/driver/timetable assignment, route notice broadcasting, and On-Time % / Average Delay reports.
- **Privacy & Ethics (`/privacy`)** — Bus GPS is recorded **only** during active trips, halts immediately on **End Trip**, and is automatically purged after **7 days** via Firestore TTL + nightly scheduled cleanup. Zero ads, zero dark patterns, zero student/parent location tracking.

---

## Architecture & Data Flow

### System Architecture
![System Architecture](docs/architecture.svg)

### Realtime Telemetry, ETA & Privacy Data Flow
![Realtime Data Flow](docs/data-flow.svg)

---

## Screenshots & Live Animation Preview

### Live Bus-on-Road Loader & Map Gliding
- Screen recording: [docs/bus-loader-and-map.webm](docs/bus-loader-and-map.webm)
- Animated preview (when Pillow is available): [docs/bus-loader-and-map.gif](docs/bus-loader-and-map.gif)

| Desktop — Student View (`1440×900`) | Mobile — Student View (`390×844`) |
| --- | --- |
| ![Student Desktop](docs/screenshots/desktop-student.png) | ![Student Mobile](docs/screenshots/mobile-student.png) |

| Desktop — Driver Console | Desktop — Transport Office Admin |
| --- | --- |
| ![Driver Desktop](docs/screenshots/desktop-driver.png) | ![Admin Desktop](docs/screenshots/desktop-admin.png) |

---

## Demo Accounts & Presentation Script

Demo data (`isDemo: true`) is pre-seeded for **3 Chennai corridors** (`OMR IT Corridor Express`, `Tambaram GST Express`, `Velachery – Adyar Loop`), **15 stops**, and **3 buses** (`BUS-01`–`BUS-03`):

| Role | Route / Entry | Demo Credential / Access |
| --- | --- | --- |
| **Student** | `/student` | `student@annaeng.edu.in` (or click **Open Student Demo**) |
| **Parent** | `/parent` | Invite code: **`WW4829`** (no college email needed) |
| **Driver** | `/driver` | `driver1@annaeng.edu.in` (`BUS-01` · OMR Express) |
| **Admin** | `/admin` | `admin@annaeng.edu.in` (clearly labelled **Demo Data Active**) |

See [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) for the 5-minute live presentation walkthrough (Design Thinking Prototype & Test phase).

---

## One-Command Local Setup

```bash
# 1. Install dependencies
npm install

# 2. Run locally with seeded demo data (creates .env.local automatically)
npm run dev:local
```

Open `http://localhost:3000`. Driver actions in `/driver` sync in real time (< 1 s) to `/student`, `/parent`, and `/admin` across browser tabs.

### Optional: Local Firebase Emulator Suite
Requires Java JDK 21+ and `firebase-tools`:
```bash
npx firebase-tools emulators:start --config infra/firebase.json
# In a second terminal:
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node infra/seed.mjs
NEXT_PUBLIC_DEMO_MODE=false NEXT_PUBLIC_USE_EMULATORS=true npm run dev
```

---

## Environment Variables

Copy `.env.example` to `.env.local` (never commit secrets):

| Variable | Scope | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_FIREBASE_*` | Client | Firebase Web SDK config + `VAPID_KEY` for Web Push |
| `NEXT_PUBLIC_DEMO_MODE` | Client | `true` for local deterministic demo store; `false` for live Firebase |
| `NEXT_PUBLIC_USE_EMULATORS` | Client | `true` to connect Auth (`9099`) & Firestore (`8080`) emulators |
| `NEXT_PUBLIC_COLLEGE_NAME` | Client | College name shown in header, privacy policy, and footer |
| `NEXT_PUBLIC_TRANSPORT_OFFICE_EMAIL` / `_PHONE` | Client | Transport office contact in footer |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Server only | Admin SDK credentials for Hostinger cron/server endpoints |
| `CLEANUP_CRON_SECRET` | Server only | Bearer token authenticating nightly `POST /api/cron/cleanup-locations` |

---

## Quality Gates & Verification Commands

```bash
npm run design-audit   # Enforces zero blue/purple/indigo, zero gradients/glassmorphism/AI-slop
npm run typecheck      # Strict TypeScript check across all 4 workspaces
npm run lint           # ESLint (--max-warnings=0)
npm run test:unit      # Vitest unit tests (ETA engine, schemas, offline queue, Cloud Functions)
npm run test:rules     # Firestore Security Rules verification
npm run test:e2e       # Playwright E2E suite on Mobile (390x844) & Desktop (1440x900)
npm run build:hostinger # Standalone production bundle packaged into dist-hostinger/
```

---

## Deploying to Hostinger Cloud Startup + Firebase

Full step-by-step runbook is saved in `.agents/skills/deploy/SKILL.md`:

1. **Next.js PWA on Hostinger Cloud Startup (Node.js App)**:
   - Run `npm run build:hostinger` to produce `dist-hostinger/`.
   - In **Hostinger hPanel → Websites → Node.js**, set Node `20+`, build command `npm ci && npm run build --workspace=apps/web`, start command `node apps/web/.next/standalone/apps/web/server.js`, and configure env vars from `.env.example`.
   - In **Hostinger hPanel → Advanced → Cron Jobs**, schedule daily `0 2 * * *`:
     ```bash
     curl -fsS -X POST -H "Authorization: Bearer $CLEANUP_CRON_SECRET" https://<your-domain>/api/cron/cleanup-locations
     ```
2. **Firebase Backend (Rules, Indexes, Cloud Functions)**:
   ```bash
   npx firebase-tools login
   npx firebase-tools use <your-firebase-project-id>
   npx firebase-tools deploy --only firestore:rules,firestore:indexes --non-interactive
   npm run build --workspace=functions
   npx firebase-tools deploy --only functions --non-interactive
   ```

---

**Smart College Bus Tracking — Team Winter Warriors** · Anna Engineering College, Chennai · [Privacy Policy](/privacy) · `transport@annaeng.edu.in`
