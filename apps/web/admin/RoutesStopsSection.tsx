'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  MapPin,
  Plus,
  Route as RouteIcon,
  Trash2,
} from 'lucide-react';
import {
  computePolylineDistanceKm,
  snapToRoute,
  TIME_24H_REGEX,
  type BusRoute,
  type RouteStop,
  type Trip,
} from '@bus-track/shared';
import {
  BusLiveMap,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyGateState,
  type LatLngPoint,
} from '@bus-track/ui';
import { buildBusMarkerForTrip, buildMapStopsForRoute } from './types';

export interface RoutesStopsSectionProps {
  routes: BusRoute[];
  trips: Trip[];
  busCodeById: Record<string, string>;
  onUpsertRoute: (route: BusRoute, summaryMessage: string) => void;
}

function recalculateRouteGeometry(
  route: BusRoute,
  nextStops: RouteStop[],
  preserveDensePolyline: boolean
): BusRoute {
  const lastAddedStop =
    preserveDensePolyline && nextStops.length > route.stops.length
      ? nextStops[nextStops.length - 1]
      : undefined;
  const nextPolyline = preserveDensePolyline
    ? lastAddedStop
      ? [...route.polyline, lastAddedStop.location]
      : [...route.polyline]
    : nextStops.map((s) => s.location);

  const reindexedStops: RouteStop[] = nextStops.map((stop, idx) => {
    const snapped = snapToRoute(stop.location, nextPolyline);
    return {
      ...stop,
      sequence: idx,
      distanceFromStartKm: snapped.distanceFromStartKm,
    };
  });

  return {
    ...route,
    stops: reindexedStops,
    polyline: nextPolyline,
    totalDistanceKm: computePolylineDistanceKm(nextPolyline),
  };
}

export function RoutesStopsSection({
  routes,
  trips,
  busCodeById,
  onUpsertRoute,
}: RoutesStopsSectionProps) {
  const [selectedRouteId, setSelectedRouteId] = useState<string>(
    routes[0]?.id ?? ''
  );
  const [draftPin, setDraftPin] = useState<LatLngPoint | null>(null);
  const [stopName, setStopName] = useState<string>('');
  const [landmark, setLandmark] = useState<string>('');
  const [scheduledTime, setScheduledTime] = useState<string>('07:40');
  const [latInput, setLatInput] = useState<string>('');
  const [lngInput, setLngInput] = useState<string>('');
  const [stopError, setStopError] = useState<string | null>(null);

  useEffect(() => {
    if (routes.length > 0 && !routes.some((r) => r.id === selectedRouteId)) {
      setSelectedRouteId(routes[0]?.id ?? '');
    }
  }, [routes, selectedRouteId]);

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

  const mapStops = useMemo(
    () =>
      selectedRoute ? buildMapStopsForRoute(selectedRoute, selectedTrip) : [],
    [selectedRoute, selectedTrip]
  );

  const busMarker = useMemo(() => {
    if (!selectedRoute) return null;
    const code = selectedRoute.assignedBusId
      ? busCodeById[selectedRoute.assignedBusId]
      : undefined;
    return buildBusMarkerForTrip(selectedTrip, code);
  }, [busCodeById, selectedRoute, selectedTrip]);

  const handleMapClick = (coords: LatLngPoint) => {
    setDraftPin(coords);
    setLatInput(coords.lat.toFixed(6));
    setLngInput(coords.lng.toFixed(6));
    setStopError(null);
  };

  const handleAddStop = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedRoute) return;

    const trimmedName = stopName.trim();
    const parsedLat = Number(latInput);
    const parsedLng = Number(lngInput);

    if (trimmedName.length < 2) {
      setStopError('Enter a stop name (at least 2 characters).');
      return;
    }
    if (!TIME_24H_REGEX.test(scheduledTime.trim())) {
      setStopError('Scheduled time must use 24-hour HH:mm format (e.g., 07:40).');
      return;
    }
    if (
      !Number.isFinite(parsedLat) ||
      !Number.isFinite(parsedLng) ||
      latInput.trim() === '' ||
      lngInput.trim() === '' ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      parsedLng < -180 ||
      parsedLng > 180
    ) {
      setStopError('Click the map or enter valid latitude and longitude coordinates.');
      return;
    }

    setStopError(null);

    const newStop: RouteStop = {
      stopId: `stop-${Date.now().toString(36)}`,
      name: trimmedName,
      landmark: landmark.trim() || undefined,
      location: {
        lat: Number(parsedLat.toFixed(6)),
        lng: Number(parsedLng.toFixed(6)),
      },
      sequence: selectedRoute.stops.length,
      scheduledTime: scheduledTime.trim(),
      distanceFromStartKm: selectedRoute.totalDistanceKm,
    };

    const nextStops = [...selectedRoute.stops, newStop];
    const updatedRoute = recalculateRouteGeometry(
      selectedRoute,
      nextStops,
      true
    );

    onUpsertRoute(
      updatedRoute,
      `Added stop "${trimmedName}" to ${selectedRoute.name}.`
    );

    setStopName('');
    setLandmark('');
    setDraftPin(null);
    setLatInput('');
    setLngInput('');
  };

  const handleMoveStop = (index: number, direction: -1 | 1) => {
    if (!selectedRoute) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= selectedRoute.stops.length) return;

    const nextStops = [...selectedRoute.stops];
    const moving = nextStops[index];
    const swap = nextStops[targetIndex];
    if (!moving || !swap) return;

    nextStops[index] = swap;
    nextStops[targetIndex] = moving;

    const updatedRoute = recalculateRouteGeometry(
      selectedRoute,
      nextStops,
      false
    );
    onUpsertRoute(
      updatedRoute,
      `Moved "${moving.name}" to stop #${targetIndex + 1}.`
    );
  };

  const handleDeleteStop = (stopId: string, name: string) => {
    if (!selectedRoute) return;
    if (selectedRoute.stops.length <= 2) {
      setStopError('A route must keep at least 2 stops.');
      return;
    }
    const nextStops = selectedRoute.stops.filter((s) => s.stopId !== stopId);
    const updatedRoute = recalculateRouteGeometry(
      selectedRoute,
      nextStops,
      false
    );
    onUpsertRoute(
      updatedRoute,
      `Removed stop "${name}" from ${selectedRoute.name}.`
    );
  };

  return (
    <div data-testid="admin-routes-editor" className="space-y-6">
      {/* Route Selector Cards */}
      <section aria-label="Campus routes directory">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-charcoal dark:text-road-white">
            Routes &amp; Departure Timetables
          </h2>
          <p className="text-xs text-ink-muted dark:text-[#A6ADB6]">
            Select a route below to edit stops or click the map to pin a new boarding point
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {routes.map((route) => {
            const isSelected = route.id === selectedRoute?.id;
            const assignedBusCode = route.assignedBusId
              ? busCodeById[route.assignedBusId] ?? route.assignedBusId
              : 'Unassigned';
            return (
              <button
                key={route.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  setSelectedRouteId(route.id);
                  setDraftPin(null);
                  setStopError(null);
                }}
                className={`rounded-card border p-4 text-left transition-colors ${
                  isSelected
                    ? 'border-charcoal bg-amber-bus-soft dark:border-amber-bus dark:bg-[#332A14]'
                    : 'border-border-warm bg-surface hover:border-charcoal/40 dark:border-[#3A3F47] dark:bg-asphalt dark:hover:border-amber-bus/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wide text-charcoal dark:text-amber-bus">
                    <RouteIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    {route.code} · {assignedBusCode}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-border-warm bg-surface px-2 py-0.5 text-xs font-semibold text-charcoal tabular-eta dark:border-[#3A3F47] dark:bg-asphalt-deep dark:text-road-white">
                    <Clock className="h-3 w-3 text-amber-bus" aria-hidden="true" />
                    {route.startTime}
                  </span>
                </div>
                <p className="mt-2 font-display text-base font-bold text-charcoal dark:text-road-white">
                  {route.name}
                </p>
                <p className="mt-1 text-xs text-ink-muted dark:text-[#C9C5BC]">
                  {route.stops.length} stops · {route.totalDistanceKm.toFixed(1)} km
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {selectedRoute ? (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Interactive Map + Add Stop Form */}
          <section aria-label="Interactive stop placement map" className="space-y-4 lg:col-span-7">
            <Card padding="md">
              <CardHeader>
                <div>
                  <CardTitle>
                    Map Editor — {selectedRoute.code} {selectedRoute.name}
                  </CardTitle>
                  <p className="mt-1 text-xs text-ink-muted dark:text-[#A6ADB6]">
                    Click anywhere on the map to pick coordinates for a new boarding stop
                  </p>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <BusLiveMap
                  key={`editor-${selectedRoute.id}`}
                  stops={mapStops}
                  routePath={selectedRoute.polyline}
                  bus={busMarker}
                  editable={true}
                  onMapClick={handleMapClick}
                  draftPin={draftPin}
                  heightClassName="h-[320px] sm:h-[380px]"
                  ariaLabel={`Editable stop map for ${selectedRoute.name}`}
                />

                <form
                  onSubmit={handleAddStop}
                  className="space-y-3 rounded-control border border-border-warm bg-warm-grey p-4 dark:border-[#3A3F47] dark:bg-asphalt-deep"
                  noValidate
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-charcoal dark:text-road-white">
                      Add Stop to {selectedRoute.name}
                    </h3>
                    {draftPin && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-bus px-2 py-0.5 text-[11px] font-semibold text-charcoal tabular-eta">
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                        Pin selected
                      </span>
                    )}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="admin-stop-name"
                        className="block text-xs font-semibold text-charcoal dark:text-road-white"
                      >
                        Stop name
                      </label>
                      <input
                        id="admin-stop-name"
                        type="text"
                        value={stopName}
                        onChange={(e) => setStopName(e.target.value)}
                        placeholder="Example: Adyar Signal Bus Bay"
                        className="mt-1 h-10 w-full rounded-control border border-border-warm bg-surface px-3 text-sm text-charcoal focus:border-charcoal focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white dark:focus:border-amber-bus"
                        required
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="admin-stop-time"
                        className="block text-xs font-semibold text-charcoal dark:text-road-white"
                      >
                        Scheduled time (24h)
                      </label>
                      <input
                        id="admin-stop-time"
                        type="text"
                        value={scheduledTime}
                        onChange={(e) => setScheduledTime(e.target.value)}
                        placeholder="07:40"
                        className="mt-1 h-10 w-full rounded-control border border-border-warm bg-surface px-3 text-sm text-charcoal tabular-eta focus:border-charcoal focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white dark:focus:border-amber-bus"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="admin-stop-landmark"
                      className="block text-xs font-semibold text-charcoal dark:text-road-white"
                    >
                      Landmark (optional)
                    </label>
                    <input
                      id="admin-stop-landmark"
                      type="text"
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value)}
                      placeholder="Opposite main bus shelter"
                      className="mt-1 h-10 w-full rounded-control border border-border-warm bg-surface px-3 text-sm text-charcoal focus:border-charcoal focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white dark:focus:border-amber-bus"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="admin-stop-lat"
                        className="block text-xs font-semibold text-charcoal dark:text-road-white"
                      >
                        Latitude (click map or enter)
                      </label>
                      <input
                        id="admin-stop-lat"
                        type="number"
                        step="0.000001"
                        value={latInput}
                        onChange={(e) => {
                          setLatInput(e.target.value);
                          const lat = Number(e.target.value);
                          const lng = Number(lngInput);
                          if (Number.isFinite(lat) && Number.isFinite(lng) && lngInput.trim() !== '') {
                            setDraftPin({ lat, lng });
                          }
                        }}
                        placeholder="13.004200"
                        className="mt-1 h-10 w-full rounded-control border border-border-warm bg-surface px-3 text-sm text-charcoal tabular-eta focus:border-charcoal focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white dark:focus:border-amber-bus"
                        required
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="admin-stop-lng"
                        className="block text-xs font-semibold text-charcoal dark:text-road-white"
                      >
                        Longitude (click map or enter)
                      </label>
                      <input
                        id="admin-stop-lng"
                        type="number"
                        step="0.000001"
                        value={lngInput}
                        onChange={(e) => {
                          setLngInput(e.target.value);
                          const lat = Number(latInput);
                          const lng = Number(e.target.value);
                          if (Number.isFinite(lat) && Number.isFinite(lng) && latInput.trim() !== '') {
                            setDraftPin({ lat, lng });
                          }
                        }}
                        placeholder="80.241100"
                        className="mt-1 h-10 w-full rounded-control border border-border-warm bg-surface px-3 text-sm text-charcoal tabular-eta focus:border-charcoal focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white dark:focus:border-amber-bus"
                        required
                      />
                    </div>
                  </div>

                  {stopError && (
                    <p
                      role="alert"
                      className="rounded-control border border-status-alert/30 bg-[#FCECEB] px-3 py-2 text-xs font-medium text-status-alert dark:bg-[#351918] dark:text-[#FCA5A5]"
                    >
                      {stopError}
                    </p>
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                  >
                    Add Stop to Route
                  </Button>
                </form>
              </CardContent>
            </Card>
          </section>

          {/* Ordered Stops List */}
          <section aria-label="Ordered route stops" className="lg:col-span-5">
            <Card padding="md">
              <CardHeader>
                <div>
                  <CardTitle>Ordered Stops ({selectedRoute.stops.length})</CardTitle>
                  <p className="mt-1 text-xs text-ink-muted dark:text-[#A6ADB6]">
                    Reorder boarding sequence or remove stops. Changes save immediately.
                  </p>
                </div>
              </CardHeader>

              <CardContent>
                <ol className="space-y-2.5">
                  {selectedRoute.stops.map((stop, index) => (
                    <li
                      key={stop.stopId}
                      className="rounded-control border border-border-warm bg-warm-grey p-3 dark:border-[#3A3F47] dark:bg-asphalt-deep"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-charcoal font-display text-xs font-bold text-amber-bus tabular-eta">
                            {index + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-display text-sm font-bold text-charcoal dark:text-road-white">
                                {stop.name}
                              </p>
                              {stop.isCampus && (
                                <span className="rounded-full bg-amber-bus px-2 py-0.5 text-[10px] font-bold uppercase text-charcoal">
                                  Campus
                                </span>
                              )}
                            </div>
                            {stop.landmark && (
                              <p className="text-xs text-ink-muted dark:text-[#A6ADB6]">
                                {stop.landmark}
                              </p>
                            )}
                            <p className="mt-1 text-[11px] text-ink-muted tabular-eta dark:text-[#A6ADB6]">
                              Sched. {stop.scheduledTime} · {stop.location.lat.toFixed(4)},{' '}
                              {stop.location.lng.toFixed(4)}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={index === 0}
                            aria-label={`Move ${stop.name} up`}
                            title="Move Up"
                            onClick={() => handleMoveStop(index, -1)}
                            className="flex h-8 w-8 items-center justify-center rounded-control border border-border-warm bg-surface text-charcoal transition-colors hover:bg-amber-bus-soft disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={index === selectedRoute.stops.length - 1}
                            aria-label={`Move ${stop.name} down`}
                            title="Move Down"
                            onClick={() => handleMoveStop(index, 1)}
                            className="flex h-8 w-8 items-center justify-center rounded-control border border-border-warm bg-surface text-charcoal transition-colors hover:bg-amber-bus-soft disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white"
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={selectedRoute.stops.length <= 2}
                            aria-label={`Delete ${stop.name}`}
                            title={
                              selectedRoute.stops.length <= 2
                                ? 'Routes require at least 2 stops'
                                : 'Delete stop'
                            }
                            onClick={() => handleDeleteStop(stop.stopId, stop.name)}
                            className="flex h-8 w-8 items-center justify-center rounded-control border border-border-warm bg-surface text-status-alert transition-colors hover:bg-[#FCECEB] disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#3A3F47] dark:bg-asphalt dark:hover:bg-[#351918]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          </section>
        </div>
      ) : (
        <EmptyGateState
          title="No routes available"
          description="Reset demo data to load the 3 seeded campus bus routes."
        />
      )}
    </div>
  );
}
