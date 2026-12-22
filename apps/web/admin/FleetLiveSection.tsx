'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bus as BusIcon,
  Clock,
  Gauge,
  MapPin,
  Plus,
  Radio,
  Route as RouteIcon,
  UserCheck,
} from 'lucide-react';
import {
  fetchRoadRoute,
  PSGITECH_CAMPUS,
  type Bus,
  type BusRoute,
  type DriverProfile,
  type GeoPoint,
  type Trip,
} from '@bus-track/shared';
import {
  BusLiveMap,
  EmptyGateState,
  StatusBadge,
  type BusMarkerState,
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
  userLocation: GeoPoint | null;
  onGoToBusesTab: () => void;
}

const ROUTE_ACCENT_COLORS = ['#059669', '#6c1d45', '#0f172a'] as const;

export function FleetLiveSection({
  buses,
  routes,
  drivers,
  trips,
  noticesCount,
  userLocation,
  onGoToBusesTab,
}: FleetLiveSectionProps) {
  const [selectedRouteId, setSelectedRouteId] = useState<string>(
    routes[0]?.id ?? ''
  );
  const [roadPolylineByKey, setRoadPolylineByKey] = useState<
    Record<string, GeoPoint[]>
  >({});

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

  const selectedRouteIndex = useMemo(() => {
    const idx = routes.findIndex((r) => r.id === selectedRouteId);
    return idx >= 0 ? idx : 0;
  }, [routes, selectedRouteId]);

  const selectedRoute = useMemo(
    () => routes[selectedRouteIndex] ?? null,
    [routes, selectedRouteIndex]
  );

  // Snap straight stop-to-stop routes to real Coimbatore highways automatically
  useEffect(() => {
    if (!selectedRoute || selectedRoute.stops.length < 2) return;
    const cacheKey = `${selectedRoute.id}:${selectedRoute.direction}:${selectedRoute.stops.length}`;
    if (roadPolylineByKey[cacheKey]) return;
    if (selectedRoute.polyline.length > selectedRoute.stops.length + 2) return;

    let cancelled = false;
    void fetchRoadRoute(selectedRoute.stops.map((s) => s.location)).then(
      (res) => {
        if (cancelled || !res.snappedToRoads || res.polyline.length < 2) return;
        setRoadPolylineByKey((prev) => ({ ...prev, [cacheKey]: res.polyline }));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [selectedRoute, roadPolylineByKey]);

  const selectedRoutePath = useMemo(() => {
    if (!selectedRoute) return [];
    const cacheKey = `${selectedRoute.id}:${selectedRoute.direction}:${selectedRoute.stops.length}`;
    return roadPolylineByKey[cacheKey] ?? selectedRoute.polyline;
  }, [selectedRoute, roadPolylineByKey]);

  const selectedRouteColor =
    ROUTE_ACCENT_COLORS[selectedRouteIndex % ROUTE_ACCENT_COLORS.length] ?? '#059669';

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

  const otherActiveBusMarkers = useMemo<BusMarkerState[]>(() => {
    const markers: BusMarkerState[] = [];
    for (const trip of trips) {
      if (selectedTrip && trip.id === selectedTrip.id) continue;
      if (!trip.currentLocation) continue;
      if (
        trip.status !== 'active' &&
        trip.status !== 'delayed' &&
        trip.status !== 'paused'
      ) {
        continue;
      }
      const matchedBus = buses.find(
        (b) => b.id === trip.busId || b.assignedRouteId === trip.routeId
      );
      const marker = buildBusMarkerForTrip(trip, matchedBus?.code);
      if (marker) {
        markers.push(marker);
      }
    }
    return markers;
  }, [buses, selectedTrip, trips]);

  return (
    <div className="space-y-6">
      {/* Fleet Telemetry Strip */}
      <section
        aria-label="Fleet status summary"
        className="rounded-[28px] bg-slate-950 p-6 text-white shadow-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#f2c966]">
              PSG iTech Fleet Telemetry
            </p>
            <h2 className="mt-1 text-xl font-extrabold tracking-[-0.03em] text-white sm:text-2xl">
              {activeTripsCount} of {buses.length} buses live
            </h2>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3.5 py-1.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-400/30">
            <span className="live-dot h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
            Live Map
          </span>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-400">Live buses</span>
              <Radio className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-white tabular-eta">
              {activeTripsCount}
              <span className="ml-1 text-sm font-semibold text-slate-400">
                / {buses.length}
              </span>
            </p>
          </div>

          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-400">Delayed</span>
              <AlertTriangle className="h-4 w-4 text-[#f2c966]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-white tabular-eta">
              {delayedTripsCount}
            </p>
          </div>

          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-400">Routes</span>
              <RouteIcon className="h-4 w-4 text-[#f2c966]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-white tabular-eta">
              {routes.filter((r) => r.active).length}
            </p>
          </div>

          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-400">Notices</span>
              <Clock className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-white tabular-eta">
              {noticesCount}
            </p>
          </div>
        </div>
      </section>

      {/* Live MapLibre GL Fleet Map */}
      <section aria-label="Live fleet corridor map">
        <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-extrabold tracking-[-0.03em] text-slate-950">
                Live Fleet Map
              </h2>
            </div>

            {routes.length > 0 && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Route map switcher">
                {routes.map((route) => {
                  const routeTrip = trips.find((t) => t.routeId === route.id);
                  const routeBus = buses.find((b) => b.id === route.assignedBusId);
                  const active = route.id === selectedRoute?.id;
                  return (
                    <button
                      key={route.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedRouteId(route.id)}
                      className={
                        active
                          ? 'inline-flex items-center gap-2 rounded-2xl bg-[#6c1d45] px-4 py-2 text-xs font-bold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors'
                          : 'inline-flex items-center gap-2 rounded-2xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-800 transition-colors hover:bg-slate-200'
                      }
                    >
                      <span>
                        {route.code} · {routeBus?.code ?? route.name}
                      </span>
                      {routeTrip?.sharingLocation && (
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full bg-emerald-400"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-4">
            <BusLiveMap
              key={selectedRoute?.id ?? 'fleet-default'}
              stops={mapStops}
              routePath={selectedRoutePath}
              bus={busMarker}
              buses={otherActiveBusMarkers}
              userLocation={userLocation}
              center={userLocation ?? PSGITECH_CAMPUS}
              routeColor={selectedRouteColor}
              heightClassName="h-[420px] lg:h-[480px]"
              ariaLabel={
                selectedRoute
                  ? `Live map for ${selectedRoute.name}`
                  : 'PSG iTech live fleet map'
              }
            />

            {selectedRoute && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-[#f5f8f7] px-4 py-3 text-xs">
                <div className="space-y-0.5">
                  <p className="text-sm font-extrabold text-slate-950">
                    {selectedRoute.code} — {selectedRoute.name}
                  </p>
                  <p className="text-slate-500">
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
                      <span className="font-semibold text-slate-500 tabular-eta">
                        Updated {formatRelativeTime(selectedTrip.updatedAt)}
                      </span>
                    </>
                  ) : (
                    <StatusBadge status="idle" label="Not started" size="sm" />
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Fleet Bus Cards */}
      <section aria-label="Campus fleet status">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-extrabold tracking-[-0.03em] text-slate-950">
            Fleet Status
          </h2>
        </div>

        {buses.length === 0 ? (
          <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
            <EmptyGateState
              title="No buses added yet"
              description="Add buses and drivers to start tracking campus routes."
              action={
                <button
                  type="button"
                  data-testid="empty-add-bus-btn"
                  onClick={onGoToBusesTab}
                  className="inline-flex items-center gap-2 rounded-2xl bg-[#6c1d45] px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637]"
                >
                  <Plus className="h-4 w-4 text-[#f2c966]" aria-hidden="true" />
                  Go to Buses &amp; Drivers
                </button>
              }
            />
          </div>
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
                <article
                  key={bus.id}
                  data-testid="fleet-bus-card"
                  className={
                    isSelected
                      ? 'rounded-[28px] border-2 border-[#6c1d45] bg-white p-6 shadow-md shadow-[#6c1d45]/10 transition-all'
                      : 'rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm transition-all hover:border-slate-300'
                  }
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <span
                          className={
                            isSelected
                              ? 'grid h-9 w-9 place-items-center rounded-xl bg-[#6c1d45] text-[#f2c966]'
                              : 'grid h-9 w-9 place-items-center rounded-xl bg-slate-950 text-[#f2c966]'
                          }
                        >
                          <BusIcon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                          {bus.code}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs font-semibold text-slate-500 tabular-eta">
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

                  <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-sm">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                        Route
                      </p>
                      <p className="mt-0.5 font-bold text-slate-950">
                        {route ? `${route.code} · ${route.name}` : 'Unassigned'}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                        <UserCheck className="h-3.5 w-3.5 text-[#6c1d45]" aria-hidden="true" />
                        <span>{driver ? driver.name : 'No driver assigned'}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-bold text-slate-900 tabular-eta">
                        <Gauge className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        {trip?.currentLocation
                          ? `${Math.round(trip.currentLocation.speedKmh)} km/h`
                          : 'Parked'}
                      </span>
                    </div>

                    <div className="rounded-2xl bg-[#f5f8f7] px-3.5 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500">
                          <MapPin className="h-3.5 w-3.5 text-[#6c1d45]" aria-hidden="true" />
                          <span>Next stop</span>
                        </span>
                        {trip?.activeDelayMinutes ? (
                          <span className="text-xs font-bold text-amber-700 tabular-eta">
                            +{trip.activeDelayMinutes} min
                            {trip.activeDelayReason
                              ? ` (${formatDelayReasonLabel(trip.activeDelayReason)})`
                              : ''}
                          </span>
                        ) : (
                          <span className="text-xs font-bold text-emerald-700">
                            On schedule
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-baseline justify-between gap-2">
                        <p className="truncate text-sm font-bold text-slate-950">
                          {trip?.reachedCollege
                            ? 'PSG iTech Campus'
                            : nextStopEta
                              ? nextStopEta.stopName
                              : route?.stops[0]?.name ?? 'Depot'}
                        </p>
                        <span className="shrink-0 text-sm font-extrabold text-emerald-700 tabular-eta">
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

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={!route}
                      onClick={() => {
                        if (route) setSelectedRouteId(route.id);
                      }}
                      className={
                        isSelected
                          ? 'rounded-2xl bg-[#6c1d45] px-4 py-2 text-xs font-bold text-white shadow-md shadow-[#6c1d45]/20 disabled:opacity-40'
                          : 'rounded-2xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-800 transition-colors hover:bg-slate-200 disabled:opacity-40'
                      }
                    >
                      {isSelected ? 'Viewing on Map' : 'Track on Map'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
