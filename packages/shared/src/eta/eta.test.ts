import { describe, expect, it } from 'vitest';
import {
  blendSpeedKmh,
  computeBearingDeg,
  computePolylineDistanceKm,
  computeStopEtas,
  deriveStudentStatus,
  haversineDistanceKm,
  interpolateGeoPoint,
  isApproachingStop,
  snapToRoute,
} from './index.js';
import {
  delayReportInputSchema,
  locationFixSchema,
  normalizeInviteCode,
  noticeCreateSchema,
  parentInviteCodeSchema,
  routeCreateSchema,
  SEVEN_DAYS_MS,
  studentPreferencesSchema,
} from '../schemas/index.js';
import { formatMessage, getDictionary, t } from '../i18n/index.js';
import {
  CAMPUS_LOCATION,
  createDemoStore,
  createSeedTrips,
  DEMO_BUSES,
  DEMO_DRIVERS,
  DEMO_ROUTES,
  DEMO_STOPS,
} from '../mocks/index.js';
import type { BusRoute, GeoPoint, Trip } from '../types/index.js';

describe('Geometry primitives', () => {
  it('computes Haversine distance accurately for zero and real Chennai points', () => {
    const sholinganallur: GeoPoint = { lat: 12.901, lng: 80.2279 };
    expect(haversineDistanceKm(sholinganallur, sholinganallur)).toBe(0);

    const distAB = haversineDistanceKm(sholinganallur, CAMPUS_LOCATION);
    const distBA = haversineDistanceKm(CAMPUS_LOCATION, sholinganallur);
    // Sholinganallur to Guindy Campus is roughly 12.2 km straight line
    expect(distAB).toBeGreaterThan(11.8);
    expect(distAB).toBeLessThan(12.7);
    expect(Math.abs(distAB - distBA)).toBeLessThan(1e-9);
  });

  it('computes compass bearings for cardinal directions and identical points', () => {
    const origin: GeoPoint = { lat: 13.0, lng: 80.2 };
    expect(computeBearingDeg(origin, origin)).toBe(0);

    const north = computeBearingDeg(origin, { lat: 13.1, lng: 80.2 });
    const east = computeBearingDeg(origin, { lat: 13.0, lng: 80.3 });
    const south = computeBearingDeg(origin, { lat: 12.9, lng: 80.2 });
    const west = computeBearingDeg(origin, { lat: 13.0, lng: 80.1 });

    expect(north).toBeCloseTo(0, 0);
    expect(east).toBeCloseTo(90, 0);
    expect(south).toBeCloseTo(180, 0);
    expect(west).toBeCloseTo(270, 0);
  });

  it('interpolates geographic coordinates smoothly and clamps t to [0, 1]', () => {
    const a: GeoPoint = { lat: 12.9, lng: 80.2 };
    const b: GeoPoint = { lat: 13.0, lng: 80.3 };

    expect(interpolateGeoPoint(a, b, 0)).toEqual(a);
    expect(interpolateGeoPoint(a, b, 1)).toEqual(b);
    expect(interpolateGeoPoint(a, b, -0.5)).toEqual(a);
    expect(interpolateGeoPoint(a, b, 1.8)).toEqual(b);

    const mid = interpolateGeoPoint(a, b, 0.5);
    expect(mid.lat).toBeCloseTo(12.95, 6);
    expect(mid.lng).toBeCloseTo(80.25, 6);
  });
});

describe('Polyline snapping (snapToRoute)', () => {
  const straightPolyline: GeoPoint[] = [
    { lat: 13.0, lng: 80.2 },
    { lat: 13.02, lng: 80.2 },
    { lat: 13.04, lng: 80.2 },
  ];

  it('snaps a point slightly off a segment and computes cumulative distanceFromStartKm', () => {
    const slightOffset: GeoPoint = { lat: 13.01, lng: 80.2005 };
    const result = snapToRoute(slightOffset, straightPolyline);

    expect(result.segmentIndex).toBe(0);
    expect(result.snappedPoint.lat).toBeCloseTo(13.01, 4);
    expect(result.snappedPoint.lng).toBeCloseTo(80.2, 4);
    expect(result.distanceToRouteM).toBeGreaterThan(40);
    expect(result.distanceToRouteM).toBeLessThan(70);
    expect(result.offRoute).toBe(false);
    expect(result.distanceFromStartKm).toBeCloseTo(
      haversineDistanceKm({ lat: 13.0, lng: 80.2 }, { lat: 13.01, lng: 80.2 }),
      2
    );
  });

  it('flags offRoute=true when distance exceeds 250 m threshold', () => {
    const farPoint: GeoPoint = { lat: 13.02, lng: 80.21 }; // ~1.08 km east
    const result = snapToRoute(farPoint, straightPolyline);
    expect(result.distanceToRouteM).toBeGreaterThan(250);
    expect(result.offRoute).toBe(true);
  });
});

describe('EWMA speed blending and ETA calculation', () => {
  it('blends 0.65 * current + 0.35 * historical and clamps to [8, 60] km/h', () => {
    // 0.65 * 40 + 0.35 * 20 = 26 + 7 = 33
    expect(blendSpeedKmh(40, 20)).toBe(33);
    // Clamps lower bound at 8 km/h
    expect(blendSpeedKmh(0, 10)).toBe(8);
    // Stationary bus with 28 km/h historical -> 0.35 * 28 = 9.8 km/h
    expect(blendSpeedKmh(0, 28)).toBe(9.8);
    // Clamps upper bound at 60 km/h
    expect(blendSpeedKmh(95, 50)).toBe(60);
  });

  it('computes deterministic stop ETAs, passed stops, and delay offsets on Route R1', () => {
    const omrRoute = DEMO_ROUTES[0];
    expect(omrRoute).toBeDefined();
    if (!omrRoute) return;

    const nowTs = 1_760_000_000_000;
    const midRouteLoc = {
      lat: 12.9738,
      lng: 80.2441,
      speedKmh: 30,
      ts: nowTs,
    };

    const onTime = computeStopEtas({
      route: omrRoute,
      currentLocation: midRouteLoc,
      activeDelayMinutes: 0,
      nowTs,
    });

    // Between Stop 1 (Perungudi, index 1) and Stop 2 (Taramani, index 2)
    expect(onTime.lastPassedStopIndex).toBe(1);
    expect(onTime.nextStopIndex).toBe(2);
    expect(onTime.reachedCollege).toBe(false);
    expect(onTime.stopEtas).toHaveLength(5);
    expect(onTime.stopEtas[0]?.passed).toBe(true);
    expect(onTime.stopEtas[1]?.passed).toBe(true);
    expect(onTime.stopEtas[2]?.passed).toBe(false);
    expect(onTime.stopEtas[2]?.isNext).toBe(true);
    expect(onTime.stopEtas[2]?.etaMinutes).toBeGreaterThan(0);
    expect(onTime.stopEtas[4]?.etaMinutes).toBeGreaterThan(
      onTime.stopEtas[2]?.etaMinutes ?? 0
    );

    // Adding a 15-minute delay shifts every upcoming stop ETA by exactly +15 minutes
    const delayed = computeStopEtas({
      route: omrRoute,
      currentLocation: midRouteLoc,
      activeDelayMinutes: 15,
      nowTs,
    });

    expect(delayed.stopEtas[2]?.etaMinutes).toBe(
      (onTime.stopEtas[2]?.etaMinutes ?? 0) + 15
    );
    expect(delayed.stopEtas[4]?.etaMinutes).toBe(
      (onTime.stopEtas[4]?.etaMinutes ?? 0) + 15
    );
    expect(delayed.stopEtas[0]?.etaMinutes).toBe(0);
  });

  it('applies ROAD_FACTOR (1.25) when route polyline is only straight stop-to-stop links', () => {
    const start: GeoPoint = { lat: 13.0, lng: 80.2 };
    const end: GeoPoint = { lat: 13.05, lng: 80.2 }; // ~5.56 km straight line
    const straightRoute: BusRoute = {
      id: 'route-straight',
      code: 'RS',
      name: 'Straight Link Test',
      description: 'Test route with 2 stops and 2 polyline points',
      direction: 'to_college',
      startTime: '07:30',
      stops: [
        {
          stopId: 's1',
          name: 'Origin',
          location: start,
          sequence: 0,
          scheduledTime: '07:30',
          distanceFromStartKm: 0,
        },
        {
          stopId: 's2',
          name: 'Campus',
          location: end,
          sequence: 1,
          scheduledTime: '07:45',
          distanceFromStartKm: computePolylineDistanceKm([start, end]),
          isCampus: true,
        },
      ],
      polyline: [start, end],
      totalDistanceKm: computePolylineDistanceKm([start, end]),
      historicalSpeedKmh: 30,
      assignedBusId: null,
      assignedDriverId: null,
      active: true,
    };

    const result = computeStopEtas({
      route: straightRoute,
      currentLocation: { lat: start.lat, lng: start.lng, speedKmh: 30, ts: 1000 },
    });

    const straightKm = haversineDistanceKm(start, end);
    expect(result.stopEtas[1]?.distanceRemainingKm).toBeCloseTo(
      straightKm * 1.25,
      1
    );
  });

  it('detects campus arrival and approaching 10-minute threshold', () => {
    const omrRoute = DEMO_ROUTES[0];
    expect(omrRoute).toBeDefined();
    if (!omrRoute) return;

    // 1. Approaching Madhya Kailash (stop index 3) from Taramani (~2.4 km away at 28 km/h -> ~5 min)
    const approachingCalc = computeStopEtas({
      route: omrRoute,
      currentLocation: { lat: 12.987, lng: 80.2433, speedKmh: 28, ts: 2000 },
    });
    const madhyaEta = approachingCalc.stopEtas.find(
      (s) => s.stopId === 'stop-omr-4'
    );
    expect(isApproachingStop(madhyaEta, 10)).toBe(true);
    expect(isApproachingStop(approachingCalc.stopEtas[0], 10)).toBe(false);

    // 2. Arrived at Anna Engineering College Main Gate
    const arrivedCalc = computeStopEtas({
      route: omrRoute,
      currentLocation: {
        lat: CAMPUS_LOCATION.lat,
        lng: CAMPUS_LOCATION.lng,
        speedKmh: 4,
        ts: 3000,
      },
    });
    expect(arrivedCalc.reachedCollege).toBe(true);
    expect(arrivedCalc.lastPassedStopIndex).toBe(4);
    expect(arrivedCalc.stopEtas.every((s) => s.passed && s.etaMinutes === 0)).toBe(
      true
    );
  });
});

describe('Student status derivation (deriveStudentStatus)', () => {
  const omrRoute = DEMO_ROUTES[0] as BusRoute;
  const tamRoute = DEMO_ROUTES[1] as BusRoute;
  const velRoute = DEMO_ROUTES[2] as BusRoute;

  it('derives not_started, stops_away, delayed, paused, arriving, and arrived cleanly', () => {
    const seedTrips = createSeedTrips(1_760_000_000_000);
    const liveTrip = seedTrips[0] as Trip;
    const delayedTrip = seedTrips[1] as Trip;
    const scheduledTrip = seedTrips[2] as Trip;

    // Scheduled
    const notStarted = deriveStudentStatus({
      trip: scheduledTrip,
      route: velRoute,
      stopId: 'stop-vel-3',
    });
    expect(notStarted.code).toBe('not_started');
    expect(notStarted.progressPercent).toBe(0);
    expect(notStarted.etaMinutes).toBeNull();

    // Live mid-route (between Perungudi idx 1 and Taramani idx 2) for Madhya Kailash (idx 3)
    const liveStatus = deriveStudentStatus({
      trip: liveTrip,
      route: omrRoute,
      stopId: 'stop-omr-4',
    });
    expect(liveStatus.code).toBe('stops_away');
    expect(liveStatus.stopsAway).toBe(2);
    expect(liveStatus.etaMinutes).not.toBeNull();
    expect(liveStatus.progressPercent).toBeGreaterThan(40);
    expect(liveStatus.progressPercent).toBeLessThan(85);

    // Delayed trip on Route 2
    const delayedStatus = deriveStudentStatus({
      trip: delayedTrip,
      route: tamRoute,
      stopId: 'stop-tam-4',
    });
    expect(delayedStatus.code).toBe('delayed');
    expect(delayedStatus.delayMinutes).toBe(12);
    expect(delayedStatus.label).toContain('12 min');

    // Paused trip
    const pausedStatus = deriveStudentStatus({
      trip: { ...liveTrip, status: 'paused' },
      route: omrRoute,
      stopId: 'stop-omr-4',
    });
    expect(pausedStatus.code).toBe('paused');

    // Arrived at college
    const arrivedStatus = deriveStudentStatus({
      trip: { ...liveTrip, status: 'arrived', reachedCollege: true },
      route: omrRoute,
      stopId: 'stop-omr-4',
    });
    expect(arrivedStatus.code).toBe('arrived');
    expect(arrivedStatus.progressPercent).toBe(100);
    expect(arrivedStatus.reachedCollege).toBe(true);
  });
});

describe('Zod validation schemas', () => {
  it('validates parent invite code format ^[A-Z0-9]{6}$', () => {
    expect(parentInviteCodeSchema.safeParse('WW4829').success).toBe(true);
    expect(parentInviteCodeSchema.safeParse('ww4829').success).toBe(false);
    expect(parentInviteCodeSchema.safeParse('WW482').success).toBe(false);
    expect(parentInviteCodeSchema.safeParse('WW48290').success).toBe(false);
    expect(parentInviteCodeSchema.safeParse('WW-829').success).toBe(false);
    expect(normalizeInviteCode(' ww-4829 ')).toBe('WW4829');
  });

  it('validates LocationFix including 7-day TTL retention bounds', () => {
    const now = Date.now();
    const valid = locationFixSchema.safeParse({
      tripId: 'trip-omr-live',
      busId: 'bus-01',
      routeId: 'route-omr',
      driverId: 'driver-1',
      lat: 12.9738,
      lng: 80.2441,
      speedKmh: 31,
      headingDeg: 12,
      accuracyM: 8,
      ts: now,
      expireAt: now + SEVEN_DAYS_MS,
    });
    expect(valid.success).toBe(true);

    // Rejects expireAt exceeding 7 days
    const tooLong = locationFixSchema.safeParse({
      tripId: 'trip-omr-live',
      busId: 'bus-01',
      routeId: 'route-omr',
      driverId: 'driver-1',
      lat: 12.9738,
      lng: 80.2441,
      speedKmh: 31,
      headingDeg: 12,
      accuracyM: 8,
      ts: now,
      expireAt: now + SEVEN_DAYS_MS * 2,
    });
    expect(tooLong.success).toBe(false);
  });

  it('validates delay reports, notices, routes, and student preferences', () => {
    expect(
      delayReportInputSchema.safeParse({
        tripId: 'trip-1',
        routeId: 'route-omr',
        busId: 'bus-01',
        reason: 'traffic',
        delayMinutes: 15,
        note: 'Signal congestion near Taramani',
      }).success
    ).toBe(true);

    expect(
      delayReportInputSchema.safeParse({
        tripId: 'trip-1',
        routeId: 'route-omr',
        busId: 'bus-01',
        reason: 'traffic',
        delayMinutes: 0,
      }).success
    ).toBe(false);

    expect(
      noticeCreateSchema.safeParse({
        title: 'Gate 2 boarding',
        message: 'Evening buses depart from Gate 2 at 16:45.',
        severity: 'info',
        routeId: null,
      }).success
    ).toBe(true);

    expect(
      studentPreferencesSchema.safeParse({
        routeId: 'route-omr',
        stopId: 'stop-omr-4',
        notifications: {
          enabled: true,
          tripStarted: true,
          approaching10m: true,
          delayOver10m: true,
          routeChange: true,
          reachedCollege: true,
          leadMinutes: 10,
        },
        locale: 'en',
      }).success
    ).toBe(true);

    const sampleRoute = DEMO_ROUTES[0];
    expect(sampleRoute).toBeDefined();
    if (sampleRoute) {
      expect(routeCreateSchema.safeParse(sampleRoute).success).toBe(true);
    }
  });
});

describe('Seed dataset, i18n, and DemoStore integration', () => {
  it('provides 3 routes, 15 stops, 3 buses, 3 drivers with isDemo flags', () => {
    expect(DEMO_ROUTES).toHaveLength(3);
    expect(DEMO_STOPS).toHaveLength(15);
    expect(DEMO_BUSES).toHaveLength(3);
    expect(DEMO_DRIVERS).toHaveLength(3);
    expect(DEMO_ROUTES.every((r) => r.isDemo === true)).toBe(true);
    expect(DEMO_BUSES.every((b) => b.isDemo === true)).toBe(true);
  });

  it('resolves i18n keys and interpolates variables cleanly', () => {
    expect(getDictionary('en').app.team).toBe('Team Winter Warriors');
    expect(t('app.college')).toBe('Anna Engineering College, Chennai');
    expect(t('student.minutesAway', { count: 7 })).toBe('7 min');
    expect(formatMessage('Updated {time}', { time: '07:42' })).toBe(
      'Updated 07:42'
    );
  });

  it('handles Driver actions, delay updates, parent code verification, and trip end cleanly', () => {
    const store = createDemoStore({ persist: false });

    // Verify seeded parent invite code
    const parentLink = store.verifyParentCode('ww4829');
    expect(parentLink).not.toBeNull();
    expect(parentLink?.code).toBe('WW4829');
    expect(parentLink?.routeId).toBe('route-omr');

    // Start Route 3 trip
    const started = store.startTrip('route-velachery', 'driver-3');
    expect(started?.status).toBe('active');
    expect(started?.sharingLocation).toBe(true);

    // Advance bus along polyline and report a 15-min delay
    if (started) {
      const moved = store.advanceDemoBus(started.id, 600);
      expect(moved?.currentLocation).not.toBeNull();

      const delayed = store.reportDelay(
        {
          tripId: started.id,
          routeId: 'route-velachery',
          busId: 'bus-03',
          reason: 'weather',
          delayMinutes: 15,
          note: 'Heavy rain near Velachery',
        },
        'driver-3'
      );
      expect(delayed?.status).toBe('delayed');
      expect(delayed?.activeDelayMinutes).toBe(15);

      // Ending trip immediately stops location sharing
      const ended = store.endTrip(started.id);
      expect(ended?.status).toBe('ended');
      expect(ended?.sharingLocation).toBe(false);
    }

    store.destroy();
  });
});
