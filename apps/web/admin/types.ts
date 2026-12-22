import type { BusRoute, DelayReason, Trip } from '@bus-track/shared';
import type { BusMarkerState, BusStatus, MapStopPoint } from '@bus-track/ui';

export type AdminTabId =
  | 'fleet'
  | 'routes'
  | 'assignments'
  | 'students'
  | 'grievances'
  | 'notices'
  | 'reports';

export function mapTripToStatusBadge(trip: Trip | undefined): {
  status: BusStatus;
  label: string;
  pulse: boolean;
} {
  if (!trip || trip.status === 'scheduled') {
    return { status: 'idle', label: 'Scheduled', pulse: false };
  }
  if (trip.status === 'arrived' || trip.reachedCollege) {
    return { status: 'arrived', label: 'Reached college', pulse: false };
  }
  if (trip.status === 'ended') {
    return { status: 'ended', label: 'Trip ended', pulse: false };
  }
  if (trip.status === 'paused') {
    return { status: 'delayed', label: 'Paused', pulse: false };
  }
  if (trip.status === 'delayed' || trip.activeDelayMinutes > 0) {
    const isBreakdown = trip.activeDelayReason === 'breakdown';
    return {
      status: isBreakdown ? 'breakdown' : 'delayed',
      label: isBreakdown
        ? `Breakdown (+${trip.activeDelayMinutes}m)`
        : `Delayed +${trip.activeDelayMinutes}m`,
      pulse: trip.sharingLocation,
    };
  }
  return { status: 'on_time', label: 'On time', pulse: trip.sharingLocation };
}

export function formatDelayReasonLabel(reason: DelayReason): string {
  switch (reason) {
    case 'traffic':
      return 'Traffic';
    case 'breakdown':
      return 'Breakdown';
    case 'weather':
      return 'Weather';
    case 'roadblock':
      return 'Roadblock';
  }
}

export function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function buildMapStopsForRoute(
  route: BusRoute,
  trip: Trip | undefined
): MapStopPoint[] {
  return route.stops.map((stop, idx) => {
    const eta = trip?.stopEtas.find((item) => item.stopId === stop.stopId);
    const passed = eta
      ? eta.passed
      : trip
        ? idx <= trip.lastPassedStopIndex
        : false;
    return {
      id: stop.stopId,
      name: stop.name,
      lat: stop.location.lat,
      lng: stop.location.lng,
      sequence: idx + 1,
      etaMinutes: eta ? eta.etaMinutes : null,
      passed,
    };
  });
}

export function buildBusMarkerForTrip(
  trip: Trip | undefined,
  busCode: string | undefined
): BusMarkerState | null {
  if (!trip?.currentLocation) return null;
  return {
    lat: trip.currentLocation.lat,
    lng: trip.currentLocation.lng,
    bearing: trip.currentLocation.headingDeg,
    speedKmh: trip.currentLocation.speedKmh,
    busNumber: busCode,
    isLive: trip.sharingLocation,
  };
}
