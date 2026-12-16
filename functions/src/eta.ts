import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import {
  APPROACHING_THRESHOLD_MIN,
  computeStopEtas,
  isApproachingStop,
  snapToRoute,
  type BusRoute,
  type ComputeStopEtasResult,
  type LocationFix,
  type SnapToRouteResult,
  type StopEta,
  type Trip,
  type TripStatus,
} from '@bus-track/shared';
import {
  createDefaultAlertDeps,
  DELAY_ALERT_THRESHOLD_MINUTES,
  dispatchAlertIfNew,
  type AlertDispatchDeps,
  type DispatchAlertResult,
} from './alerts.js';
import { getDb, timestampToMillis } from './firebase.js';

export interface TripEtaPatch {
  currentLocation: LocationFix;
  lastPassedStopIndex: number;
  nextStopIndex: number;
  nextStopId: string | null;
  stopEtas: StopEta[];
  status: TripStatus;
  reachedCollege: boolean;
  offRoute: boolean;
  lastLocationAt: number;
  updatedAt: number;
}

export interface EtaStore {
  getTrip(tripId: string): Promise<Trip | null>;
  getRoute(routeId: string): Promise<BusRoute | null>;
  updateTrip(tripId: string, patch: TripEtaPatch): Promise<void>;
}

export interface EtaHandlerDeps {
  etaStore: EtaStore;
  alerts: AlertDispatchDeps;
}

export interface ProcessLocationResult {
  updated: boolean;
  reason?: string;
  tripId: string;
  routeId?: string;
  status?: TripStatus;
  snap?: SnapToRouteResult;
  etaResult?: ComputeStopEtasResult;
  dispatchedAlerts: DispatchAlertResult[];
}

function normalizeLocationFix(
  docId: string,
  raw: Record<string, unknown>
): LocationFix | null {
  const tripId = typeof raw.tripId === 'string' ? raw.tripId : '';
  const lat = typeof raw.lat === 'number' && Number.isFinite(raw.lat) ? raw.lat : null;
  const lng = typeof raw.lng === 'number' && Number.isFinite(raw.lng) ? raw.lng : null;
  const speedKmh =
    typeof raw.speedKmh === 'number' && Number.isFinite(raw.speedKmh)
      ? raw.speedKmh
      : 0;

  if (!tripId || lat === null || lng === null) {
    return null;
  }

  const ts = timestampToMillis(raw.ts) ?? Date.now();
  const expireAt = timestampToMillis(raw.expireAt) ?? ts + 7 * 24 * 60 * 60 * 1000;
  const headingRaw = raw.headingDeg ?? raw.heading;
  const accuracyRaw = raw.accuracyM ?? raw.accuracy;

  return {
    id: typeof raw.id === 'string' ? raw.id : docId,
    tripId,
    busId: typeof raw.busId === 'string' ? raw.busId : '',
    routeId: typeof raw.routeId === 'string' ? raw.routeId : '',
    driverId: typeof raw.driverId === 'string' ? raw.driverId : '',
    lat,
    lng,
    speedKmh,
    headingDeg:
      typeof headingRaw === 'number' && Number.isFinite(headingRaw) ? headingRaw : 0,
    accuracyM:
      typeof accuracyRaw === 'number' && Number.isFinite(accuracyRaw)
        ? accuracyRaw
        : 15,
    stationary: typeof raw.stationary === 'boolean' ? raw.stationary : false,
    ts,
    expireAt,
  };
}

/**
 * Pure, testable handler for location updates on `locations/{locationId}`.
 * Snaps GPS coordinates to the route polyline, recomputes per-stop ETAs via
 * `@bus-track/shared`, updates `trips/{tripId}`, and triggers idempotent alerts.
 */
export async function processLocationUpdate(
  location: LocationFix,
  deps: EtaHandlerDeps,
  nowMs?: number
): Promise<ProcessLocationResult> {
  const effectiveNow = nowMs ?? location.ts ?? Date.now();
  const dispatchedAlerts: DispatchAlertResult[] = [];

  if (!location.tripId) {
    return {
      updated: false,
      reason: 'missing_trip_id',
      tripId: '',
      dispatchedAlerts,
    };
  }

  const trip = await deps.etaStore.getTrip(location.tripId);
  if (!trip) {
    return {
      updated: false,
      reason: 'trip_not_found',
      tripId: location.tripId,
      dispatchedAlerts,
    };
  }

  if (trip.status === 'ended' || trip.status === 'scheduled') {
    return {
      updated: false,
      reason: `trip_${trip.status}`,
      tripId: trip.id,
      routeId: trip.routeId,
      status: trip.status,
      dispatchedAlerts,
    };
  }

  const routeId = trip.routeId || location.routeId;
  const route = await deps.etaStore.getRoute(routeId);
  if (!route) {
    return {
      updated: false,
      reason: 'route_not_found',
      tripId: trip.id,
      routeId,
      dispatchedAlerts,
    };
  }

  const activePolyline =
    route.polyline.length >= 2
      ? route.polyline
      : route.stops.map((stop) => stop.location);

  const snap = snapToRoute(
    { lat: location.lat, lng: location.lng },
    activePolyline
  );

  const etaResult = computeStopEtas({
    route,
    currentLocation: location,
    activeDelayMinutes: trip.activeDelayMinutes ?? 0,
    historicalSpeedKmh: route.historicalSpeedKmh,
    nowTs: effectiveNow,
  });

  const nextStatus: TripStatus = etaResult.reachedCollege
    ? 'arrived'
    : trip.status;

  const nextStop = route.stops[etaResult.nextStopIndex];

  const enrichedLocation: LocationFix = {
    ...location,
    busId: location.busId || trip.busId,
    routeId,
    driverId: location.driverId || trip.driverId,
  };

  const patch: TripEtaPatch = {
    currentLocation: enrichedLocation,
    lastPassedStopIndex: etaResult.lastPassedStopIndex,
    nextStopIndex: etaResult.nextStopIndex,
    nextStopId: nextStop?.stopId ?? null,
    stopEtas: etaResult.stopEtas,
    status: nextStatus,
    reachedCollege: etaResult.reachedCollege,
    offRoute: snap.offRoute,
    lastLocationAt: location.ts,
    updatedAt: effectiveNow,
  };

  await deps.etaStore.updateTrip(trip.id, patch);

  // Trigger approaching-10m alerts for upcoming stops within threshold
  for (const stopEta of etaResult.stopEtas) {
    if (isApproachingStop(stopEta, APPROACHING_THRESHOLD_MIN)) {
      const alertResult = await dispatchAlertIfNew(
        {
          type: 'approaching_10m',
          routeId,
          tripId: trip.id,
          stopId: stopEta.stopId,
          title: `Bus arriving at ${stopEta.stopName} in ${stopEta.etaMinutes} min`,
          body: `Route ${route.code || route.name} is ~${stopEta.etaMinutes} min away from ${stopEta.stopName}.`,
          nowMs: effectiveNow,
        },
        deps.alerts
      );
      dispatchedAlerts.push(alertResult);
    }
  }

  // Trigger delay_over_10m alert if delay exceeds threshold
  if ((trip.activeDelayMinutes ?? 0) >= DELAY_ALERT_THRESHOLD_MINUTES) {
    const delayAlert = await dispatchAlertIfNew(
      {
        type: 'delay_over_10m',
        routeId,
        tripId: trip.id,
        title: `Bus delayed by ${trip.activeDelayMinutes} min`,
        body: `Route ${route.code || route.name} is running ${trip.activeDelayMinutes} min behind schedule.`,
        nowMs: effectiveNow,
      },
      deps.alerts
    );
    dispatchedAlerts.push(delayAlert);
  }

  // Trigger reached_college alert upon campus arrival
  if (etaResult.reachedCollege) {
    const arrivedAlert = await dispatchAlertIfNew(
      {
        type: 'reached_college',
        routeId,
        tripId: trip.id,
        title: 'Bus reached college',
        body: `Route ${route.code || route.name} has arrived at campus.`,
        nowMs: effectiveNow,
      },
      deps.alerts
    );
    dispatchedAlerts.push(arrivedAlert);
  }

  return {
    updated: true,
    tripId: trip.id,
    routeId,
    status: nextStatus,
    snap,
    etaResult,
    dispatchedAlerts,
  };
}

/**
 * Production Firestore-backed EtaStore adapter.
 */
export function createFirestoreEtaStore(db: Firestore): EtaStore {
  return {
    async getTrip(tripId: string): Promise<Trip | null> {
      const snap = await db.collection('trips').doc(tripId).get();
      if (!snap.exists) {
        return null;
      }
      const data = snap.data() as Trip;
      return { ...data, id: data.id || snap.id };
    },

    async getRoute(routeId: string): Promise<BusRoute | null> {
      const snap = await db.collection('routes').doc(routeId).get();
      if (!snap.exists) {
        return null;
      }
      const data = snap.data() as BusRoute;
      return { ...data, id: data.id || snap.id };
    },

    async updateTrip(tripId: string, patch: TripEtaPatch): Promise<void> {
      await db.collection('trips').doc(tripId).update({
        currentLocation: patch.currentLocation,
        lastPassedStopIndex: patch.lastPassedStopIndex,
        nextStopIndex: patch.nextStopIndex,
        nextStopId: patch.nextStopId,
        stopEtas: patch.stopEtas,
        status: patch.status,
        reachedCollege: patch.reachedCollege,
        offRoute: patch.offRoute,
        lastLocationAt: patch.lastLocationAt,
        updatedAt: patch.updatedAt,
      });
    },
  };
}

/**
 * Firestore trigger: recalculates live stop ETAs and dispatches proximity/arrival alerts
 * whenever a driver logs a GPS fix to `locations/{locationId}`.
 */
export const onLocationCreated = onDocumentCreated(
  'locations/{locationId}',
  async (event) => {
    const raw = event.data?.data();
    if (!raw) {
      return;
    }

    const location = normalizeLocationFix(
      event.params.locationId,
      raw as Record<string, unknown>
    );
    if (!location) {
      return;
    }

    const db = getDb();
    await processLocationUpdate(location, {
      etaStore: createFirestoreEtaStore(db),
      alerts: createDefaultAlertDeps(),
    });
  }
);
