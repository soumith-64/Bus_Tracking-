'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bus as BusIcon,
  Clock,
  Gauge,
  MapPin,
  Radio,
  Route as RouteIcon,
  UserCheck,
} from 'lucide-react';
import type { Bus, BusRoute, DriverProfile, Trip } from '@bus-track/shared';
import {
  BusLiveMap,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyGateState,
  StatusBadge,
} from '@bus-track/ui';
import {
  buildBusMarkerForTrip,
  buildMapStopsForRoute,
  formatDelayReasonLabel,
  formatRelativeTime,
  mapTripToStatusBadge,
} from './types';

export interface FleetLiveSectionProps {
  buses: Bus[];
  routes: BusRoute[];
  drivers: DriverProfile[];
  trips: Trip[];
  noticesCount: number;
  isDemo: boolean;
  onAdvanceDemoBus: (tripId: string) => void;
}

export function FleetLiveSection({
  buses,
  routes,
  drivers,
  trips,
  noticesCount,
  isDemo,
  onAdvanceDemoBus,
}: FleetLiveSectionProps) {
  const [selectedRouteId, setSelectedRouteId] = useState<string>(
    routes[0]?.id ?? ''
  );

  useEffect(() => {
    if (routes.length > 0 && !routes.some((r) => r.id === selectedRouteId)) {
      setSelectedRouteId(routes[0]?.id ?? '');
    }
  }, [routes, selectedRouteId]);

  const activeTripsCount = useMemo(
    () =>
      trips.filter(
        (t) =>
          t.status === 'active' ||
          t.status === 'delayed' ||
          t.status === 'paused'
      ).length,
    [trips]
  );

  const delayedTripsCount = useMemo(
    () =>
      trips.filter((t) => t.status === 'delayed' || t.activeDelayMinutes > 0)
        .length,
    [trips]
  );

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) ?? routes[0] ?? null,
    [routes, selectedRouteId]
  );

  const selectedTrip = useMemo(
    () =>
      selectedRoute
        ? trips.find((t) => t.routeId === selectedRoute.id)
        : undefined,
    [selectedRoute, trips]
  );

  const selectedBus = useMemo(
    () =>
      selectedRoute
        ? buses.find(
            (b) =>
              b.id === selectedRoute.assignedBusId ||
              b.assignedRouteId === selectedRoute.id
          )
        : undefined,
    [buses, selectedRoute]
  );

  const mapStops = useMemo(
    () =>
      selectedRoute ? buildMapStopsForRoute(selectedRoute, selectedTrip) : [],
    [selectedRoute, selectedTrip]
  );

  const busMarker = useMemo(
    () => buildBusMarkerForTrip(selectedTrip, selectedBus?.code),
    [selectedBus?.code, selectedTrip]
  );

  return (
    <div className="space-y-6">
      {/* Summary KPI strip */}
      <section aria-label="Fleet status summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
              Live buses
            </span>
            <Radio className="h-4 w-4 text-status-ontime" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-charcoal tabular-eta dark:text-road-white">
            {activeTripsCount}
            <span className="ml-1 text-sm font-medium text-ink-muted dark:text-[#A6ADB6]">
              / {buses.length}
            </span>
          </p>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
              Delayed buses
            </span>
            <AlertTriangle className="h-4 w-4 text-status-delayed" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-charcoal tabular-eta dark:text-road-white">
            {delayedTripsCount}
          </p>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
              Active routes
            </span>
            <RouteIcon className="h-4 w-4 text-amber-bus" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-charcoal tabular-eta dark:text-road-white">
            {routes.filter((r) => r.active).length}
          </p>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
              Active notices
            </span>
            <Clock className="h-4 w-4 text-charcoal dark:text-amber-bus" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-charcoal tabular-eta dark:text-road-white">
            {noticesCount}
          </p>
        </Card>
      </section>

      {/* Fleet Bus Cards */}
      <section aria-label="Campus fleet status">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-charcoal dark:text-road-white">
            Live Fleet Status
          </h2>
          <p className="text-xs text-ink-muted dark:text-[#A6ADB6]">
            Select any bus to inspect its live corridor on the map
          </p>
        </div>

        {buses.length === 0 ? (
          <EmptyGateState
            title="No buses configured"
            description="Assign a bus to a campus route to begin monitoring live fleet activity."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {buses.map((bus) => {
              const route = routes.find(
                (r) => r.assignedBusId === bus.id || r.id === bus.assignedRouteId
              );
              const driver = drivers.find(
                (d) =>
                  d.id === (route?.assignedDriverId ?? bus.assignedDriverId)
              );
              const trip = trips.find(
                (t) => t.busId === bus.id || (route && t.routeId === route.id)
              );
              const badge = mapTripToStatusBadge(trip);
              const nextStopEta =
                trip && trip.stopEtas.length > 0
                  ? trip.stopEtas[trip.nextStopIndex] ??
                    trip.stopEtas.find((s) => !s.passed)
                  : undefined;
              const isSelected = Boolean(route && route.id === selectedRoute?.id);

              return (
                <Card
                  key={bus.id}
                  data-testid="fleet-bus-card"
                  variant="interactive"
                  padding="md"
                  className={
                    isSelected
                      ? 'border-charcoal ring-1 ring-charcoal dark:border-amber-bus dark:ring-amber-bus'
                      : undefined
                  }
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-control bg-charcoal text-amber-bus">
                          <BusIcon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="font-display text-lg font-bold text-charcoal dark:text-road-white">
                          {bus.code}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-medium text-ink-muted tabular-eta dark:text-[#A6ADB6]">
                        {bus.registrationNumber} · {bus.capacity} seats
                      </p>
                    </div>
                    <StatusBadge
                      status={badge.status}
                      label={badge.label}
                      pulse={badge.pulse}
                      size="sm"
                    />
                  </div>

                  <div className="mt-4 space-y-2.5 border-t border-border-warm pt-3 text-sm dark:border-[#3A3F47]">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted dark:text-[#A6ADB6]">
                        Route
                      </p>
                      <p className="font-display font-semibold text-charcoal dark:text-road-white">
                        {route ? `${route.code} · ${route.name}` : 'Unassigned'}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-ink-muted dark:text-[#A6ADB6]">
                        <UserCheck className="h-3.5 w-3.5 text-charcoal dark:text-amber-bus" aria-hidden="true" />
                        <span>{driver ? driver.name : 'No driver assigned'}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-charcoal tabular-eta dark:text-road-white">
                        <Gauge className="h-3.5 w-3.5 text-amber-bus" aria-hidden="true" />
                        {trip?.currentLocation
                          ? `${Math.round(trip.currentLocation.speedKmh)} km/h`
                          : 'Parked'}
                      </span>
                    </div>

                    <div className="rounded-control bg-warm-grey px-3 py-2 dark:bg-asphalt-deep">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
                          <MapPin className="h-3.5 w-3.5 text-amber-bus" aria-hidden="true" />
                          <span>Next stop</span>
                        </span>
                        {trip?.activeDelayMinutes ? (
                          <span className="text-xs font-semibold text-status-delayed tabular-eta">
                            +{trip.activeDelayMinutes} min
                            {trip.activeDelayReason
                              ? ` (${formatDelayReasonLabel(trip.activeDelayReason)})`
                              : ''}
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-status-ontime">
                            No delay
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-baseline justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-charcoal dark:text-road-white">
                          {trip?.reachedCollege
                            ? 'Anna Engineering College Main Gate'
                            : nextStopEta
                              ? nextStopEta.stopName
                              : route?.stops[0]?.name ?? 'Depot'}
                        </p>
                        <span className="shrink-0 font-display text-sm font-bold text-charcoal tabular-eta dark:text-amber-bus">
                          {trip?.reachedCollege
                            ? 'Arrived'
                            : nextStopEta
                              ? `${nextStopEta.etaMinutes} min`
                              : route
                                ? route.startTime
                                : '—'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <Button
                      variant={isSelected ? 'charcoal' : 'secondary'}
                      size="sm"
                      disabled={!route}
                      onClick={() => {
                        if (route) setSelectedRouteId(route.id);
                      }}
                    >
                      {isSelected ? 'Viewing on Map' : 'Track on Map'}
                    </Button>
                    {isDemo && trip && trip.sharingLocation && !trip.reachedCollege && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onAdvanceDemoBus(trip.id)}
                      >
                        Step GPS
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Combined Live Leaflet Map */}
      <section aria-label="Live fleet corridor map">
        <Card padding="md">
          <CardHeader className="flex-col sm:flex-row sm:items-center">
            <div>
              <CardTitle>Live Corridor Map</CardTitle>
              <p className="mt-1 text-xs text-ink-muted dark:text-[#A6ADB6]">
                Switch between all {routes.length} routes to view real-time bus position and stop ETAs
              </p>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Route map switcher">
              {routes.map((route) => {
                const routeTrip = trips.find((t) => t.routeId === route.id);
                const routeBus = buses.find((b) => b.id === route.assignedBusId);
                const active = route.id === selectedRoute?.id;
                return (
                  <Button
                    key={route.id}
                    variant={active ? 'primary' : 'secondary'}
                    size="sm"
                    aria-pressed={active}
                    onClick={() => setSelectedRouteId(route.id)}
                  >
                    <span>
                      {route.code} · {routeBus?.code ?? route.name}
                    </span>
                    {routeTrip?.sharingLocation && (
                      <span
                        aria-hidden="true"
                        className="ml-1 inline-block h-2 w-2 rounded-full bg-status-ontime"
                      />
                    )}
                  </Button>
                );
              })}
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {selectedRoute ? (
              <>
                <BusLiveMap
                  key={selectedRoute.id}
                  stops={mapStops}
                  routePath={selectedRoute.polyline}
                  bus={busMarker}
                  heightClassName="h-[340px] sm:h-[420px]"
                  ariaLabel={`Live map for ${selectedRoute.name}`}
                />

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border-warm bg-warm-grey px-4 py-3 text-xs dark:border-[#3A3F47] dark:bg-asphalt-deep">
                  <div className="space-y-0.5">
                    <p className="font-display text-sm font-bold text-charcoal dark:text-road-white">
                      {selectedRoute.code} — {selectedRoute.name}
                    </p>
                    <p className="text-ink-muted dark:text-[#A6ADB6]">
                      Departure {selectedRoute.startTime} · {selectedRoute.stops.length} stops ·{' '}
                      {selectedRoute.totalDistanceKm.toFixed(1)} km
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {selectedTrip ? (
                      <>
                        <StatusBadge
                          status={mapTripToStatusBadge(selectedTrip).status}
                          label={mapTripToStatusBadge(selectedTrip).label}
                          pulse={selectedTrip.sharingLocation}
                          size="sm"
                        />
                        <span className="text-ink-muted tabular-eta dark:text-[#A6ADB6]">
                          Updated {formatRelativeTime(selectedTrip.updatedAt)}
                        </span>
                      </>
                    ) : (
                      <StatusBadge status="idle" label="Not started" size="sm" />
                    )}
                  </div>
                </div>
              </>
            ) : (
              <EmptyGateState
                title="No route selected"
                description="Select a route above to inspect live bus telemetry."
              />
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
