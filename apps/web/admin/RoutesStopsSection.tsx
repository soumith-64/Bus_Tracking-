'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Clock,
  MapPin,
  Moon,
  Navigation,
  Plus,
  Route as RouteIcon,
  Search,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  computePolylineDistanceKm,
  fetchRoadRoute,
  PSGITECH_CAMPUS,
  snapToRoute,
  TIME_24H_REGEX,
  type BusRoute,
  type GeoPoint,
  type OptimizedRouteProposal,
  type RouteDirection,
  type RouteStop,
  type StudentLocationSample,
  type Trip,
  type UserProfile,
} from '@bus-track/shared';
import {
  BusLiveMap,
  EmptyGateState,
  type LatLngPoint,
} from '@bus-track/ui';
import { RouteAgentPanel } from './RouteAgentPanel';
import { buildBusMarkerForTrip, buildMapStopsForRoute } from './types';

export interface RoutesStopsSectionProps {
  routes: BusRoute[];
  trips: Trip[];
  busCodeById: Record<string, string>;
  userLocation: GeoPoint | null;
  samples?: StudentLocationSample[];
  proposals?: OptimizedRouteProposal[];
  users?: UserProfile[];
  onUpsertRoute: (route: BusRoute, summaryMessage: string) => void;
  onDeleteRoute: (routeId: string, routeName: string) => void;
  onProposalSaved?: (proposal: OptimizedRouteProposal) => void;
  onApplyProposal?: (proposalId: string) => void;
}

const ROUTE_ACCENT_COLORS = ['#059669', '#6c1d45', '#0f172a'] as const;

function createCampusStop(direction: RouteDirection, scheduledTime?: string): RouteStop {
  return {
    stopId: 'stop-psgitech-campus',
    name: 'PSG iTech Campus',
    landmark: 'Neelambur, NH544 Main Gate',
    location: { ...PSGITECH_CAMPUS },
    sequence: 0,
    scheduledTime: scheduledTime ?? (direction === 'from_college' ? '16:45' : '08:30'),
    distanceFromStartKm: 0,
    isCampus: true,
  };
}

function isCampusStopEntry(stop: RouteStop): boolean {
  return Boolean(stop.isCampus) || /psg\s*i?tech/i.test(stop.name);
}

/**
 * Ensures PSG iTech Campus is ALWAYS the LAST stop for Morning (`to_college`)
 * and ALWAYS the FIRST stop for Evening (`from_college`).
 */
function normalizeStopsForDirection(
  stops: RouteStop[],
  direction: RouteDirection
): RouteStop[] {
  const existingCampus = stops.find(isCampusStopEntry);
  const nonCampusStops = stops.filter((s) => !isCampusStopEntry(s));
  const campusStop: RouteStop = existingCampus
    ? {
        ...existingCampus,
        isCampus: true,
        scheduledTime:
          existingCampus.scheduledTime ||
          (direction === 'from_college' ? '16:45' : '08:30'),
      }
    : createCampusStop(direction);

  return direction === 'from_college'
    ? [campusStop, ...nonCampusStops]
    : [...nonCampusStops, campusStop];
}

function recalculateRouteGeometry(
  route: BusRoute,
  nextStops: RouteStop[],
  customPolyline?: GeoPoint[],
  customTotalDistanceKm?: number
): BusRoute {
  const nextPolyline =
    customPolyline && customPolyline.length >= 2
      ? customPolyline
      : nextStops.map((s) => s.location);

  const reindexedStops: RouteStop[] = nextStops.map((stop, idx) => {
    const distance =
      nextPolyline.length >= 2
        ? snapToRoute(stop.location, nextPolyline).distanceFromStartKm
        : 0;
    return {
      ...stop,
      sequence: idx,
      distanceFromStartKm: distance,
    };
  });

  return {
    ...route,
    stops: reindexedStops,
    polyline: nextPolyline,
    totalDistanceKm:
      typeof customTotalDistanceKm === 'number' && customTotalDistanceKm > 0
        ? customTotalDistanceKm
        : nextPolyline.length >= 2
          ? computePolylineDistanceKm(nextPolyline)
          : 0,
  };
}

export function RoutesStopsSection({
  routes,
  trips,
  busCodeById,
  userLocation,
  samples = [],
  proposals = [],
  users = [],
  onUpsertRoute,
  onDeleteRoute,
  onProposalSaved,
  onApplyProposal,
}: RoutesStopsSectionProps) {
  // Create Route form state
  const [newRouteCode, setNewRouteCode] = useState('');
  const [newRouteName, setNewRouteName] = useState('');
  const [newDirection, setNewDirection] = useState<RouteDirection>('to_college');
  const [newStartTime, setNewStartTime] = useState('07:30');
  const [routeError, setRouteError] = useState<string | null>(null);

  // Stop editor state
  const [selectedRouteId, setSelectedRouteId] = useState<string>(
    routes[0]?.id ?? ''
  );
  const [draftPin, setDraftPin] = useState<LatLngPoint | null>(null);
  const [pinnedPlaceLabel, setPinnedPlaceLabel] = useState<string>('');
  const [placeSearchQuery, setPlaceSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<
    Array<{ lat: number; lng: number; label: string; fullName: string }>
  >([]);
  const [searchingPlace, setSearchingPlace] = useState<boolean>(false);
  const [snappingRoads, setSnappingRoads] = useState<boolean>(false);
  const [stopName, setStopName] = useState<string>('');
  const [landmark, setLandmark] = useState<string>('');
  const [scheduledTime, setScheduledTime] = useState<string>('07:40');
  const [stopError, setStopError] = useState<string | null>(null);

  useEffect(() => {
    if (routes.length > 0 && !routes.some((r) => r.id === selectedRouteId)) {
      setSelectedRouteId(routes[0]?.id ?? '');
    } else if (routes.length === 0 && selectedRouteId !== '') {
      setSelectedRouteId('');
    }
  }, [routes, selectedRouteId]);

  const selectedRouteIndex = useMemo(() => {
    const idx = routes.findIndex((r) => r.id === selectedRouteId);
    return idx >= 0 ? idx : 0;
  }, [routes, selectedRouteId]);

  const selectedRoute = useMemo(
    () => routes[selectedRouteIndex] ?? null,
    [routes, selectedRouteIndex]
  );

  const selectedRouteColor =
    ROUTE_ACCENT_COLORS[selectedRouteIndex % ROUTE_ACCENT_COLORS.length] ?? '#059669';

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

  const handleCreateRoute = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = newRouteCode.trim().toUpperCase();
    const name = newRouteName.trim();
    const startTime = newStartTime.trim();

    if (code.length < 1) {
      setRouteError('Enter a route code (e.g., R1).');
      return;
    }
    if (name.length < 3) {
      setRouteError('Enter a route name (e.g., Gandhipuram - PSG iTech).');
      return;
    }
    if (!TIME_24H_REGEX.test(startTime)) {
      setRouteError('Departure time must be 24-hour HH:mm (e.g., 07:30).');
      return;
    }

    setRouteError(null);
    const id = `route-${Date.now().toString(36)}`;
    const campusStop = createCampusStop(
      newDirection,
      newDirection === 'from_college' ? startTime : '08:30'
    );
    const created: BusRoute = {
      id,
      code,
      name,
      description: `${code} · ${name}`,
      direction: newDirection,
      startTime,
      stops: [campusStop],
      polyline: [campusStop.location],
      totalDistanceKm: 0,
      historicalSpeedKmh: 28,
      assignedBusId: null,
      assignedDriverId: null,
      active: true,
    };

    onUpsertRoute(
      created,
      `Created ${newDirection === 'from_college' ? 'Evening' : 'Morning'} route ${code} — ${name} (PSG iTech pinned as ${newDirection === 'from_college' ? 'first' : 'end'} stop).`
    );
    setSelectedRouteId(id);
    setNewRouteCode('');
    setNewRouteName('');
    setNewStartTime(newDirection === 'from_college' ? '16:45' : '07:30');
  };

  const handleMapClick = (coords: LatLngPoint) => {
    setDraftPin(coords);
    setPinnedPlaceLabel('Location pinned on map');
    setStopError(null);

    // Reverse geocode via OpenStreetMap Nominatim to suggest stop name automatically
    fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.lat}&lon=${coords.lng}&zoom=16`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { display_name?: string } | null) => {
        if (data?.display_name) {
          const shortPlace = data.display_name
            .split(',')
            .slice(0, 2)
            .join(', ')
            .trim();
          setPinnedPlaceLabel(shortPlace);
          setStopName((prev) => (prev.trim() ? prev : shortPlace));
        }
      })
      .catch(() => undefined);
  };

  const saveRouteWithRoadSnap = async (
    route: BusRoute,
    nextStops: RouteStop[],
    summaryMessage: string
  ) => {
    // Optimistically save stop order right away
    const immediateRoute = recalculateRouteGeometry(route, nextStops);
    onUpsertRoute(immediateRoute, summaryMessage);

    if (nextStops.length < 2) return;

    setSnappingRoads(true);
    try {
      const road = await fetchRoadRoute(nextStops.map((s) => s.location));
      if (road.snappedToRoads && road.polyline.length >= 2) {
        const roadSnappedRoute = recalculateRouteGeometry(
          route,
          nextStops,
          road.polyline,
          road.totalDistanceKm
        );
        onUpsertRoute(
          roadSnappedRoute,
          `Route snapped to real roads (${road.totalDistanceKm.toFixed(1)} km).`
        );
      }
    } finally {
      setSnappingRoads(false);
    }
  };

  const handlePlaceSearch = async () => {
    const q = placeSearchQuery.trim();
    if (!q) return;
    setSearchingPlace(true);
    setStopError(null);
    setSearchResults([]);
    try {
      // Prioritize Coimbatore / Tamil Nadu results while still allowing any place globally
      const viewbox = '76.75,11.25,77.25,10.85';
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=4&viewbox=${viewbox}&q=${encodeURIComponent(q)}`
      );
      if (!res.ok) {
        setStopError('Could not search places right now. Click directly on the map to pin.');
        return;
      }
      const results = (await res.json()) as Array<{
        lat: string;
        lon: string;
        display_name?: string;
      }>;
      const parsed = results
        .map((item) => {
          const lat = Number(item.lat);
          const lng = Number(item.lon);
          const fullName = item.display_name || q;
          const label = fullName.split(',').slice(0, 2).join(', ').trim();
          return { lat, lng, label, fullName };
        })
        .filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lng));

      const top = parsed[0];
      if (!top) {
        setStopError('No matching place found. Click directly on the map to drop a pin.');
        return;
      }

      setSearchResults(parsed);
      setDraftPin({ lat: top.lat, lng: top.lng });
      setPinnedPlaceLabel(top.label);
      setStopName(top.label);
    } catch {
      setStopError('Search unavailable offline. Click anywhere on the map to drop a pin.');
    } finally {
      setSearchingPlace(false);
    }
  };

  const handleAddStop = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedRoute) return;

    const trimmedName = stopName.trim();

    if (trimmedName.length < 2) {
      setStopError('Enter a stop name (at least 2 characters).');
      return;
    }
    if (!TIME_24H_REGEX.test(scheduledTime.trim())) {
      setStopError('Scheduled time must use 24-hour HH:mm format (e.g., 07:40).');
      return;
    }
    if (!draftPin) {
      setStopError('Search a place or click directly on the map to drop a stop pin.');
      return;
    }

    setStopError(null);

    const isAddingCampus = /psg\s*i?tech/i.test(trimmedName);
    const newStop: RouteStop = {
      stopId: isAddingCampus ? 'stop-psgitech-campus' : `stop-${Date.now().toString(36)}`,
      name: trimmedName,
      landmark: landmark.trim() || undefined,
      location: {
        lat: Number(draftPin.lat.toFixed(6)),
        lng: Number(draftPin.lng.toFixed(6)),
      },
      sequence: selectedRoute.stops.length,
      scheduledTime: scheduledTime.trim(),
      distanceFromStartKm: selectedRoute.totalDistanceKm,
      isCampus: isAddingCampus,
    };

    // Keep PSG iTech Campus pinned as LAST stop in Morning and FIRST stop in Evening
    const baseStops = isAddingCampus
      ? selectedRoute.stops.filter((s) => !isCampusStopEntry(s))
      : selectedRoute.stops;
    const nextStops = normalizeStopsForDirection(
      [...baseStops, newStop],
      selectedRoute.direction
    );
    void saveRouteWithRoadSnap(
      selectedRoute,
      nextStops,
      `Added stop "${trimmedName}" to ${selectedRoute.name}.`
    );

    setStopName('');
    setLandmark('');
    setDraftPin(null);
    setPinnedPlaceLabel('');
    setPlaceSearchQuery('');
    setSearchResults([]);
  };

  const handleToggleRouteDirection = (targetDirection: RouteDirection) => {
    if (!selectedRoute) return;
    const nonCampus = selectedRoute.stops.filter((s) => !isCampusStopEntry(s));
    const orderedNonCampus =
      selectedRoute.direction !== targetDirection
        ? [...nonCampus].reverse()
        : nonCampus;
    const campusStop = createCampusStop(
      targetDirection,
      targetDirection === 'from_college' ? selectedRoute.startTime : '08:30'
    );
    const nextStops =
      targetDirection === 'from_college'
        ? [campusStop, ...orderedNonCampus]
        : [...orderedNonCampus, campusStop];

    const updatedRoute: BusRoute = {
      ...selectedRoute,
      direction: targetDirection,
      startTime:
        targetDirection === 'from_college' && selectedRoute.startTime < '12:00'
          ? '16:45'
          : targetDirection === 'to_college' && selectedRoute.startTime >= '12:00'
            ? '07:30'
            : selectedRoute.startTime,
    };

    void saveRouteWithRoadSnap(
      updatedRoute,
      nextStops,
      targetDirection === 'from_college'
        ? `Switched ${selectedRoute.code} to Evening (PSG iTech as first stop).`
        : `Switched ${selectedRoute.code} to Morning (PSG iTech as end stop).`
    );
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

    void saveRouteWithRoadSnap(
      selectedRoute,
      nextStops,
      `Moved "${moving.name}" to stop #${targetIndex + 1}.`
    );
  };

  const handleDeleteStop = (stopId: string, name: string) => {
    if (!selectedRoute) return;
    const nextStops = selectedRoute.stops.filter((s) => s.stopId !== stopId);
    void saveRouteWithRoadSnap(
      selectedRoute,
      nextStops,
      `Removed stop "${name}" from ${selectedRoute.name}.`
    );
  };

  const handleManualRoadSnap = () => {
    if (!selectedRoute || selectedRoute.stops.length < 1) return;
    const normalized = normalizeStopsForDirection(
      selectedRoute.stops,
      selectedRoute.direction
    );
    void saveRouteWithRoadSnap(
      selectedRoute,
      normalized,
      `Snapping ${selectedRoute.name} to real roads with PSG iTech Campus...`
    );
  };

  return (
    <div data-testid="admin-routes-editor" className="space-y-6">
      {/* Create New Route Form */}
      <section aria-label="Create new route">
        <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
            Create New Route
          </h2>

          <form
            onSubmit={handleCreateRoute}
            className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
            noValidate
          >
            <div>
              <label
                htmlFor="new-route-code"
                className="block text-xs font-bold text-slate-700"
              >
                Route code
              </label>
              <input
                id="new-route-code"
                data-testid="new-route-code"
                type="text"
                value={newRouteCode}
                onChange={(e) => setNewRouteCode(e.target.value)}
                placeholder="R1"
                className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
                required
              />
            </div>

            <div>
              <label
                htmlFor="new-route-name"
                className="block text-xs font-bold text-slate-700"
              >
                Route name
              </label>
              <input
                id="new-route-name"
                data-testid="new-route-name"
                type="text"
                value={newRouteName}
                onChange={(e) => setNewRouteName(e.target.value)}
                placeholder="Gandhipuram - PSG iTech"
                className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3.5 text-sm font-medium text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
                required
              />
            </div>

            <div>
              <label
                htmlFor="new-route-direction"
                className="block text-xs font-bold text-slate-700"
              >
                Trip Shift
              </label>
              <select
                id="new-route-direction"
                value={newDirection}
                onChange={(e) => {
                  const dir = e.target.value as RouteDirection;
                  setNewDirection(dir);
                  setNewStartTime(dir === 'from_college' ? '16:45' : '07:30');
                }}
                className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
              >
                <option value="to_college">Morning (Ends at PSG iTech)</option>
                <option value="from_college">Evening (Starts at PSG iTech)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="new-route-time"
                className="block text-xs font-bold text-slate-700"
              >
                Departure time (24h)
              </label>
              <input
                id="new-route-time"
                data-testid="new-route-time"
                type="text"
                value={newStartTime}
                onChange={(e) => setNewStartTime(e.target.value)}
                placeholder="07:30"
                className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3.5 text-sm font-semibold text-slate-950 tabular-eta outline-none focus:border-emerald-600 focus:bg-white"
                required
              />
            </div>

            <div>
              <button
                type="submit"
                data-testid="create-route-btn"
                className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-4 text-sm font-bold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637]"
              >
                <Plus className="h-4 w-4 text-[#f2c966]" aria-hidden="true" />
                Create Route
              </button>
            </div>
          </form>

          {routeError && (
            <p
              role="alert"
              className="mt-3 rounded-2xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200"
            >
              {routeError}
            </p>
          )}
        </div>
      </section>

      {/* Route Selector Cards */}
      {routes.length > 0 && (
        <section aria-label="Campus routes directory">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
              Routes ({routes.length})
            </h2>
          </div>

          <div className="grid gap-3.5 md:grid-cols-3">
            {routes.map((route) => {
              const isSelected = route.id === selectedRoute?.id;
              const assignedBusCode = route.assignedBusId
                ? busCodeById[route.assignedBusId] ?? route.assignedBusId
                : 'Unassigned';
              return (
                <div
                  key={route.id}
                  className={
                    isSelected
                      ? 'rounded-[28px] bg-slate-950 p-5 text-white shadow-xl transition-all'
                      : 'rounded-[28px] border border-slate-200 bg-white p-5 text-slate-950 shadow-sm transition-all hover:border-[#6c1d45]/40'
                  }
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setSelectedRouteId(route.id);
                        setDraftPin(null);
                        setStopError(null);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={
                            isSelected
                              ? 'inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-[0.14em] text-[#f2c966]'
                              : 'inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-[0.14em] text-[#6c1d45]'
                          }
                        >
                          <RouteIcon className="h-3.5 w-3.5" aria-hidden="true" />
                          {route.code} · {assignedBusCode}
                        </span>
                        <span
                          className={
                            isSelected
                              ? 'inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold text-emerald-300 tabular-eta'
                              : 'inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 tabular-eta'
                          }
                        >
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {route.startTime}
                        </span>
                      </div>
                      <p className="mt-2 truncate text-base font-extrabold tracking-[-0.02em]">
                        {route.name}
                      </p>
                      <p
                        className={
                          isSelected
                            ? 'mt-1 text-xs font-medium text-slate-400'
                            : 'mt-1 text-xs font-medium text-slate-500'
                        }
                      >
                        {route.stops.length} stops · {route.totalDistanceKm.toFixed(1)} km
                      </p>
                    </button>

                    <button
                      type="button"
                      aria-label={`Delete route ${route.name}`}
                      onClick={() => onDeleteRoute(route.id, route.name)}
                      className={
                        isSelected
                          ? 'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10 text-rose-300 hover:bg-rose-500/20'
                          : 'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-rose-600 hover:bg-rose-50'
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {selectedRoute ? (
        <div className="space-y-6">
          <RouteAgentPanel
            selectedRoute={selectedRoute}
            samples={samples}
            proposals={proposals}
            users={users}
            onProposalSaved={(proposal) => onProposalSaved?.(proposal)}
            onApplyProposal={(proposalId) => onApplyProposal?.(proposalId)}
          />

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Interactive MapLibre Stop Editor + Add Stop Form */}
          <section aria-label="Interactive stop placement map" className="space-y-4 lg:col-span-7">
            <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4">
                <h3 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                  Interactive Map Pin Picker — {selectedRoute.code} {selectedRoute.name}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Search any landmark or click directly on the map to drop a stop pin — no latitude or longitude typing needed
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={placeSearchQuery}
                      onChange={(e) => setPlaceSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handlePlaceSearch();
                        }
                      }}
                      placeholder="Search landmark, street, or junction (e.g. Gandhipuram, Peelamedu)..."
                      aria-label="Search place to pin on map"
                      className="h-11 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] pl-10 pr-3.5 text-sm font-medium text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handlePlaceSearch()}
                    disabled={searchingPlace}
                    className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-2xl bg-slate-950 px-4 text-xs font-bold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
                  >
                    <MapPin className="h-3.5 w-3.5 text-[#f2c966]" aria-hidden="true" />
                    {searchingPlace ? 'Finding...' : 'Pin Place'}
                  </button>
                </div>

                {searchResults.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {searchResults.map((item, idx) => (
                      <button
                        key={`${item.lat}-${item.lng}-${idx}`}
                        type="button"
                        onClick={() => {
                          setDraftPin({ lat: item.lat, lng: item.lng });
                          setPinnedPlaceLabel(item.label);
                          setStopName(item.label);
                        }}
                        className={`rounded-xl border px-3 py-1.5 text-left text-xs font-semibold transition-colors ${
                          draftPin &&
                          Math.abs(draftPin.lat - item.lat) < 0.0001 &&
                          Math.abs(draftPin.lng - item.lng) < 0.0001
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-[#f5f8f7] text-slate-700 hover:bg-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}

                <BusLiveMap
                  key={`editor-${selectedRoute.id}`}
                  defaultViewMode="street"
                  stops={mapStops}
                  routePath={selectedRoute.polyline}
                  bus={busMarker}
                  userLocation={userLocation}
                  center={draftPin ?? userLocation ?? PSGITECH_CAMPUS}
                  routeColor={selectedRouteColor}
                  editable={true}
                  onMapClick={handleMapClick}
                  draftPin={draftPin}
                  heightClassName="h-[420px]"
                  ariaLabel={`Editable stop map for ${selectedRoute.name}`}
                />

                <form
                  onSubmit={handleAddStop}
                  className="space-y-3.5 rounded-[24px] border border-slate-200/80 bg-[#f5f8f7] p-5"
                  noValidate
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-extrabold text-slate-950">
                      Add Stop to {selectedRoute.code}
                    </h4>
                    {draftPin && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#6c1d45] px-2.5 py-1 text-[11px] font-bold text-[#f2c966] tabular-eta">
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                        Pin selected
                      </span>
                    )}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="admin-stop-name"
                        className="block text-xs font-bold text-slate-700"
                      >
                        Stop name
                      </label>
                      <input
                        id="admin-stop-name"
                        type="text"
                        value={stopName}
                        onChange={(e) => setStopName(e.target.value)}
                        placeholder="Gandhipuram Bus Stand"
                        className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-950 outline-none focus:border-emerald-600"
                        required
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="admin-stop-time"
                        className="block text-xs font-bold text-slate-700"
                      >
                        Scheduled time (24h)
                      </label>
                      <input
                        id="admin-stop-time"
                        type="text"
                        value={scheduledTime}
                        onChange={(e) => setScheduledTime(e.target.value)}
                        placeholder="07:40"
                        className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-950 tabular-eta outline-none focus:border-emerald-600"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="admin-stop-landmark"
                      className="block text-xs font-bold text-slate-700"
                    >
                      Landmark (optional)
                    </label>
                    <input
                      id="admin-stop-landmark"
                      type="text"
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value)}
                      placeholder="Near main entrance"
                      className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-950 outline-none focus:border-emerald-600"
                    />
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs">
                    {draftPin ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 font-bold text-emerald-700">
                          <MapPin className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                          Pinned on map: {pinnedPlaceLabel || 'Selected stop location'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setDraftPin(null);
                            setPinnedPlaceLabel('');
                          }}
                          className="font-bold text-slate-500 hover:text-rose-600"
                        >
                          Clear pin
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="flex items-center gap-2 font-semibold text-slate-500">
                          <MapPin className="h-4 w-4 text-[#6c1d45]" aria-hidden="true" />
                          Tap anywhere on the map above or use &ldquo;Pin Place&rdquo; to set the stop location.
                        </p>
                        <button
                          type="button"
                          data-testid="drop-center-pin-btn"
                          onClick={() => {
                            const offset = selectedRoute.stops.length * 0.012;
                            setDraftPin({
                              lat: Number((11.0168 + offset).toFixed(6)),
                              lng: Number((76.9558 + offset).toFixed(6)),
                            });
                            setPinnedPlaceLabel('Coimbatore Stop Pin');
                            setStopError(null);
                          }}
                          className="rounded-xl bg-slate-100 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-200"
                        >
                          Drop Pin on Map
                        </button>
                      </div>
                    )}
                  </div>

                  {stopError && (
                    <p
                      role="alert"
                      className="rounded-2xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200"
                    >
                      {stopError}
                    </p>
                  )}

                  <button
                    type="submit"
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 text-sm font-bold text-white shadow-lg shadow-emerald-700/20 transition-colors hover:bg-emerald-700"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add Stop
                  </button>
                </form>
              </div>
            </div>
          </section>

          {/* Ordered Stops List */}
          <section aria-label="Ordered route stops" className="lg:col-span-5">
            <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                      Ordered Stops ({selectedRoute.stops.length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      {snappingRoads
                        ? 'Calculating road route along streets...'
                        : selectedRoute.direction === 'from_college'
                          ? `Evening · Starts at PSG iTech (${selectedRoute.totalDistanceKm.toFixed(1)} km)`
                          : `Morning · Ends at PSG iTech (${selectedRoute.totalDistanceKm.toFixed(1)} km)`}
                    </p>
                  </div>

                  {selectedRoute.stops.length >= 1 && (
                    <button
                      type="button"
                      disabled={snappingRoads}
                      onClick={handleManualRoadSnap}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                      {snappingRoads ? 'Snapping...' : 'Snap to Roads'}
                    </button>
                  )}
                </div>

                {/* Morning (Ends at PSG iTech) <-> Evening (Starts at PSG iTech) Switcher */}
                <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => handleToggleRouteDirection('to_college')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                      selectedRoute.direction === 'to_college'
                        ? 'bg-slate-950 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    <Sun
                      className={`h-3.5 w-3.5 ${selectedRoute.direction === 'to_college' ? 'text-[#f2c966]' : ''}`}
                      aria-hidden="true"
                    />
                    Morning (End: PSG iTech)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleRouteDirection('from_college')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                      selectedRoute.direction === 'from_college'
                        ? 'bg-[#6c1d45] text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    <Moon
                      className={`h-3.5 w-3.5 ${selectedRoute.direction === 'from_college' ? 'text-[#f2c966]' : ''}`}
                      aria-hidden="true"
                    />
                    Evening (First: PSG iTech)
                  </button>
                </div>
              </div>

              {selectedRoute.stops.length === 0 ? (
                <EmptyGateState
                  title="No stops yet"
                  description="Click anywhere on the map to add the first boarding stop."
                />
              ) : (
                <ol className="space-y-2.5">
                  {selectedRoute.stops.map((stop, index) => (
                    <li
                      key={stop.stopId}
                      className="rounded-2xl border border-slate-200/80 bg-[#f5f8f7] p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-3">
                          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-950 text-xs font-extrabold text-[#f2c966] tabular-eta">
                            {index + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-sm font-extrabold text-slate-950">
                                {stop.name}
                              </p>
                              {stop.isCampus && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#6c1d45] px-2 py-0.5 text-[10px] font-bold uppercase text-[#f2c966]">
                                  <ArrowRightLeft className="h-2.5 w-2.5" aria-hidden="true" />
                                  {selectedRoute.direction === 'from_college'
                                    ? 'First Stop · Campus'
                                    : 'End Stop · Campus'}
                                </span>
                              )}
                            </div>
                            {stop.landmark && (
                              <p className="text-xs text-slate-500">{stop.landmark}</p>
                            )}
                            <p className="mt-1 text-[11px] font-semibold text-slate-500 tabular-eta">
                              {stop.scheduledTime} · {stop.location.lat.toFixed(4)},{' '}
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
                            className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={index === selectedRoute.stops.length - 1}
                            aria-label={`Move ${stop.name} down`}
                            title="Move Down"
                            onClick={() => handleMoveStop(index, 1)}
                            className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35"
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${stop.name}`}
                            title="Delete stop"
                            onClick={() => handleDeleteStop(stop.stopId, stop.name)}
                            className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-rose-600 transition-colors hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>
          </div>
        </div>
      ) : (
        <div className="rounded-[28px] border border-slate-200 bg-white p-2 shadow-sm">
          <EmptyGateState
            title="No routes created yet"
            description="Create a route above to start placing stops on the map."
          />
        </div>
      )}
    </div>
  );
}
