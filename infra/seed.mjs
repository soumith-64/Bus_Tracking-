#!/usr/bin/env node
/**
 * Seeds 3 demo routes, 15 stops, 3 buses, 3 drivers, active/scheduled trips, notices, and demo parent code WW4829.
 * Usage:
 *   node infra/seed.mjs --dry-run    # Validates seed payload locally
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node infra/seed.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const isDryRun = process.argv.includes('--dry-run');

async function main() {
  const sharedPath = path.join(process.cwd(), 'packages/shared/dist/index.js');
  if (!fs.existsSync(sharedPath)) {
    console.log('Seed info: packages/shared not built yet; build with `npm run build --workspace=packages/shared`.');
    return;
  }

  const shared = await import(sharedPath);
  const state = shared.createInitialDemoState();
  const totalStops = state.routes.reduce((sum, r) => sum + r.stops.length, 0);

  console.log(
    `Seed dataset ready (isDemo=true): ${state.routes.length} routes, ${totalStops} stops, ${state.buses.length} buses, ${state.drivers.length} drivers, ${state.trips.length} trips, parent code ${state.parentLinks[0]?.code ?? 'WW4829'}.`
  );

  if (isDryRun) {
    return;
  }

  if (!process.env.FIRESTORE_EMULATOR_HOST && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.log(
      'No FIRESTORE_EMULATOR_HOST or GOOGLE_APPLICATION_CREDENTIALS set — app will serve deterministic DemoStore locally.'
    );
    return;
  }

  const { initializeApp, getApps } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const app = getApps()[0] ?? initializeApp({ projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'demo-bus-track' });
  const db = getFirestore(app);
  const batch = db.batch();

  for (const route of state.routes) {
    batch.set(db.collection('routes').doc(route.id), route);
    for (const stop of route.stops) {
      batch.set(db.collection('stops').doc(stop.stopId), {
        id: stop.stopId,
        name: stop.name,
        landmark: stop.landmark ?? '',
        lat: stop.location.lat,
        lng: stop.location.lng,
        routeIds: [route.id],
        isDemo: true,
      });
    }
  }
  for (const bus of state.buses) {
    batch.set(db.collection('buses').doc(bus.id), bus);
  }
  for (const driver of state.drivers) {
    batch.set(db.collection('drivers').doc(driver.id), driver);
  }
  for (const trip of state.trips) {
    batch.set(db.collection('trips').doc(trip.id), trip);
  }
  for (const notice of state.notices) {
    batch.set(db.collection('notices').doc(notice.id), notice);
  }
  for (const link of state.parentLinks) {
    batch.set(db.collection('parentLinks').doc(link.code), link);
  }
  for (const user of state.users) {
    batch.set(db.collection('users').doc(user.uid), user);
  }

  await batch.commit();
  console.log('✅ Seeded Firestore with 3 routes, 15 stops, 3 buses, and demo accounts.');
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
