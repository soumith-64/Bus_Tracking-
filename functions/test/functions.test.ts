import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  createInitialDemoState,
  DEFAULT_NOTIFICATION_PREFERENCES,
  SEVEN_DAYS_MS,
  type AlertType,
  type BusRoute,
  type LocationFix,
  type NotificationLogEntry,
  type ParentLink,
  type Trip,
  type UserProfile,
} from '@bus-track/shared';
import {
  buildAlertIdempotencyKey,
  cleanupExpiredLocationsHandler,
  dispatchAlertIfNew,
  generateParentInviteCodeHandler,
  handleNoticeCreatedForAlerts,
  handleTripUpdateForAlerts,
  processLocationUpdate,
  redeemParentInviteCodeHandler,
  type AlertDispatchDeps,
  type AlertRecipient,
  type AlertStore,
  type CleanupStore,
  type EtaStore,
  type ParentAuthAdapter,
  type ParentCustomClaims,
  type ParentLinkDeps,
  type ParentLinkStore,
  type PushMessage,
  type PushSender,
  type TripEtaPatch,
} from '../src/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RULES_PATH = path.resolve(__dirname, '../../infra/firestore.rules');

// ============================================================================
// In-Memory Test Doubles (Zero external network / emulator required)
// ============================================================================

function createInMemoryAlertDeps(recipients: AlertRecipient[]) {
  const logs = new Map<string, NotificationLogEntry>();
  const sentPushes: Array<{ tokens: string[]; message: PushMessage }> = [];

  const store: AlertStore = {
    async claimNotificationLog(idempotencyKey, entry) {
      if (logs.has(idempotencyKey)) {
        return false;
      }
      logs.set(idempotencyKey, entry);
      return true;
    },
    async listSubscribedRecipients(routeId) {
      if (routeId === 'all') {
        return recipients.filter(
          (r) => r.role === 'student' || r.role === 'parent'
        );
      }
      return recipients.filter((r) => r.routeId === routeId);
    },
  };

  const pushSender: PushSender = {
    async sendMulticast(tokens, message) {
      sentPushes.push({ tokens: [...tokens], message });
      return { successCount: tokens.length, failureCount: 0 };
    },
  };

  const deps: AlertDispatchDeps = { store, pushSender };
  return { deps, logs, sentPushes };
}

function createInMemoryEtaStore(initialTrips: Trip[], initialRoutes: BusRoute[]) {
  const trips = new Map<string, Trip>(initialTrips.map((t) => [t.id, { ...t }]));
  const routes = new Map<string, BusRoute>(
    initialRoutes.map((r) => [r.id, { ...r }])
  );
  const patches: Array<{ tripId: string; patch: TripEtaPatch }> = [];

  const etaStore: EtaStore = {
    async getTrip(tripId) {
      const found = trips.get(tripId);
      return found ? { ...found } : null;
    },
    async getRoute(routeId) {
      const found = routes.get(routeId);
      return found ? { ...found } : null;
    },
    async updateTrip(tripId, patch) {
      const current = trips.get(tripId);
      if (!current) {
        throw new Error(`Trip ${tripId} not found`);
      }
      patches.push({ tripId, patch });
      trips.set(tripId, {
        ...current,
        currentLocation: patch.currentLocation,
        lastPassedStopIndex: patch.lastPassedStopIndex,
        nextStopIndex: patch.nextStopIndex,
        stopEtas: patch.stopEtas,
        status: patch.status,
        reachedCollege: patch.reachedCollege,
        offRoute: patch.offRoute,
        updatedAt: patch.updatedAt,
      });
    },
  };

  return { etaStore, trips, routes, patches };
}

function createInMemoryParentLinkDeps(seed?: {
  users?: Array<Partial<UserProfile> & { uid: string }>;
  links?: ParentLink[];
  codeGenerator?: () => string;
}) {
  const users = new Map<string, Partial<UserProfile>>(
    (seed?.users ?? []).map((u) => [u.uid, { ...u }])
  );
  const links = new Map<string, ParentLink>(
    (seed?.links ?? []).map((l) => [l.code, { ...l }])
  );
  const claimsByUid = new Map<string, ParentCustomClaims>();

  const store: ParentLinkStore = {
    async getUser(uid) {
      const u = users.get(uid);
      return u ? { ...u } : null;
    },
    async createParentLink(link) {
      if (links.has(link.code)) {
        return false;
      }
      links.set(link.code, { ...link });
      return true;
    },
    async updateStudentInviteCode(studentUid, code, updatedAt) {
      const existing = users.get(studentUid) ?? { uid: studentUid };
      users.set(studentUid, {
        ...existing,
        parentInviteCode: code,
        createdAt: existing.createdAt ?? updatedAt,
      });
    },
    async getParentLink(code) {
      const l = links.get(code);
      return l ? { ...l } : null;
    },
    async markParentLinkRedeemed(code, parentUid) {
      const existing = links.get(code);
      if (existing) {
        links.set(code, { ...existing, parentUid });
      }
    },
    async upsertParentUser(parentUid, profile) {
      const existing = users.get(parentUid);
      users.set(parentUid, {
        ...existing,
        uid: profile.uid,
        role: profile.role,
        name: profile.name,
        routeId: profile.routeId,
        stopId: profile.stopId,
        linkedStudentId: profile.linkedStudentId,
        notifications:
          existing?.notifications ?? DEFAULT_NOTIFICATION_PREFERENCES,
        locale: existing?.locale ?? 'en',
        createdAt: existing?.createdAt ?? profile.updatedAt,
      });
    },
  };

  const auth: ParentAuthAdapter = {
    async setParentClaims(uid, claims) {
      claimsByUid.set(uid, { ...claims });
    },
  };

  const deps: ParentLinkDeps = {
    store,
    auth,
    codeGenerator: seed?.codeGenerator,
  };

  return { deps, users, links, claimsByUid };
}

// ============================================================================
// 1. ETA Engine & processLocationUpdate Tests
// ============================================================================

describe('processLocationUpdate (ETA engine)', () => {
  it('snaps GPS fix to route, recomputes stop ETAs, updates trip, and triggers approaching-10m alert', async () => {
    const demo = createInitialDemoState();
    const route = demo.routes[0]!;
    const trip = demo.trips.find((t) => t.routeId === route.id)!;
    const targetStop = route.stops[2]!; // Stop 3 (Taramani Link Road)
    const approachingPoint = route.polyline[9]!; // Shortly before Stop 3

    const { etaStore, trips } = createInMemoryEtaStore([trip], [route]);
    const { deps: alertDeps, logs, sentPushes } = createInMemoryAlertDeps([
      {
        uid: 'student-1',
        role: 'student',
        routeId: route.id,
        stopId: targetStop.stopId,
        fcmTokens: ['tok-student-1'],
        notifications: DEFAULT_NOTIFICATION_PREFERENCES,
      },
      {
        uid: 'parent-1',
        role: 'parent',
        routeId: route.id,
        stopId: targetStop.stopId,
        fcmTokens: ['tok-parent-1'],
        notifications: DEFAULT_NOTIFICATION_PREFERENCES,
      },
    ]);

    const nowTs = 1_750_000_000_000;
    const fix: LocationFix = {
      id: 'loc-1',
      tripId: trip.id,
      busId: trip.busId,
      routeId: route.id,
      driverId: trip.driverId,
      lat: approachingPoint.lat,
      lng: approachingPoint.lng,
      speedKmh: 28,
      headingDeg: 10,
      accuracyM: 8,
      ts: nowTs,
      expireAt: nowTs + SEVEN_DAYS_MS,
    };

    const result = await processLocationUpdate(
      fix,
      { etaStore, alerts: alertDeps },
      nowTs
    );

    expect(result.updated).toBe(true);
    expect(result.status).toBe('active');
    expect(result.snap?.offRoute).toBe(false);
    expect(result.etaResult?.stopEtas).toHaveLength(route.stops.length);

    const updatedTrip = trips.get(trip.id)!;
    expect(updatedTrip.currentLocation?.lat).toBe(approachingPoint.lat);
    expect(updatedTrip.lastPassedStopIndex).toBe(1);
    expect(updatedTrip.nextStopIndex).toBe(2);
    expect(updatedTrip.reachedCollege).toBe(false);

    const stop3Eta = updatedTrip.stopEtas.find(
      (s) => s.stopId === targetStop.stopId
    );
    expect(stop3Eta).toBeDefined();
    expect(stop3Eta!.etaMinutes).toBeGreaterThan(0);
    expect(stop3Eta!.etaMinutes).toBeLessThanOrEqual(10);

    const approachingKey = buildAlertIdempotencyKey({
      type: 'approaching_10m',
      routeId: route.id,
      tripId: trip.id,
      stopId: targetStop.stopId,
    });
    expect(logs.has(approachingKey)).toBe(true);
    expect(
      sentPushes.some((p) => p.message.data.idempotencyKey === approachingKey)
    ).toBe(true);

    // Second GPS fix near the same stop must NOT duplicate the approaching alert
    const pushCountAfterFirst = sentPushes.length;
    const secondResult = await processLocationUpdate(
      { ...fix, id: 'loc-2', ts: nowTs + 10_000 },
      { etaStore, alerts: alertDeps },
      nowTs + 10_000
    );
    expect(secondResult.updated).toBe(true);
    const matchingSecondAlert = secondResult.dispatchedAlerts.find(
      (a) => a.idempotencyKey === approachingKey
    );
    expect(matchingSecondAlert?.deduplicated).toBe(true);
    expect(sentPushes.length).toBe(pushCountAfterFirst);
  });

  it('marks trip status as arrived and dispatches reached_college alert when bus reaches campus', async () => {
    const demo = createInitialDemoState();
    const route = demo.routes[0]!;
    const trip = demo.trips.find((t) => t.routeId === route.id)!;
    const campusStop = route.stops[route.stops.length - 1]!;

    const { etaStore, trips } = createInMemoryEtaStore([trip], [route]);
    const { deps: alertDeps, logs, sentPushes } = createInMemoryAlertDeps([
      {
        uid: 'student-1',
        role: 'student',
        routeId: route.id,
        stopId: route.stops[1]!.stopId,
        fcmTokens: ['tok-student-1'],
        notifications: DEFAULT_NOTIFICATION_PREFERENCES,
      },
    ]);

    const nowTs = 1_750_000_600_000;
    const fix: LocationFix = {
      id: 'loc-arrive',
      tripId: trip.id,
      busId: trip.busId,
      routeId: route.id,
      driverId: trip.driverId,
      lat: campusStop.location.lat,
      lng: campusStop.location.lng,
      speedKmh: 6,
      headingDeg: 270,
      accuracyM: 6,
      ts: nowTs,
      expireAt: nowTs + SEVEN_DAYS_MS,
    };

    const result = await processLocationUpdate(
      fix,
      { etaStore, alerts: alertDeps },
      nowTs
    );

    expect(result.updated).toBe(true);
    expect(result.status).toBe('arrived');
    expect(result.etaResult?.reachedCollege).toBe(true);

    const updatedTrip = trips.get(trip.id)!;
    expect(updatedTrip.status).toBe('arrived');
    expect(updatedTrip.reachedCollege).toBe(true);
    expect(updatedTrip.lastPassedStopIndex).toBe(route.stops.length - 1);

    const arrivedKey = buildAlertIdempotencyKey({
      type: 'reached_college',
      routeId: route.id,
      tripId: trip.id,
    });
    expect(logs.has(arrivedKey)).toBe(true);
    expect(
      sentPushes.some((p) => p.message.data.type === 'reached_college')
    ).toBe(true);
  });

  it('ignores GPS updates for ended trips without mutating state', async () => {
    const demo = createInitialDemoState();
    const route = demo.routes[0]!;
    const endedTrip: Trip = {
      ...demo.trips[0]!,
      status: 'ended',
      endedAt: 1_750_000_000_000,
    };

    const { etaStore, patches } = createInMemoryEtaStore([endedTrip], [route]);
    const { deps: alertDeps } = createInMemoryAlertDeps([]);

    const nowTs = 1_750_000_100_000;
    const result = await processLocationUpdate(
      {
        tripId: endedTrip.id,
        busId: endedTrip.busId,
        routeId: route.id,
        driverId: endedTrip.driverId,
        lat: route.polyline[0]!.lat,
        lng: route.polyline[0]!.lng,
        speedKmh: 20,
        headingDeg: 0,
        accuracyM: 10,
        ts: nowTs,
        expireAt: nowTs + SEVEN_DAYS_MS,
      },
      { etaStore, alerts: alertDeps },
      nowTs
    );

    expect(result.updated).toBe(false);
    expect(result.reason).toBe('trip_ended');
    expect(patches).toHaveLength(0);
  });
});

// ============================================================================
// 2. Alert Fan-Out & Idempotency Tests (All 5 Alert Types)
// ============================================================================

describe('dispatchAlertIfNew (all 5 alert types + idempotency)', () => {
  const allAlertTypes: AlertType[] = [
    'trip_started',
    'approaching_10m',
    'delay_over_10m',
    'route_change',
    'reached_college',
  ];

  it('dispatches all 5 alert types and deduplicates repeat calls via notificationsLog', async () => {
    const recipients: AlertRecipient[] = [
      {
        uid: 'student-a',
        role: 'student',
        routeId: 'route-omr',
        stopId: 'stop-omr-3',
        fcmTokens: ['fcm-student-a'],
        notifications: DEFAULT_NOTIFICATION_PREFERENCES,
      },
      {
        uid: 'parent-a',
        role: 'parent',
        routeId: 'route-omr',
        stopId: 'stop-omr-3',
        fcmTokens: ['fcm-parent-a'],
        notifications: DEFAULT_NOTIFICATION_PREFERENCES,
      },
      {
        uid: 'student-muted',
        role: 'student',
        routeId: 'route-omr',
        stopId: 'stop-omr-3',
        fcmTokens: ['fcm-muted'],
        notifications: { ...DEFAULT_NOTIFICATION_PREFERENCES, enabled: false },
      },
      {
        uid: 'driver-1',
        role: 'driver',
        routeId: 'route-omr',
        stopId: null,
        fcmTokens: ['fcm-driver'],
        notifications: DEFAULT_NOTIFICATION_PREFERENCES,
      },
    ];

    const { deps, logs, sentPushes } = createInMemoryAlertDeps(recipients);

    for (const alertType of allAlertTypes) {
      const payload = {
        type: alertType,
        routeId: 'route-omr',
        tripId: 'trip-omr-01',
        stopId: alertType === 'approaching_10m' ? 'stop-omr-3' : null,
        noticeId: alertType === 'route_change' ? 'notice-01' : null,
        title: `Alert: ${alertType}`,
        body: `Body for ${alertType}`,
        nowMs: 1_750_000_000_000,
      };

      const first = await dispatchAlertIfNew(payload, deps);
      expect(first.dispatched).toBe(true);
      expect(first.deduplicated).toBe(false);
      expect(first.recipientCount).toBe(2); // student-a + parent-a (excludes muted + driver)
      expect(first.sentCount).toBe(2);
      expect(logs.has(first.idempotencyKey)).toBe(true);

      // Immediate duplicate dispatch must be blocked
      const duplicate = await dispatchAlertIfNew(payload, deps);
      expect(duplicate.dispatched).toBe(false);
      expect(duplicate.deduplicated).toBe(true);
      expect(duplicate.sentCount).toBe(0);
    }

    expect(logs.size).toBe(5);
    expect(sentPushes).toHaveLength(5);
  });

  it('triggers trip_started, delay_over_10m, reached_college, and route_change from Firestore transition handlers', async () => {
    const { deps, logs } = createInMemoryAlertDeps([
      {
        uid: 'student-1',
        role: 'student',
        routeId: 'route-omr',
        stopId: 'stop-omr-2',
        fcmTokens: ['tok-1'],
        notifications: DEFAULT_NOTIFICATION_PREFERENCES,
      },
    ]);

    // Trip started
    const startRes = await handleTripUpdateForAlerts(
      'trip-100',
      { routeId: 'route-omr', status: 'scheduled', activeDelayMinutes: 0 },
      { routeId: 'route-omr', status: 'active', activeDelayMinutes: 0 },
      deps,
      1_750_000_000_000
    );
    expect(startRes.map((r) => r.logEntry.type)).toEqual(['trip_started']);

    // Delay crosses 10m
    const delayRes = await handleTripUpdateForAlerts(
      'trip-100',
      { routeId: 'route-omr', status: 'active', activeDelayMinutes: 5 },
      {
        routeId: 'route-omr',
        status: 'delayed',
        activeDelayMinutes: 15,
        activeDelayReason: 'traffic',
      },
      deps,
      1_750_000_100_000
    );
    expect(delayRes.map((r) => r.logEntry.type)).toEqual(['delay_over_10m']);

    // Reached college
    const arriveRes = await handleTripUpdateForAlerts(
      'trip-100',
      { routeId: 'route-omr', status: 'delayed', reachedCollege: false },
      { routeId: 'route-omr', status: 'arrived', reachedCollege: true },
      deps,
      1_750_000_200_000
    );
    expect(arriveRes.map((r) => r.logEntry.type)).toEqual(['reached_college']);

    // Broadcast notice -> route_change
    const noticeRes = await handleNoticeCreatedForAlerts(
      'notice-99',
      {
        title: 'Route diversion at Madhya Kailash',
        message: 'Bus will use service road for 2 days.',
        routeId: null,
        severity: 'alert',
      },
      deps,
      1_750_000_300_000
    );
    expect(noticeRes?.dispatched).toBe(true);
    expect(noticeRes?.logEntry.type).toBe('route_change');
    expect(noticeRes?.logEntry.routeId).toBe('all');
    expect(logs.size).toBe(4);
  });
});

// ============================================================================
// 3. Parent Invite Code Generation & Redemption Tests
// ============================================================================

describe('parentLinks (generateParentInviteCode & redeemParentInviteCode)', () => {
  const nowMs = 1_750_000_000_000;

  it('generates a valid 6-char code for a student and redeems it for a parent with route-scoped custom claims', async () => {
    const { deps, users, links, claimsByUid } = createInMemoryParentLinkDeps({
      users: [
        {
          uid: 'student-uid-1',
          role: 'student',
          name: 'Kavya Subramanian',
          routeId: 'route-omr',
          stopId: 'stop-omr-3',
          notifications: DEFAULT_NOTIFICATION_PREFERENCES,
          locale: 'en',
          createdAt: nowMs - 10_000,
        },
      ],
      codeGenerator: () => 'WW4829',
    });

    const generated = await generateParentInviteCodeHandler(
      { uid: 'student-uid-1', token: { role: 'student' } },
      undefined,
      deps,
      nowMs
    );

    expect(generated.code).toBe('WW4829');
    expect(generated.routeId).toBe('route-omr');
    expect(generated.stopId).toBe('stop-omr-3');
    expect(links.get('WW4829')?.parentUid).toBeNull();
    expect(users.get('student-uid-1')?.parentInviteCode).toBe('WW4829');

    // Parent redeems without a college email (e.g., anonymous/phone auth)
    const redeemed = await redeemParentInviteCodeHandler(
      { uid: 'parent-anon-42', token: {} },
      { code: ' ww-4829 ', parentName: 'Meenakshi S.' },
      deps,
      nowMs + 60_000
    );

    expect(redeemed).toEqual({
      linked: true,
      code: 'WW4829',
      routeId: 'route-omr',
      stopId: 'stop-omr-3',
      studentUid: 'student-uid-1',
      studentName: 'Kavya Subramanian',
    });

    // Verify custom claims enforce parent role & single linked route
    expect(claimsByUid.get('parent-anon-42')).toEqual({
      role: 'parent',
      linkedRouteId: 'route-omr',
    });

    // Verify parentLink & parent user doc updated
    expect(links.get('WW4829')?.parentUid).toBe('parent-anon-42');
    expect(users.get('parent-anon-42')?.role).toBe('parent');
    expect(users.get('parent-anon-42')?.routeId).toBe('route-omr');
    expect(users.get('parent-anon-42')?.linkedStudentId).toBe('student-uid-1');
  });

  it('rejects expired invite codes with failed-precondition', async () => {
    const { deps, claimsByUid } = createInMemoryParentLinkDeps({
      links: [
        {
          code: 'EXP123',
          studentUid: 'student-uid-1',
          studentName: 'Arjun',
          routeId: 'route-tambaram',
          stopId: 'stop-tam-2',
          parentUid: null,
          createdAt: nowMs - SEVEN_DAYS_MS - 10_000,
          expiresAt: nowMs - 1_000,
          active: true,
        },
      ],
    });

    await expect(
      redeemParentInviteCodeHandler(
        { uid: 'parent-uid-2' },
        { code: 'EXP123' },
        deps,
        nowMs
      )
    ).rejects.toMatchObject({ code: 'failed-precondition' });

    expect(claimsByUid.has('parent-uid-2')).toBe(false);
  });

  it('rejects invalid invite code formats with invalid-argument', async () => {
    const { deps } = createInMemoryParentLinkDeps();

    for (const badCode of ['123', 'TOO-LONG-999', '!!!@@@', '   ']) {
      await expect(
        redeemParentInviteCodeHandler(
          { uid: 'parent-uid-3' },
          { code: badCode },
          deps,
          nowMs
        )
      ).rejects.toMatchObject({ code: 'invalid-argument' });
    }
  });

  it('rejects invite codes already redeemed by a different parent', async () => {
    const { deps } = createInMemoryParentLinkDeps({
      links: [
        {
          code: 'USED99',
          studentUid: 'student-uid-1',
          studentName: 'Arjun',
          routeId: 'route-omr',
          stopId: 'stop-omr-2',
          parentUid: 'parent-original',
          createdAt: nowMs - 10_000,
          expiresAt: nowMs + SEVEN_DAYS_MS,
          active: true,
        },
      ],
    });

    await expect(
      redeemParentInviteCodeHandler(
        { uid: 'parent-intruder' },
        { code: 'USED99' },
        deps,
        nowMs
      )
    ).rejects.toMatchObject({ code: 'already-exists' });
  });
});

// ============================================================================
// 4. 7-Day GPS Retention Cleanup Tests
// ============================================================================

describe('cleanupExpiredLocationsHandler (7-day GPS retention)', () => {
  it('deletes locations older than 7 days in batches of 450 while preserving fresh docs', async () => {
    const nowMs = 1_750_000_000_000;
    const docs = new Map<string, { ts: number; expireAt: number }>();

    // 950 expired documents: mix of expireAt <= nowMs and ts <= nowMs - 7 days
    for (let i = 0; i < 500; i += 1) {
      docs.set(`expired-by-ttl-${i}`, {
        ts: nowMs - 6 * 24 * 60 * 60 * 1000,
        expireAt: nowMs - 1_000 - i,
      });
    }
    for (let i = 0; i < 450; i += 1) {
      docs.set(`expired-by-ts-${i}`, {
        ts: nowMs - SEVEN_DAYS_MS - 1_000 - i,
        expireAt: nowMs + 60_000,
      });
    }

    // 25 fresh documents (< 7 days old)
    for (let i = 0; i < 25; i += 1) {
      docs.set(`fresh-${i}`, {
        ts: nowMs - 2 * 24 * 60 * 60 * 1000,
        expireAt: nowMs + 5 * 24 * 60 * 60 * 1000,
      });
    }

    const batchSizes: number[] = [];
    const store: CleanupStore = {
      async findExpiredLocationIds(currentNow, cutoff, limit) {
        const matched: string[] = [];
        for (const [id, doc] of docs.entries()) {
          if (doc.expireAt <= currentNow || doc.ts <= cutoff) {
            matched.push(id);
            if (matched.length >= limit) {
              break;
            }
          }
        }
        return matched;
      },
      async deleteLocationBatch(docIds) {
        batchSizes.push(docIds.length);
        for (const id of docIds) {
          docs.delete(id);
        }
        return docIds.length;
      },
    };

    const spyDelete = vi.spyOn(store, 'deleteLocationBatch');
    const result = await cleanupExpiredLocationsHandler(store, nowMs);

    expect(result.deletedCount).toBe(950);
    expect(result.batchesCommitted).toBe(3);
    expect(result.cutoffMs).toBe(nowMs - SEVEN_DAYS_MS);
    expect(batchSizes).toEqual([450, 450, 50]);
    expect(spyDelete).toHaveBeenCalledTimes(3);

    // Every fresh document must be preserved
    expect(docs.size).toBe(25);
    for (let i = 0; i < 25; i += 1) {
      expect(docs.has(`fresh-${i}`)).toBe(true);
    }
  });
});

// ============================================================================
// 5. Firestore Security Rules Verification (Static + Optional Live Emulator)
// ============================================================================

function extractMatchBlock(rules: string, matchPattern: string): string {
  const startIdx = rules.indexOf(matchPattern);
  if (startIdx === -1) {
    return '';
  }
  const openBrace = rules.indexOf('{', startIdx + matchPattern.length);
  if (openBrace === -1) {
    return '';
  }
  let depth = 0;
  for (let i = openBrace; i < rules.length; i += 1) {
    const ch = rules[i];
    if (ch === '{') depth += 1;
    if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return rules.slice(startIdx, i + 1);
      }
    }
  }
  return '';
}

describe('Firestore Security Rules Verification', () => {
  const rulesContent = fs.readFileSync(RULES_PATH, 'utf8');

  it('uses rules_version = 2 and defines a default deny catch-all', () => {
    expect(rulesContent).toMatch(/rules_version\s*=\s*'2'/);
    const catchAll = extractMatchBlock(rulesContent, 'match /{document=**}');
    expect(catchAll).toContain('allow read, write: if false;');
  });

  it('defines explicit rules for all 10 domain collections', () => {
    const requiredCollections = [
      'match /buses/{busId}',
      'match /stops/{stopId}',
      'match /routes/{routeId}',
      'match /drivers/{driverId}',
      'match /trips/{tripId}',
      'match /locations/{locationId}',
      'match /users/{uid}',
      'match /parentLinks/{code}',
      'match /notices/{noticeId}',
      'match /notificationsLog/{logId}',
    ];

    for (const pattern of requiredCollections) {
      const block = extractMatchBlock(rulesContent, pattern);
      expect(block, `Missing rule block for ${pattern}`).not.toBe('');
    }
  });

  it('enforces role checks via Auth custom claims with /users/{uid} fallback', () => {
    expect(rulesContent).toContain('function isAdmin()');
    expect(rulesContent).toContain('function isDriver()');
    expect(rulesContent).toContain('function isStudent()');
    expect(rulesContent).toContain('function isParent()');
    expect(rulesContent).toContain('request.auth.token.role');
    expect(rulesContent).toContain('request.auth.token.linkedRouteId');
    expect(rulesContent).toContain('function parentLinkedRouteId()');
  });

  it('enforces strict parent route isolation across buses, stops, routes, trips, notices, and user profile', () => {
    const busesBlock = extractMatchBlock(rulesContent, 'match /buses/{busId}');
    const stopsBlock = extractMatchBlock(rulesContent, 'match /stops/{stopId}');
    const routesBlock = extractMatchBlock(
      rulesContent,
      'match /routes/{routeId}'
    );
    const tripsBlock = extractMatchBlock(rulesContent, 'match /trips/{tripId}');
    const noticesBlock = extractMatchBlock(
      rulesContent,
      'match /notices/{noticeId}'
    );
    const usersBlock = extractMatchBlock(rulesContent, 'match /users/{uid}');

    expect(busesBlock).toContain('parentLinkedRouteId()');
    expect(stopsBlock).toContain('parentLinkedRouteId() in resource.data.routeIds');
    expect(routesBlock).toContain('routeId == parentLinkedRouteId()');
    expect(tripsBlock).toContain('resource.data.routeId == parentLinkedRouteId()');
    expect(noticesBlock).toContain('resource.data.routeId == parentLinkedRouteId()');
    // Parents cannot overwrite their fallback routeId on self-update
    expect(usersBlock).toContain("resource.data.role != 'parent'");
    expect(usersBlock).toContain("hasAny(['routeId'])");
  });

  it('enforces immutable driver trip fields and restricts location writes to active driver trips', () => {
    const tripsBlock = extractMatchBlock(rulesContent, 'match /trips/{tripId}');
    expect(tripsBlock).toContain('resource.data.driverId == request.auth.uid');
    expect(tripsBlock).toContain('areImmutableFieldsUnchanged([');
    for (const immutableField of [
      "'driverId'",
      "'busId'",
      "'routeId'",
      "'startedAt'",
      "'isDemo'",
    ]) {
      expect(tripsBlock).toContain(immutableField);
    }

    const locationsBlock = extractMatchBlock(
      rulesContent,
      'match /locations/{locationId}'
    );
    expect(locationsBlock).toContain('allow read: if isAdmin();');
    expect(locationsBlock).toContain('canDriverLogLocationForTrip(request.resource.data)');
    expect(locationsBlock).toContain('allow update, delete: if false;');
  });

  it('blocks non-admin privilege escalation on users and client writes on notificationsLog', () => {
    const usersBlock = extractMatchBlock(rulesContent, 'match /users/{uid}');
    expect(usersBlock).toContain("request.resource.data.role == 'student'");
    expect(usersBlock).toContain('request.resource.data.role == resource.data.role');
    expect(usersBlock).toContain("'role', 'linkedStudentUid', 'linkedStudentId'");

    const notifLogBlock = extractMatchBlock(
      rulesContent,
      'match /notificationsLog/{logId}'
    );
    expect(notifLogBlock).toContain('allow read: if isAdmin();');
    expect(notifLogBlock).toContain('allow create, update, delete: if false;');

    const driversBlock = extractMatchBlock(
      rulesContent,
      'match /drivers/{driverId}'
    );
    expect(driversBlock).toContain('resource.data.uid == request.auth.uid');
    expect(driversBlock).toContain('allow create: if isAdmin()');
  });

  // Live Firestore Emulator Security Rules Suite (auto-runs when FIRESTORE_EMULATOR_HOST is set)
  describe.runIf(Boolean(process.env.FIRESTORE_EMULATOR_HOST))(
    'Live Emulator Firestore Security Rules',
    () => {
      it('enforces parent route isolation and blocks non-admin privilege escalation on live emulator', async () => {
        const {
          assertFails,
          assertSucceeds,
          initializeTestEnvironment,
        } = await import('@firebase/rules-unit-testing');

        const hostPort = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
        const host = hostPort[0] ?? '127.0.0.1';
        const port = Number(hostPort[1] ?? '8080');

        const testEnv = await initializeTestEnvironment({
          projectId: 'demo-bus-track-rules-test',
          firestore: {
            host,
            port,
            rules: rulesContent,
          },
        });

        try {
          await testEnv.withSecurityRulesDisabled(async (ctx) => {
            const db = ctx.firestore();
            await db.collection('routes').doc('route-omr').set({
              id: 'route-omr',
              name: 'OMR Express',
              active: true,
              isDemo: true,
            });
            await db.collection('routes').doc('route-tambaram').set({
              id: 'route-tambaram',
              name: 'Tambaram Corridor',
              active: true,
              isDemo: true,
            });
            await db.collection('users').doc('student-1').set({
              uid: 'student-1',
              role: 'student',
              name: 'Kavya',
              routeId: 'route-omr',
              stopId: 'stop-omr-1',
            });
          });

          const parentDb = testEnv
            .authenticatedContext('parent-1', {
              role: 'parent',
              linkedRouteId: 'route-omr',
            })
            .firestore();

          // Parent can read linked route, denied unlinked route
          await assertSucceeds(parentDb.collection('routes').doc('route-omr').get());
          await assertFails(parentDb.collection('routes').doc('route-tambaram').get());

          // Student cannot escalate role to admin
          const studentDb = testEnv
            .authenticatedContext('student-1', { role: 'student' })
            .firestore();
          await assertFails(
            studentDb.collection('users').doc('student-1').update({ role: 'admin' })
          );

          // Client cannot write to notificationsLog
          await assertFails(
            studentDb.collection('notificationsLog').doc('forged-1').set({
              id: 'forged-1',
              type: 'trip_started',
              routeId: 'route-omr',
            })
          );
        } finally {
          await testEnv.cleanup();
        }
      });
    }
  );
});
