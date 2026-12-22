'use client';

import React, { useEffect, useState } from 'react';
import {
  Bus as BusIcon,
  Check,
  Clock,
  Plus,
  QrCode,
  Save,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  isPsgCollegeEmail,
  TIME_24H_REGEX,
  type Bus,
  type BusRoute,
  type DriverProfile,
} from '@bus-track/shared';
import { EmptyGateState, StatusBadge } from '@bus-track/ui';
import { BusQrModal } from '@/components/BusQrModal';

export interface FleetAssignmentsSectionProps {
  routes: BusRoute[];
  buses: Bus[];
  drivers: DriverProfile[];
  onUpsertBus: (bus: Bus) => void;
  onDeleteBus: (busId: string, busCode: string) => void;
  onUpsertDriver: (driver: DriverProfile) => void;
  onDeleteDriver: (driverId: string, driverName: string) => void;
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
  onUpsertBus,
  onDeleteBus,
  onUpsertDriver,
  onDeleteDriver,
  onAssignBusAndDriver,
  onUpdateRouteDeparture,
}: FleetAssignmentsSectionProps) {
  // Add Bus form state
  const [busCode, setBusCode] = useState('');
  const [busReg, setBusReg] = useState('');
  const [busCapacity, setBusCapacity] = useState('52');
  const [busError, setBusError] = useState<string | null>(null);

  // Add Driver / Conductor form state
  const [driverName, setDriverName] = useState('');
  const [driverEmail, setDriverEmail] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [staffRole, setStaffRole] = useState<'driver' | 'conductor'>('driver');
  const [driverError, setDriverError] = useState<string | null>(null);
  const [justSavedRouteId, setJustSavedRouteId] = useState<string | null>(null);
  const [qrBusTarget, setQrBusTarget] = useState<{
    code: string;
    registrationNumber: string;
    routeLabel?: string;
  } | null>(null);

  // Route assignments draft state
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

  const handleAddBus = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = busCode.trim().toUpperCase();
    const reg = busReg.trim().toUpperCase();
    const capacity = Number(busCapacity);

    if (code.length < 2) {
      setBusError('Enter a bus code (e.g., BUS-01).');
      return;
    }
    if (reg.length < 4) {
      setBusError('Enter a registration number (e.g., TN 38 AB 1234).');
      return;
    }
    if (!Number.isFinite(capacity) || capacity < 10 || capacity > 100) {
      setBusError('Capacity must be between 10 and 100.');
      return;
    }

    setBusError(null);
    onUpsertBus({
      id: `bus-${Date.now().toString(36)}`,
      code,
      registrationNumber: reg,
      capacity: Math.round(capacity),
      model: 'PSG iTech College Bus',
      assignedRouteId: null,
      assignedDriverId: null,
      active: true,
    });

    setBusCode('');
    setBusReg('');
    setBusCapacity('52');
  };

  const handleAddDriver = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = driverName.trim();
    const email = driverEmail.trim().toLowerCase();
    const phone = driverPhone.trim();

    if (name.length < 2) {
      setDriverError('Enter driver name.');
      return;
    }
    if (!isPsgCollegeEmail(email)) {
      setDriverError('Driver email must be a valid @psgitech.ac.in address.');
      return;
    }
    if (phone.length < 8) {
      setDriverError('Enter a valid phone number.');
      return;
    }

    setDriverError(null);
    const id = `driver-${Date.now().toString(36)}`;
    onUpsertDriver({
      id,
      uid: `uid-${id}`,
      name,
      email,
      phone,
      staffRole,
      licenseNumber: staffRole === 'conductor' ? 'COND' : 'TN38',
      assignedBusId: null,
      assignedRouteId: null,
      active: true,
    });

    setDriverName('');
    setDriverEmail('');
    setDriverPhone('');
    setStaffRole('driver');
  };

  const handleInstantRouteAssign = (
    route: BusRoute,
    nextBusIdRaw: string,
    nextDriverIdRaw: string
  ) => {
    updateDraft(route.id, {
      busId: nextBusIdRaw,
      driverId: nextDriverIdRaw,
      error: null,
    });
    const nextBusId = nextBusIdRaw === '' ? null : nextBusIdRaw;
    const nextDriverId = nextDriverIdRaw === '' ? null : nextDriverIdRaw;
    onAssignBusAndDriver(route.id, nextBusId, nextDriverId);
    setJustSavedRouteId(route.id);
    setTimeout(() => {
      setJustSavedRouteId((prev) => (prev === route.id ? null : prev));
    }, 2000);
  };

  const updateDraft = (routeId: string, patch: Partial<RouteDraft>) => {
    setDrafts((prev) => {
      const current = prev[routeId] ?? {
        busId: '',
        driverId: '',
        startTime: '07:30',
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
        error: 'Departure time must use 24-hour HH:mm format (e.g., 07:30).',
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
      {/* Add Bus & Add Driver Forms + Lists */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Buses Card */}
        <section aria-label="Manage campus buses">
          <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#6c1d45]/10 text-[#6c1d45]">
                <BusIcon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                Buses ({buses.length})
              </h2>
            </div>

            <form
              onSubmit={handleAddBus}
              className="mb-5 space-y-3 rounded-[22px] border border-slate-200/80 bg-[#f5f8f7] p-4"
              noValidate
            >
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="add-bus-code"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Bus code
                  </label>
                  <input
                    id="add-bus-code"
                    data-testid="add-bus-code"
                    type="text"
                    value={busCode}
                    onChange={(e) => setBusCode(e.target.value)}
                    placeholder="BUS-01"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="add-bus-reg"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Registration
                  </label>
                  <input
                    id="add-bus-reg"
                    data-testid="add-bus-reg"
                    type="text"
                    value={busReg}
                    onChange={(e) => setBusReg(e.target.value)}
                    placeholder="TN 38 AB 1234"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-950 outline-none focus:border-emerald-600"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="add-bus-capacity"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Capacity
                  </label>
                  <input
                    id="add-bus-capacity"
                    data-testid="add-bus-capacity"
                    type="number"
                    min={10}
                    max={100}
                    value={busCapacity}
                    onChange={(e) => setBusCapacity(e.target.value)}
                    placeholder="52"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-950 tabular-eta outline-none focus:border-emerald-600"
                    required
                  />
                </div>
              </div>

              {busError && (
                <p
                  role="alert"
                  className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 ring-1 ring-rose-200"
                >
                  {busError}
                </p>
              )}

              <button
                type="submit"
                data-testid="add-bus-submit"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#6c1d45] px-4 text-xs font-bold text-white transition-colors hover:bg-[#581637]"
              >
                <Plus className="h-3.5 w-3.5 text-[#f2c966]" aria-hidden="true" />
                Add Bus
              </button>
            </form>

            {buses.length === 0 ? (
              <EmptyGateState
                title="No buses added"
                description="Use the form above to add a college bus."
              />
            ) : (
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
                      <th scope="col" className="pb-3 pr-3 text-right font-bold">
                        Seats
                      </th>
                      <th scope="col" className="pb-3 text-right font-bold">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {buses.map((bus) => {
                      const assignedRoute = routes.find((r) => r.assignedBusId === bus.id);
                      return (
                      <tr key={bus.id}>
                        <td className="py-3 pr-3">
                          <p className="font-extrabold text-slate-950">{bus.code}</p>
                          <span
                            className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              assignedRoute
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {assignedRoute ? `On ${assignedRoute.code}` : 'Available'}
                          </span>
                        </td>
                        <td className="py-3 pr-3 text-xs font-semibold text-slate-500 tabular-eta">
                          {bus.registrationNumber}
                        </td>
                        <td className="py-3 pr-3 text-right font-bold text-slate-950 tabular-eta">
                          {bus.capacity}
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              aria-label={`View static QR for bus ${bus.code}`}
                              onClick={() =>
                                setQrBusTarget({
                                  code: bus.code,
                                  registrationNumber: bus.registrationNumber,
                                  routeLabel: assignedRoute?.name,
                                })
                              }
                              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#6c1d45]/25 bg-[#6c1d45]/5 px-2.5 text-xs font-bold text-[#6c1d45] transition-colors hover:bg-[#6c1d45] hover:text-white"
                            >
                              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>QR</span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete bus ${bus.code}`}
                              onClick={() => onDeleteBus(bus.id, bus.code)}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-rose-600 transition-colors hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* Drivers Card */}
        <section aria-label="Manage campus drivers">
          <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
                <UserCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                Drivers &amp; Conductors ({drivers.length})
              </h2>
            </div>

            <form
              onSubmit={handleAddDriver}
              className="mb-5 space-y-3 rounded-[22px] border border-slate-200/80 bg-[#f5f8f7] p-4"
              noValidate
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="add-driver-name"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Name
                  </label>
                  <input
                    id="add-driver-name"
                    data-testid="add-driver-name"
                    type="text"
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    placeholder="Crew full name"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-950 outline-none focus:border-emerald-600"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="add-driver-role"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Role
                  </label>
                  <select
                    id="add-driver-role"
                    value={staffRole}
                    onChange={(e) =>
                      setStaffRole(e.target.value as 'driver' | 'conductor')
                    }
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600"
                  >
                    <option value="driver">Driver</option>
                    <option value="conductor">Conductor</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="add-driver-email"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Email
                  </label>
                  <input
                    id="add-driver-email"
                    data-testid="add-driver-email"
                    type="email"
                    value={driverEmail}
                    onChange={(e) => setDriverEmail(e.target.value)}
                    placeholder="driver1@psgitech.ac.in"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-950 outline-none focus:border-emerald-600"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="add-driver-phone"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Phone
                  </label>
                  <input
                    id="add-driver-phone"
                    data-testid="add-driver-phone"
                    type="tel"
                    value={driverPhone}
                    onChange={(e) => setDriverPhone(e.target.value)}
                    placeholder="+91 98422 00000"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-950 tabular-eta outline-none focus:border-emerald-600"
                    required
                  />
                </div>
              </div>

              {driverError && (
                <p
                  role="alert"
                  className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 ring-1 ring-rose-200"
                >
                  {driverError}
                </p>
              )}

              <button
                type="submit"
                data-testid="add-driver-submit"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white transition-colors hover:bg-emerald-700"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add {staffRole === 'conductor' ? 'Conductor' : 'Driver'}
              </button>
            </form>

            {drivers.length === 0 ? (
              <EmptyGateState
                title="No drivers added"
                description="Add a driver or conductor using the form above."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase tracking-[0.12em] text-slate-400">
                      <th scope="col" className="pb-3 pr-3 font-bold">
                        Name
                      </th>
                      <th scope="col" className="pb-3 pr-3 font-bold">
                        Role &amp; Route
                      </th>
                      <th scope="col" className="pb-3 text-right font-bold">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {drivers.map((driver) => {
                      const assignedRoute = routes.find((r) => r.assignedDriverId === driver.id);
                      return (
                      <tr key={driver.id}>
                        <td className="py-3 pr-3">
                          <p className="font-extrabold text-slate-950">
                            {driver.name}
                          </p>
                        </td>
                        <td className="py-3 pr-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-slate-700">
                              {driver.staffRole === 'conductor' ? 'Conductor' : 'Driver'}
                            </span>
                            {assignedRoute ? (
                              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                                {assignedRoute.code}
                              </span>
                            ) : (
                              <span className="text-xs font-medium text-slate-400">
                                Unassigned
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            aria-label={`Delete driver ${driver.name}`}
                            onClick={() => onDeleteDriver(driver.id, driver.name)}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-rose-600 transition-colors hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Route Assignments & Departure Timetables */}
      <section aria-label="Route bus, driver, and timetable assignments">
        <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                Quick Route Assignment (Auto-Saves Instantly)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Pick a bus or driver/conductor on any route and it saves to Firebase immediately
              </p>
            </div>
          </div>

          {routes.length === 0 ? (
            <EmptyGateState
              title="No routes to assign"
              description="Create a route in Routes & Stops to assign a bus and driver."
            />
          ) : (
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
                      <div className="flex items-center gap-2">
                        {justSavedRouteId === route.id && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                            <Check className="h-3 w-3" aria-hidden="true" />
                            Saved
                          </span>
                        )}
                        <StatusBadge
                          status={route.active ? 'on_time' : 'idle'}
                          label={route.active ? 'Active' : 'Inactive'}
                          size="sm"
                        />
                      </div>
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
                            handleInstantRouteAssign(route, e.target.value, draft.driverId)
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
                          Assigned driver / conductor
                        </label>
                        <select
                          id={`assign-driver-${route.id}`}
                          value={draft.driverId}
                          onChange={(e) =>
                            handleInstantRouteAssign(route, draft.busId, e.target.value)
                          }
                          className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600"
                        >
                          <option value="">Unassigned</option>
                          {drivers.map((driver) => (
                            <option key={driver.id} value={driver.id}>
                              {driver.name} ({driver.staffRole === 'conductor' ? 'Conductor' : 'Driver'})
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
                            placeholder="07:30"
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
          )}
        </div>
      </section>
      <BusQrModal
        open={Boolean(qrBusTarget)}
        busCode={qrBusTarget?.code ?? ''}
        registrationNumber={qrBusTarget?.registrationNumber}
        routeLabel={qrBusTarget?.routeLabel}
        onClose={() => setQrBusTarget(null)}
      />
    </div>
  );
}
