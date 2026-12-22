import type {
  BusRoute,
  GeoPoint,
  LocationFix,
  StatusDisplayCode,
  StopEta,
  StudentStatusSummary,
  Trip,
} from '../types/index.js';

export const EARTH_RADIUS_KM = 6371;
export const ROAD_FACTOR = 1.25;
export const MIN_SPEED_KMH = 8;
export const MAX_SPEED_KMH = 60;
export const DEFAULT_HISTORICAL_SPEED_KMH = 26;
export const EWMA_CURRENT_WEIGHT = 0.65;
export const EWMA_HISTORICAL_WEIGHT = 0.35;
export const OFF_ROUTE_THRESHOLD_M = 250;
export const STOP_ARRIVAL_RADIUS_KM = 0.15;
export const STOP_PASS_HYSTERESIS_KM = 0.05;
export const APPROACHING_THRESHOLD_MIN = 10;

export interface SnapToRouteResult {
  snappedPoint: GeoPoint;
  segmentIndex: number;
  distanceFromStartKm: number;
  distanceToRouteM: number;
  offRoute: boolean;
}

export interface ComputeStopEtasParams {
  route: BusRoute;
  currentLocation: Pick<LocationFix, 'lat' | 'lng' | 'speedKmh' | 'ts'>;
  activeDelayMinutes?: number;
  historicalSpeedKmh?: number;
  nowTs?: number;
}

export interface ComputeStopEtasResult {
  lastPassedStopIndex: number;
  nextStopIndex: number;
  stopEtas: StopEta[];
  reachedCollege: boolean;
  effectiveSpeedKmh: number;
  snap: SnapToRouteResult;
}

export interface DeriveStudentStatusParams {
  trip: Trip | null;
  route: BusRoute;
  stopId: string;
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDegrees(rad: number): number {
  return (rad * 180) / Math.PI;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Great-circle Haversine distance in kilometers between two geographic coordinates.
 */
export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);

  const h =
    sinHalfLat * sinHalfLat +
    Math.cos(lat1) * Math.cos(lat2) * sinHalfLng * sinHalfLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return EARTH_RADIUS_KM * c;
}

/**
 * Initial forward compass bearing in degrees [0, 360) from `from` to `to`.
 */
export function computeBearingDeg(from: GeoPoint, to: GeoPoint): number {
  if (from.lat === to.lat && from.lng === to.lng) {
    return 0;
  }

  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const dLng = toRadians(to.lng - from.lng);

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);

  const bearing = (toDegrees(Math.atan2(y, x)) + 360) % 360;
  return roundTo(bearing, 1);
}

/**
 * Smooth linear interpolation between two coordinates for 60 fps bus marker animation.
 */
export function interpolateGeoPoint(
  from: GeoPoint,
  to: GeoPoint,
  t: number
): GeoPoint {
  const clampedT = clamp(t, 0, 1);
  return {
    lat: from.lat + (to.lat - from.lat) * clampedT,
    lng: from.lng + (to.lng - from.lng) * clampedT,
  };
}

/**
 * Total cumulative distance in kilometers along an ordered polyline.
 */
export function computePolylineDistanceKm(
  polyline: readonly GeoPoint[]
): number {
  let total = 0;
  for (let i = 0; i < polyline.length - 1; i += 1) {
    const a = polyline[i];
    const b = polyline[i + 1];
    if (a && b) {
      total += haversineDistanceKm(a, b);
    }
  }
  return roundTo(total, 3);
}

/**
 * Samples a coordinate and bearing at a given cumulative distance along a polyline.
 */
export function samplePointAlongPolyline(
  polyline: readonly GeoPoint[],
  targetDistanceKm: number
): { point: GeoPoint; bearingDeg: number; clampedDistanceKm: number } {
  const first = polyline[0];
  if (!first) {
    return {
      point: { lat: 0, lng: 0 },
      bearingDeg: 0,
      clampedDistanceKm: 0,
    };
  }
  if (polyline.length === 1 || targetDistanceKm <= 0) {
    const second = polyline[1];
    return {
      point: { ...first },
      bearingDeg: second ? computeBearingDeg(first, second) : 0,
      clampedDistanceKm: 0,
    };
  }

  let accumulatedKm = 0;
  for (let i = 0; i < polyline.length - 1; i += 1) {
    const a = polyline[i];
    const b = polyline[i + 1];
    if (!a || !b) continue;
    const segKm = haversineDistanceKm(a, b);
    if (accumulatedKm + segKm >= targetDistanceKm && segKm > 0) {
      const ratio = (targetDistanceKm - accumulatedKm) / segKm;
      return {
        point: interpolateGeoPoint(a, b, ratio),
        bearingDeg: computeBearingDeg(a, b),
        clampedDistanceKm: roundTo(targetDistanceKm, 3),
      };
    }
    accumulatedKm += segKm;
  }

  const last = polyline[polyline.length - 1] ?? first;
  const prev = polyline[polyline.length - 2] ?? first;
  return {
    point: { ...last },
    bearingDeg: computeBearingDeg(prev, last),
    clampedDistanceKm: roundTo(accumulatedKm, 3),
  };
}

/**
 * Projects a GPS point onto the closest segment of a route polyline using a
 * cosine-scaled local equirectangular projection.
 */
export function snapToRoute(
  point: GeoPoint,
  polyline: readonly GeoPoint[],
  offRouteThresholdM = OFF_ROUTE_THRESHOLD_M
): SnapToRouteResult {
  const first = polyline[0];
  if (!first) {
    return {
      snappedPoint: { ...point },
      segmentIndex: 0,
      distanceFromStartKm: 0,
      distanceToRouteM: 0,
      offRoute: false,
    };
  }

  if (polyline.length === 1) {
    const distM = haversineDistanceKm(point, first) * 1000;
    return {
      snappedPoint: { ...first },
      segmentIndex: 0,
      distanceFromStartKm: 0,
      distanceToRouteM: roundTo(distM, 1),
      offRoute: distM > offRouteThresholdM,
    };
  }

  let bestDistanceM = Number.POSITIVE_INFINITY;
  let bestPoint: GeoPoint = first;
  let bestSegmentIndex = 0;
  let bestDistanceFromStartKm = 0;
  let cumulativeKm = 0;

  for (let i = 0; i < polyline.length - 1; i += 1) {
    const a = polyline[i];
    const b = polyline[i + 1];
    if (!a || !b) continue;

    const segLengthKm = haversineDistanceKm(a, b);
    const cosLat = Math.cos(toRadians((a.lat + b.lat) / 2));

    const ax = a.lng * cosLat;
    const ay = a.lat;
    const bx = b.lng * cosLat;
    const by = b.lat;
    const px = point.lng * cosLat;
    const py = point.lat;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;

    const t =
      lenSq > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1) : 0;

    const candidate: GeoPoint = {
      lat: a.lat + (b.lat - a.lat) * t,
      lng: a.lng + (b.lng - a.lng) * t,
    };

    const distM = haversineDistanceKm(point, candidate) * 1000;
    if (distM < bestDistanceM) {
      bestDistanceM = distM;
      bestPoint = candidate;
      bestSegmentIndex = i;
      bestDistanceFromStartKm = cumulativeKm + segLengthKm * t;
    }

    cumulativeKm += segLengthKm;
  }

  return {
    snappedPoint: bestPoint,
    segmentIndex: bestSegmentIndex,
    distanceFromStartKm: roundTo(bestDistanceFromStartKm, 3),
    distanceToRouteM: roundTo(bestDistanceM, 1),
    offRoute: bestDistanceM > offRouteThresholdM,
  };
}

/**
 * EWMA speed blending: 0.65 * currentSpeed + 0.35 * historical, clamped to [8, 60] km/h.
 */
export function blendSpeedKmh(
  currentSpeedKmh: number,
  historicalSpeedKmh = DEFAULT_HISTORICAL_SPEED_KMH
): number {
  const safeCurrent =
    Number.isFinite(currentSpeedKmh) && currentSpeedKmh >= 0
      ? currentSpeedKmh
      : historicalSpeedKmh;
  const safeHistorical =
    Number.isFinite(historicalSpeedKmh) && historicalSpeedKmh > 0
      ? historicalSpeedKmh
      : DEFAULT_HISTORICAL_SPEED_KMH;

  const blended =
    EWMA_CURRENT_WEIGHT * safeCurrent + EWMA_HISTORICAL_WEIGHT * safeHistorical;
  return roundTo(clamp(blended, MIN_SPEED_KMH, MAX_SPEED_KMH), 2);
}

/**
 * Computes per-stop ETAs, passed/next stop indices, and campus arrival status
 * deterministically from the route geometry, live GPS fix, and active delay.
 */
export function computeStopEtas(
  params: ComputeStopEtasParams
): ComputeStopEtasResult {
  const { route, currentLocation } = params;
  const stops = route.stops;
  const baseTs = params.nowTs ?? currentLocation.ts;
  const delayMinutes = Math.max(0, Math.round(params.activeDelayMinutes ?? 0));
  const historicalSpeed =
    params.historicalSpeedKmh ??
    route.historicalSpeedKmh ??
    DEFAULT_HISTORICAL_SPEED_KMH;
  const effectiveSpeedKmh = blendSpeedKmh(
    currentLocation.speedKmh,
    historicalSpeed
  );

  const busPoint: GeoPoint = {
    lat: currentLocation.lat,
    lng: currentLocation.lng,
  };

  if (stops.length === 0) {
    return {
      lastPassedStopIndex: -1,
      nextStopIndex: 0,
      stopEtas: [],
      reachedCollege: false,
      effectiveSpeedKmh,
      snap: snapToRoute(busPoint, route.polyline),
    };
  }

  // Use dense route polyline when available; fall back to straight stop-to-stop links with ROAD_FACTOR (1.25).
  const hasDensePolyline = route.polyline.length > stops.length;
  const activePolyline: GeoPoint[] =
    route.polyline.length >= 2
      ? route.polyline
      : stops.map((stop) => stop.location);
  const roadFactor = hasDensePolyline ? 1 : ROAD_FACTOR;

  const snap = snapToRoute(busPoint, activePolyline);
  const busDistKm = snap.distanceFromStartKm;

  // Compute monotonic cumulative distance along activePolyline for each stop.
  const stopDistancesKm: number[] = [];
  let prevStopDist = 0;
  for (let i = 0; i < stops.length; i += 1) {
    const stop = stops[i];
    if (!stop) continue;
    const snappedStop = snapToRoute(stop.location, activePolyline);
    const monoDist = Math.max(prevStopDist, snappedStop.distanceFromStartKm);
    stopDistancesKm.push(monoDist);
    prevStopDist = monoDist;
  }

  const lastIndex = stops.length - 1;
  const lastStop = stops[lastIndex];
  const lastStopDistKm = stopDistancesKm[lastIndex] ?? 0;

  const distToFinalStopKm = lastStop
    ? haversineDistanceKm(busPoint, lastStop.location)
    : Number.POSITIVE_INFINITY;

  const reachedCollege =
    distToFinalStopKm <= STOP_ARRIVAL_RADIUS_KM ||
    (lastStopDistKm > 0 && busDistKm >= lastStopDistKm - STOP_ARRIVAL_RADIUS_KM);

  let lastPassedStopIndex = -1;

  if (reachedCollege) {
    lastPassedStopIndex = lastIndex;
  } else {
    for (let i = 0; i < stops.length; i += 1) {
      const stop = stops[i];
      const stopDistKm = stopDistancesKm[i] ?? 0;
      if (!stop) continue;

      if (i === 0) {
        const distToFirstKm = haversineDistanceKm(busPoint, stop.location);
        if (
          busDistKm > STOP_PASS_HYSTERESIS_KM ||
          distToFirstKm <= STOP_ARRIVAL_RADIUS_KM
        ) {
          lastPassedStopIndex = 0;
        }
      } else if (i < lastIndex) {
        if (busDistKm > stopDistKm + STOP_PASS_HYSTERESIS_KM) {
          lastPassedStopIndex = i;
        }
      }
    }
  }

  const nextStopIndex = reachedCollege
    ? lastIndex
    : Math.min(lastIndex, lastPassedStopIndex + 1);

  const stopEtas: StopEta[] = stops.map((stop, idx) => {
    const passed = idx <= lastPassedStopIndex;
    const isNext = !reachedCollege && idx === nextStopIndex;

    if (passed) {
      return {
        stopId: stop.stopId,
        stopName: stop.name,
        sequence: stop.sequence,
        etaMinutes: 0,
        estimatedArrivalTs: baseTs,
        distanceRemainingKm: 0,
        passed: true,
        isNext: false,
      };
    }

    const stopDistKm = stopDistancesKm[idx] ?? 0;
    let rawRemainingKm = Math.max(0, stopDistKm - busDistKm);
    if (idx === 0) {
      const directKm = haversineDistanceKm(busPoint, stop.location);
      rawRemainingKm = Math.max(rawRemainingKm, directKm);
    }

    const distanceRemainingKm = roundTo(rawRemainingKm * roadFactor, 2);
    const travelMinutes = (distanceRemainingKm / effectiveSpeedKmh) * 60;
    const etaMinutes = Math.max(1, Math.round(travelMinutes + delayMinutes));

    return {
      stopId: stop.stopId,
      stopName: stop.name,
      sequence: stop.sequence,
      etaMinutes,
      estimatedArrivalTs: baseTs + etaMinutes * 60_000,
      distanceRemainingKm,
      passed: false,
      isNext,
    };
  });

  return {
    lastPassedStopIndex,
    nextStopIndex,
    stopEtas,
    reachedCollege,
    effectiveSpeedKmh,
    snap,
  };
}

/**
 * Checks whether a stop ETA is within the approaching alert threshold (default 10 min).
 */
export function isApproachingStop(
  stopEta: StopEta | undefined,
  leadMinutes = APPROACHING_THRESHOLD_MIN
): boolean {
  if (!stopEta || stopEta.passed) {
    return false;
  }
  return stopEta.etaMinutes > 0 && stopEta.etaMinutes <= leadMinutes;
}

/**
 * Derives human-readable Student/Parent live status, ETA, stops-away count,
 * and route progress percentage (0..100).
 */
export function deriveStudentStatus(
  params: DeriveStudentStatusParams
): StudentStatusSummary {
  const { trip, route, stopId } = params;
  const stops = route.stops;
  const targetStopIndex = stops.findIndex((s) => s.stopId === stopId);
  const resolvedIndex =
    targetStopIndex >= 0 ? targetStopIndex : Math.max(0, stops.length - 1);
  const targetStop = stops[resolvedIndex];
  const targetStopName = targetStop?.name ?? route.name;

  if (!trip || trip.status === 'scheduled') {
    return {
      code: 'not_started',
      label: 'Not started yet',
      sublabel: `Scheduled departure at ${route.startTime}`,
      stopsAway: resolvedIndex,
      etaMinutes: null,
      progressPercent: 0,
      delayMinutes: 0,
      isApproaching: false,
      reachedCollege: false,
    };
  }

  if (trip.status === 'arrived' || trip.reachedCollege) {
    return {
      code: 'arrived',
      label: 'Reached college',
      sublabel: 'Bus arrived at Anna Engineering College',
      stopsAway: 0,
      etaMinutes: 0,
      progressPercent: 100,
      delayMinutes: trip.activeDelayMinutes,
      isApproaching: false,
      reachedCollege: true,
    };
  }

  if (trip.status === 'ended') {
    return {
      code: 'not_started',
      label: 'Trip ended',
      sublabel: `Next scheduled trip at ${route.startTime}`,
      stopsAway: 0,
      etaMinutes: null,
      progressPercent: 100,
      delayMinutes: 0,
      isApproaching: false,
      reachedCollege: trip.reachedCollege,
    };
  }

  // Compute progress percentage along route (0..100).
  let progressPercent = 0;
  if (trip.currentLocation && route.polyline.length >= 2) {
    const snapped = snapToRoute(
      { lat: trip.currentLocation.lat, lng: trip.currentLocation.lng },
      route.polyline
    );
    const totalKm =
      route.totalDistanceKm > 0
        ? route.totalDistanceKm
        : computePolylineDistanceKm(route.polyline);
    if (totalKm > 0) {
      progressPercent = Math.round(
        clamp((snapped.distanceFromStartKm / totalKm) * 100, 0, 100)
      );
    }
  } else if (stops.length > 1) {
    progressPercent = Math.round(
      clamp(
        (Math.max(0, trip.lastPassedStopIndex) / (stops.length - 1)) * 100,
        0,
        100
      )
    );
  }

  const matchingEta = trip.stopEtas.find((s) => s.stopId === stopId);
  const etaMinutes = matchingEta ? matchingEta.etaMinutes : null;
  const delayMinutes = Math.max(0, trip.activeDelayMinutes);

  if (trip.status === 'paused') {
    const stopsAway = Math.max(
      0,
      resolvedIndex - Math.max(0, trip.lastPassedStopIndex)
    );
    return {
      code: 'paused',
      label: 'Bus paused',
      sublabel:
        etaMinutes !== null
          ? `Temporarily halted · Est. ${etaMinutes} min to ${targetStopName}`
          : `Temporarily halted along ${route.name}`,
      stopsAway,
      etaMinutes,
      progressPercent,
      delayMinutes,
      isApproaching: false,
      reachedCollege: false,
    };
  }

  // Check if the bus has already passed the rider's selected stop.
  if (resolvedIndex <= trip.lastPassedStopIndex) {
    if (route.direction === 'from_college' && trip.lastPassedStopIndex === 0) {
      return {
        code: 'left_college',
        label: 'Left college',
        sublabel: `Departed campus on ${route.name}`,
        stopsAway: 0,
        etaMinutes: 0,
        progressPercent,
        delayMinutes,
        isApproaching: false,
        reachedCollege: false,
      };
    }

    return {
      code: 'arrived',
      label: 'Passed your stop',
      sublabel: `Bus passed ${targetStopName} and is heading to campus`,
      stopsAway: 0,
      etaMinutes: 0,
      progressPercent,
      delayMinutes,
      isApproaching: false,
      reachedCollege: false,
    };
  }

  const stopsAway =
    trip.lastPassedStopIndex < 0
      ? resolvedIndex + 1
      : Math.max(1, resolvedIndex - trip.lastPassedStopIndex);

  const approaching = isApproachingStop(matchingEta, APPROACHING_THRESHOLD_MIN);

  if (trip.status === 'delayed' || delayMinutes > 0) {
    return {
      code: 'delayed',
      label: `Delayed by ${delayMinutes} min`,
      sublabel:
        etaMinutes !== null
          ? `Arriving in ~${etaMinutes} min at ${targetStopName}`
          : `Delay reported on ${route.name}`,
      stopsAway,
      etaMinutes,
      progressPercent,
      delayMinutes,
      isApproaching: approaching,
      reachedCollege: false,
    };
  }

  if (
    route.direction === 'from_college' &&
    trip.lastPassedStopIndex === 0 &&
    stopsAway > 1
  ) {
    return {
      code: 'left_college',
      label: 'Left college',
      sublabel:
        etaMinutes !== null
          ? `${stopsAway} stops away · ETA ${etaMinutes} min`
          : `${stopsAway} stops away`,
      stopsAway,
      etaMinutes,
      progressPercent,
      delayMinutes: 0,
      isApproaching: approaching,
      reachedCollege: false,
    };
  }

  if (etaMinutes !== null && etaMinutes <= 3) {
    return {
      code: 'arriving',
      label: 'Arriving soon',
      sublabel: `${etaMinutes} min to ${targetStopName}`,
      stopsAway,
      etaMinutes,
      progressPercent,
      delayMinutes: 0,
      isApproaching: true,
      reachedCollege: false,
    };
  }

  const code: StatusDisplayCode = 'stops_away';
  const stopWord = stopsAway === 1 ? 'stop' : 'stops';
  return {
    code,
    label: `${stopsAway} ${stopWord} away`,
    sublabel:
      etaMinutes !== null
        ? `ETA ${etaMinutes} min · ${targetStopName}`
        : targetStopName,
    stopsAway,
    etaMinutes,
    progressPercent,
    delayMinutes: 0,
    isApproaching: approaching,
    reachedCollege: false,
  };
}

export {
  fetchRoadRoute,
  type RoadRouteResult,
} from './osrm.js';
