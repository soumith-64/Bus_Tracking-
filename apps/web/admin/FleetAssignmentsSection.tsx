'use client';

import React, { useEffect, useState } from 'react';
import { Bus as BusIcon, Clock, Save, UserCheck } from 'lucide-react';
import {
  TIME_24H_REGEX,
  type Bus,
  type BusRoute,
  type DriverProfile,
} from '@bus-track/shared';
import { StatusBadge } from '@bus-track/ui';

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
        <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">
              Dispatch Roster
            </p>
            <h2 className="mt-1 text-xl font-extrabold tracking-[-0.03em] text-slate-950">
              Route Assignments &amp; Departure Timetables
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Reassign vehicles or drivers per route and adjust scheduled morning departure times
            </p>
          </div>

          <div className="space-y-4">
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
                  className="rounded-[22px] border border-slate-200/80 bg-[#f5f8f7] p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-base font-extrabold text-slate-950">
                        {route.code} · {route.name}
                      </p>
                      <p className="text-xs font-medium text-slate-500">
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
                        className="block text-xs font-bold text-slate-700"
                      >
                        Assigned bus
                      </label>
                      <select
                        id={`assign-bus-${route.id}`}
                        value={draft.busId}
                        onChange={(e) =>
                          updateDraft(route.id, { busId: e.target.value })
                        }
                        className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600"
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
                        className="block text-xs font-bold text-slate-700"
                      >
                        Assigned driver
                      </label>
                      <select
                        id={`assign-driver-${route.id}`}
                        value={draft.driverId}
                        onChange={(e) =>
                          updateDraft(route.id, { driverId: e.target.value })
                        }
                        className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600"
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
                        className="block text-xs font-bold text-slate-700"
                      >
                        Departure time (24h)
                      </label>
                      <div className="relative mt-1.5">
                        <Clock
                          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6c1d45]"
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
                          className="h-11 w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-3.5 text-sm font-semibold text-slate-950 tabular-eta outline-none focus:border-emerald-600"
                        />
                      </div>
                    </div>

                    <div>
                      <button
                        type="button"
                        onClick={() => handleSaveRoute(route)}
                        className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-4 text-sm font-bold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637]"
                      >
                        <Save className="h-4 w-4 text-[#f2c966]" aria-hidden="true" />
                        Save Assignment
                      </button>
                    </div>
                  </div>

                  {draft.error && (
                    <p
                      role="alert"
                      className="mt-2.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 ring-1 ring-rose-200"
                    >
                      {draft.error}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Buses & Drivers Directory */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-label="Registered campus buses">
          <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#6c1d45]/10 text-[#6c1d45]">
                <BusIcon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                Campus Buses ({buses.length})
              </h2>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-[0.12em] text-slate-400">
                    <th scope="col" className="pb-3 pr-3 font-bold">
                      Bus
                    </th>
                    <th scope="col" className="pb-3 pr-3 font-bold">
                      Registration
                    </th>
                    <th scope="col" className="pb-3 pr-3 font-bold">
                      Model
                    </th>
                    <th scope="col" className="pb-3 text-right font-bold">
                      Seats
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {buses.map((bus) => (
                    <tr key={bus.id}>
                      <td className="py-3.5 pr-3 font-extrabold text-slate-950">
                        {bus.code}
                      </td>
                      <td className="py-3.5 pr-3 text-xs font-semibold text-slate-500 tabular-eta">
                        {bus.registrationNumber}
                      </td>
                      <td className="py-3.5 pr-3 text-xs font-medium text-slate-700">
                        {bus.model}
                      </td>
                      <td className="py-3.5 text-right font-bold text-slate-950 tabular-eta">
                        {bus.capacity}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section aria-label="Assigned campus drivers">
          <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
                <UserCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                Drivers Directory ({drivers.length})
              </h2>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-[0.12em] text-slate-400">
                    <th scope="col" className="pb-3 pr-3 font-bold">
                      Driver
                    </th>
                    <th scope="col" className="pb-3 pr-3 font-bold">
                      Phone
                    </th>
                    <th scope="col" className="pb-3 font-bold">
                      License
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {drivers.map((driver) => (
                    <tr key={driver.id}>
                      <td className="py-3.5 pr-3">
                        <p className="font-extrabold text-slate-950">
                          {driver.name}
                        </p>
                        <p className="text-xs text-slate-500">{driver.email}</p>
                      </td>
                      <td className="py-3.5 pr-3 text-xs font-semibold text-slate-800 tabular-eta">
                        {driver.phone}
                      </td>
                      <td className="py-3.5 text-xs font-semibold text-slate-500 tabular-eta">
                        {driver.licenseNumber}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
