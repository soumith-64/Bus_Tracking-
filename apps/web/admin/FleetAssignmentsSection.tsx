'use client';

import React, { useEffect, useState } from 'react';
import { Bus as BusIcon, Clock, Save, UserCheck } from 'lucide-react';
import {
  TIME_24H_REGEX,
  type Bus,
  type BusRoute,
  type DriverProfile,
} from '@bus-track/shared';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  StatusBadge,
} from '@bus-track/ui';

export interface FleetAssignmentsSectionProps {
  routes: BusRoute[];
  buses: Bus[];
  drivers: DriverProfile[];
  onAssignBusAndDriver: (
    routeId: string,
    busId: string | null,
    driverId: string | null
  ) => void;
  onUpdateRouteDeparture: (route: BusRoute, newStartTime: string) => void;
}

interface RouteDraft {
  busId: string;
  driverId: string;
  startTime: string;
  error: string | null;
}

export function FleetAssignmentsSection({
  routes,
  buses,
  drivers,
  onAssignBusAndDriver,
  onUpdateRouteDeparture,
}: FleetAssignmentsSectionProps) {
  const [drafts, setDrafts] = useState<Record<string, RouteDraft>>({});

  useEffect(() => {
    const next: Record<string, RouteDraft> = {};
    for (const route of routes) {
      next[route.id] = {
        busId: route.assignedBusId ?? '',
        driverId: route.assignedDriverId ?? '',
        startTime: route.startTime,
        error: null,
      };
    }
    setDrafts(next);
  }, [routes]);

  const updateDraft = (routeId: string, patch: Partial<RouteDraft>) => {
    setDrafts((prev) => {
      const current = prev[routeId] ?? {
        busId: '',
        driverId: '',
        startTime: '07:00',
        error: null,
      };
      return {
        ...prev,
        [routeId]: { ...current, ...patch },
      };
    });
  };

  const handleSaveRoute = (route: BusRoute) => {
    const draft = drafts[route.id];
    if (!draft) return;

    const trimmedTime = draft.startTime.trim();
    if (!TIME_24H_REGEX.test(trimmedTime)) {
      updateDraft(route.id, {
        error: 'Departure time must use 24-hour HH:mm format (e.g., 07:10).',
      });
      return;
    }

    updateDraft(route.id, { error: null });

    const nextBusId = draft.busId === '' ? null : draft.busId;
    const nextDriverId = draft.driverId === '' ? null : draft.driverId;

    onAssignBusAndDriver(route.id, nextBusId, nextDriverId);

    if (trimmedTime !== route.startTime) {
      onUpdateRouteDeparture(
        {
          ...route,
          assignedBusId: nextBusId,
          assignedDriverId: nextDriverId,
          startTime: trimmedTime,
        },
        trimmedTime
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Route Assignments & Departure Timetables */}
      <section aria-label="Route bus, driver, and timetable assignments">
        <Card padding="md">
          <CardHeader>
            <div>
              <CardTitle>Route Assignments &amp; Departure Timetables</CardTitle>
              <p className="mt-1 text-xs text-ink-muted dark:text-[#A6ADB6]">
                Reassign vehicles or drivers per route and adjust scheduled morning departure times
              </p>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {routes.map((route) => {
              const draft = drafts[route.id] ?? {
                busId: route.assignedBusId ?? '',
                driverId: route.assignedDriverId ?? '',
                startTime: route.startTime,
                error: null,
              };

              return (
                <div
                  key={route.id}
                  className="rounded-control border border-border-warm bg-warm-grey p-4 dark:border-[#3A3F47] dark:bg-asphalt-deep"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-display text-base font-bold text-charcoal dark:text-road-white">
                        {route.code} · {route.name}
                      </p>
                      <p className="text-xs text-ink-muted dark:text-[#A6ADB6]">
                        {route.stops.length} stops · {route.totalDistanceKm.toFixed(1)} km
                      </p>
                    </div>
                    <StatusBadge
                      status={route.active ? 'on_time' : 'idle'}
                      label={route.active ? 'Active route' : 'Inactive'}
                      size="sm"
                    />
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
                    <div>
                      <label
                        htmlFor={`assign-bus-${route.id}`}
                        className="block text-xs font-semibold text-charcoal dark:text-road-white"
                      >
                        Assigned bus
                      </label>
                      <select
                        id={`assign-bus-${route.id}`}
                        value={draft.busId}
                        onChange={(e) =>
                          updateDraft(route.id, { busId: e.target.value })
                        }
                        className="mt-1 h-10 w-full rounded-control border border-border-warm bg-surface px-3 text-sm text-charcoal focus:border-charcoal focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white dark:focus:border-amber-bus"
                      >
                        <option value="">Unassigned</option>
                        {buses.map((bus) => (
                          <option key={bus.id} value={bus.id}>
                            {bus.code} · {bus.registrationNumber}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor={`assign-driver-${route.id}`}
                        className="block text-xs font-semibold text-charcoal dark:text-road-white"
                      >
                        Assigned driver
                      </label>
                      <select
                        id={`assign-driver-${route.id}`}
                        value={draft.driverId}
                        onChange={(e) =>
                          updateDraft(route.id, { driverId: e.target.value })
                        }
                        className="mt-1 h-10 w-full rounded-control border border-border-warm bg-surface px-3 text-sm text-charcoal focus:border-charcoal focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white dark:focus:border-amber-bus"
                      >
                        <option value="">Unassigned</option>
                        {drivers.map((driver) => (
                          <option key={driver.id} value={driver.id}>
                            {driver.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor={`departure-time-${route.id}`}
                        className="block text-xs font-semibold text-charcoal dark:text-road-white"
                      >
                        Departure time (24h)
                      </label>
                      <div className="relative mt-1">
                        <Clock
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-bus"
                          aria-hidden="true"
                        />
                        <input
                          id={`departure-time-${route.id}`}
                          type="text"
                          value={draft.startTime}
                          onChange={(e) =>
                            updateDraft(route.id, {
                              startTime: e.target.value,
                              error: null,
                            })
                          }
                          placeholder="07:10"
                          className="h-10 w-full rounded-control border border-border-warm bg-surface pl-9 pr-3 text-sm text-charcoal tabular-eta focus:border-charcoal focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white dark:focus:border-amber-bus"
                        />
                      </div>
                    </div>

                    <div>
                      <Button
                        variant="charcoal"
                        size="md"
                        fullWidth
                        leftIcon={<Save className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => handleSaveRoute(route)}
                      >
                        Save Assignment
                      </Button>
                    </div>
                  </div>

                  {draft.error && (
                    <p
                      role="alert"
                      className="mt-2 text-xs font-medium text-status-alert"
                    >
                      {draft.error}
                    </p>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      </section>

      {/* Buses & Drivers Directory */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-label="Registered campus buses">
          <Card padding="md">
            <CardHeader>
              <div className="flex items-center gap-2">
                <BusIcon className="h-5 w-5 text-amber-bus" aria-hidden="true" />
                <CardTitle>Campus Buses ({buses.length})</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border-warm text-xs uppercase tracking-wide text-ink-muted dark:border-[#3A3F47] dark:text-[#A6ADB6]">
                      <th scope="col" className="pb-2.5 pr-3 font-semibold">
                        Bus
                      </th>
                      <th scope="col" className="pb-2.5 pr-3 font-semibold">
                        Registration
                      </th>
                      <th scope="col" className="pb-2.5 pr-3 font-semibold">
                        Model
                      </th>
                      <th scope="col" className="pb-2.5 text-right font-semibold">
                        Seats
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-warm dark:divide-[#3A3F47]">
                    {buses.map((bus) => (
                      <tr key={bus.id}>
                        <td className="py-3 pr-3 font-display font-bold text-charcoal dark:text-road-white">
                          {bus.code}
                        </td>
                        <td className="py-3 pr-3 text-xs text-ink-muted tabular-eta dark:text-[#C9C5BC]">
                          {bus.registrationNumber}
                        </td>
                        <td className="py-3 pr-3 text-xs text-charcoal dark:text-road-white">
                          {bus.model}
                        </td>
                        <td className="py-3 text-right font-semibold text-charcoal tabular-eta dark:text-road-white">
                          {bus.capacity}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </section>

        <section aria-label="Assigned campus drivers">
          <Card padding="md">
            <CardHeader>
              <div className="flex items-center gap-2">
                <UserCheck className="h-5 w-5 text-amber-bus" aria-hidden="true" />
                <CardTitle>Drivers Directory ({drivers.length})</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border-warm text-xs uppercase tracking-wide text-ink-muted dark:border-[#3A3F47] dark:text-[#A6ADB6]">
                      <th scope="col" className="pb-2.5 pr-3 font-semibold">
                        Driver
                      </th>
                      <th scope="col" className="pb-2.5 pr-3 font-semibold">
                        Phone
                      </th>
                      <th scope="col" className="pb-2.5 font-semibold">
                        License
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-warm dark:divide-[#3A3F47]">
                    {drivers.map((driver) => (
                      <tr key={driver.id}>
                        <td className="py-3 pr-3">
                          <p className="font-display font-bold text-charcoal dark:text-road-white">
                            {driver.name}
                          </p>
                          <p className="text-xs text-ink-muted dark:text-[#A6ADB6]">
                            {driver.email}
                          </p>
                        </td>
                        <td className="py-3 pr-3 text-xs text-charcoal tabular-eta dark:text-road-white">
                          {driver.phone}
                        </td>
                        <td className="py-3 text-xs text-ink-muted tabular-eta dark:text-[#C9C5BC]">
                          {driver.licenseNumber}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  );
}
