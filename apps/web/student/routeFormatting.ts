import type {
  BusRoute,
  DelayReason,
  GeoPoint,
  Notice,
  StudentStatusSummary,
  Trip,
} from '@bus-track/shared';
import { snapToRoute } from '@bus-track/shared';
import type {
  BusMarkerState,
  BusStatus,
  LatLngPoint,
  MapStopPoint,
  TimelineStopItem,
} from '@bus-track/ui';

export const COLLEGE_NAME =
  process.env.NEXT_PUBLIC_COLLEGE_NAME || 'Anna Engineering College, Chennai';
export const TRANSPORT_EMAIL =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_EMAIL || 'transport@annaeng.edu.in';
export const TRANSPORT_PHONE =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_PHONE || '+91 44 2235 8400';
export const TRANSPORT_CONTACT = `Transport Office: ${TRANSPORT_EMAIL} · ${TRANSPORT_PHONE}`;
export const DEMO_INVITE_CODE = 'WW4829';

const SEEDED_ROUTE_DISPLAY_NAMES: Record<string, string> = {
  'route-omr': 'OMR Express',
  'route-tambaram': 'Tambaram Shuttle',
  'route-velachery': 'Velachery Link',
};

export function getRouteDisplayName(route: BusRoute): string {
  return SEEDED_ROUTE_DISPLAY_NAMES[route.id] ?? route.name;
}

export function getRouteOptionLabel(route: BusRoute): string {
  const displayName = getRouteDisplayName(route);
  return `${route.code} — ${displayName}`;
}

export function formatClockTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleTimeString();
  }
}

export function formatShortTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleTimeString();
  }
}

export function getDelayReasonTitle(reason: DelayReason | null): string {
  switch (reason) {
    case 'traffic':
      return 'Delayed — Traffic congestion';
    case 'breakdown':
      return 'Breakdown alert — Bus stopped';
    case 'weather':
      return 'Delayed — Weather conditions';
    case 'roadblock':
      return 'Delayed — Roadblock or diversion';
    default:
      return 'Bus Delayed';
  }
}

export function mapTripToBadge(
  trip: Trip | null,
  statusSummary: StudentStatusSummary
): { status: BusStatus; label: string; isLive: boolean } {
  if (!trip || trip.status === 'scheduled') {
    return { status: 'idle', label: 'Not started', isLive: false };
  }
  if (trip.status === 'ended') {
    return { status: 'ended', label: 'Trip ended', isLive: false };
  }
  if (trip.status === 'arrived' || trip.reachedCollege) {
    return { status: 'arrived', label: 'Arrived', isLive: false };
  }
  if (trip.activeDelayReason === 'breakdown') {
    return { status: 'breakdown', label: 'Breakdown', isLive: true };
  }
  if (trip.status === 'delayed' || trip.activeDelayMinutes > 0) {
    return { status: 'delayed', label: 'Delayed', isLive: true };
  }
  if (trip.status === 'paused') {
    return { status: 'delayed', label: 'Paused', isLive: true };
  }
  if (statusSummary.code === 'arriving') {
    return { status: 'on_time', label: 'On time · Live', isLive: true };
  }
  return { status: 'on_time', label: 'On time · Live', isLive: true };
}

export function getHeadlineStatusText(
  trip: Trip | null,
  statusSummary: StudentStatusSummary
): string {
  if (!trip || trip.status === 'scheduled') {
    return 'Not started';
  }
  if (trip.status === 'ended') {
    return 'Trip ended';
  }
  if (trip.status === 'arrived' || trip.reachedCollege) {
    return 'Arrived';
  }
  if (trip.activeDelayReason === 'breakdown') {
    return 'Breakdown reported';
  }
  if (trip.status === 'delayed' || trip.activeDelayMinutes > 0) {
    return 'Delayed';
  }
  if (trip.status === 'paused') {
    return 'Bus paused';
  }
  switch (statusSummary.code) {
    case 'left_college':
      return 'Left college';
    case 'arriving':
      return 'Arriving';
    case 'arrived':
      return 'Passed your stop';
    case 'stops_away': {
      const n = Math.max(1, statusSummary.stopsAway);
      return `${n} ${n === 1 ? 'stop' : 'stops'} away`;
    }
    default:
      return 'Not started';
  }
}

export interface DisplayEtaInfo {
  minutes: number | null;
  caption: string;
  arrivingLabel: string;
}

export function resolveDisplayEta(
  trip: Trip | null,
  route: BusRoute,
  selectedStopId: string
): DisplayEtaInfo {
  if (!trip || trip.status === 'scheduled' || trip.status === 'ended') {
    return {
      minutes: null,
      caption: `Scheduled departure at ${route.startTime}`,
      arrivingLabel: '0 min',
    };
  }

  if (trip.status === 'arrived' || trip.reachedCollege) {
    return {
      minutes: 0,
      caption: 'Arrived at Anna Engineering College',
      arrivingLabel: '0 min',
    };
  }

  const selectedStop = route.stops.find((s) => s.stopId === selectedStopId);
  const selectedEta = trip.stopEtas.find((s) => s.stopId === selectedStopId);

  if (selectedEta && !selectedEta.passed) {
    return {
      minutes: Math.max(1, Math.round(selectedEta.etaMinutes)),
      caption: selectedStop
        ? `Estimated arrival at ${selectedStop.name}`
        : 'Estimated arrival at your stop',
      arrivingLabel: '0 min',
    };
  }

  // Bus already passed the selected boarding stop; show ETA to campus (final stop)
  const campusEta =
    trip.stopEtas[trip.stopEtas.length - 1] ??
    trip.stopEtas.find((s) => !s.passed);

  if (campusEta && !campusEta.passed) {
    return {
      minutes: Math.max(1, Math.round(campusEta.etaMinutes)),
      caption: `Passed your stop · ETA to ${campusEta.stopName}`,
      arrivingLabel: '0 min',
    };
  }

  return {
    minutes: 0,
    caption: 'Arriving at Anna Engineering College',
    arrivingLabel: '0 min',
  };
}

export function buildTimelineStops(
  route: BusRoute,
  trip: Trip | null,
  userStopId: string
): TimelineStopItem[] {
  const isRunning =
    trip !== null &&
    trip.status !== 'scheduled' &&
    trip.status !== 'ended';

  return route.stops.map((stop, idx) => {
    const etaEntry = trip?.stopEtas.find((e) => e.stopId === stop.stopId);
    let status: TimelineStopItem['status'] = 'upcoming';

    if (isRunning && trip) {
      if (trip.reachedCollege || trip.status === 'arrived') {
        status = idx === route.stops.length - 1 ? 'current' : 'passed';
      } else if (etaEntry?.passed || idx <= trip.lastPassedStopIndex) {
        status = 'passed';
      } else if (etaEntry?.isNext || idx === trip.nextStopIndex) {
        status = 'current';
      }
    }

    const distanceText =
      isRunning && etaEntry && !etaEntry.passed && etaEntry.distanceRemainingKm > 0
        ? `${etaEntry.distanceRemainingKm.toFixed(1)} km away`
        : stop.scheduledTime
          ? `Scheduled ${stop.scheduledTime}`
          : undefined;

    return {
      id: stop.stopId,
      name: stop.name,
      landmark: stop.landmark,
      etaMinutes: isRunning && etaEntry ? etaEntry.etaMinutes : null,
      scheduledTime: stop.scheduledTime,
      status,
      isUserStop: stop.stopId === userStopId,
      distanceText,
    };
  });
}

export function buildMapStops(
  route: BusRoute,
  trip: Trip | null,
  userStopId: string
): MapStopPoint[] {
  const isRunning =
    trip !== null &&
    trip.status !== 'scheduled' &&
    trip.status !== 'ended';

  return route.stops.map((stop, idx) => {
    const etaEntry = trip?.stopEtas.find((e) => e.stopId === stop.stopId);
    const passed = Boolean(
      isRunning &&
        trip &&
        (trip.reachedCollege || etaEntry?.passed || idx <= trip.lastPassedStopIndex)
    );

    return {
      id: stop.stopId,
      name: stop.name,
      lat: stop.location.lat,
      lng: stop.location.lng,
      sequence: idx + 1,
      etaMinutes: isRunning && etaEntry && !passed ? etaEntry.etaMinutes : null,
      passed,
      isUserStop: stop.stopId === userStopId,
    };
  });
}

export function buildCoveredPath(
  route: BusRoute,
  trip: Trip | null
): LatLngPoint[] {
  if (
    !trip ||
    !trip.currentLocation ||
    trip.status === 'scheduled' ||
    trip.status === 'ended'
  ) {
    return [];
  }
  const poly = route.polyline;
  if (poly.length < 2) {
    return [];
  }

  const busPoint: GeoPoint = {
    lat: trip.currentLocation.lat,
    lng: trip.currentLocation.lng,
  };
  const snapped = snapToRoute(busPoint, poly);
  const covered: LatLngPoint[] = poly
    .slice(0, snapped.segmentIndex + 1)
    .map((p) => ({ lat: p.lat, lng: p.lng }));
  covered.push({ lat: snapped.snappedPoint.lat, lng: snapped.snappedPoint.lng });
  return covered;
}

export function buildBusMarker(
  trip: Trip | null,
  busCode: string | undefined
): BusMarkerState | null {
  if (
    !trip ||
    !trip.currentLocation ||
    trip.status === 'scheduled' ||
    trip.status === 'ended'
  ) {
    return null;
  }

  return {
    lat: trip.currentLocation.lat,
    lng: trip.currentLocation.lng,
    bearing: trip.currentLocation.headingDeg,
    speedKmh: trip.currentLocation.speedKmh,
    busNumber: busCode ?? trip.busId.toUpperCase(),
    isLive: trip.sharingLocation && trip.status !== 'arrived',
  };
}

export interface ActiveAlertBannerData {
  severity: 'delayed' | 'alert';
  title: string;
  message: string;
  delayMinutes?: number;
  updatedAt?: string;
}

export function resolveActiveBanner(
  trip: Trip | null,
  routeNotices: Notice[]
): ActiveAlertBannerData | null {
  if (
    trip &&
    (trip.activeDelayMinutes > 0 ||
      trip.status === 'delayed' ||
      trip.activeDelayReason === 'breakdown')
  ) {
    const severity =
      trip.activeDelayReason === 'breakdown' ? 'alert' : 'delayed';
    const title = getDelayReasonTitle(trip.activeDelayReason);
    const reasonWord = trip.activeDelayReason ?? 'route';
    const fallbackMessage =
      trip.activeDelayMinutes > 0
        ? `Driver reported a ${trip.activeDelayMinutes}-minute ${reasonWord} delay. Stop ETAs have been updated.`
        : `Driver reported a ${reasonWord} delay on this route.`;

    return {
      severity,
      title,
      message:
        trip.activeDelayNote && trip.activeDelayNote.trim().length > 0
          ? trip.activeDelayNote
          : fallbackMessage,
      delayMinutes:
        trip.activeDelayMinutes > 0 ? trip.activeDelayMinutes : undefined,
      updatedAt: formatShortTime(trip.updatedAt),
    };
  }

  // Prefer urgent alert or delay notice over info notice
  const priorityNotice =
    routeNotices.find((n) => n.severity === 'alert') ??
    routeNotices.find((n) => n.severity === 'delay') ??
    routeNotices[0];

  if (!priorityNotice) {
    return null;
  }

  return {
    severity: priorityNotice.severity === 'alert' ? 'alert' : 'delayed',
    title: priorityNotice.title,
    message: priorityNotice.message,
    updatedAt: formatShortTime(priorityNotice.createdAt),
  };
}
