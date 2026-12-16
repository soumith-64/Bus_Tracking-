---
name: deploy
description: Build, verify, and deploy Smart College Bus Tracking to Hostinger Cloud Startup (Node.js PWA) and Firebase (Firestore rules, Cloud Functions, indexes).
---

# Deploy Skill — Smart College Bus Tracking

## Prerequisites
1. Ensure `.env.local` / production env vars from `.env.example` are configured on Hostinger hPanel and Firebase.
2. Verify all quality gates pass locally before deploying:
   ```bash
   npm run lint
   npm run typecheck
   npm run design-audit
   npm run test:unit
   npm run build
   ```

## Option A: Deploy Next.js PWA to Hostinger Cloud Startup (Node.js App)
1. Build the standalone Next.js bundle:
   ```bash
   npm run build:hostinger
   ```
   This builds `apps/web` in `output: 'standalone'` mode and packages `dist-hostinger/` with `server.js`, `.next/static`, `public/`, and `package.json`.
2. Upload or connect your GitHub repository in **Hostinger hPanel → Websites → Node.js**:
   - **Node version**: 20+ (or 22+)
   - **Build command**: `npm ci && npm run build --workspace=apps/web`
   - **Start command**: `node apps/web/.next/standalone/apps/web/server.js` (or `npm run start --workspace=apps/web`)
   - **Environment variables**: Copy every key from `.env.example`.
3. Configure the nightly 7-day location cleanup cron job in **Hostinger hPanel → Advanced → Cron Jobs** (if running on Firebase Spark without Blaze Cloud Functions):
   - Schedule: `0 2 * * *` (daily at 02:00)
   - Command: `curl -fsS -X POST -H "Authorization: Bearer $CLEANUP_CRON_SECRET" https://<your-domain>/api/cron/cleanup-locations`

## Option B: Deploy Firebase Backend (Rules, Indexes, Cloud Functions)
1. Authenticate Firebase CLI (or set `FIREBASE_TOKEN` / `GOOGLE_APPLICATION_CREDENTIALS` in CI):
   ```bash
   npx firebase-tools login
   npx firebase-tools use <your-firebase-project-id>
   ```
2. Deploy Firestore rules & indexes:
   ```bash
   npx firebase-tools deploy --only firestore:rules,firestore:indexes --non-interactive
   ```
3. Deploy Cloud Functions (ETA, FCM alerts, parent invite code redemption, nightly 7-day cleanup — requires Blaze plan):
   ```bash
   npm run build --workspace=functions
   npx firebase-tools deploy --only functions --non-interactive
   ```

## Post-Deploy Verification
1. Open the production URL on mobile (390×844) and desktop (1440×900).
2. Verify `/manifest.webmanifest` and service worker registration (PWA installable).
3. Verify zero console errors and test the Demo Quick-Login flow (Driver starts trip → Student & Parent see live movement within 10 s).
