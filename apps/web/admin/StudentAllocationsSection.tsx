'use client';

import React, { useMemo, useState } from 'react';
import {
  Bus as BusIcon,
  Check,
  GraduationCap,
  Inbox,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  isPsgCollegeEmail,
  type Bus,
  type BusAttendanceRecord,
  type BusChangeRequest,
  type BusRoute,
  type StudentBusAllocation,
  type UserProfile,
} from '@bus-track/shared';
import { EmptyGateState, StatusBadge } from '@bus-track/ui';
import { formatRelativeTime } from './types';

export interface StudentAllocationsSectionProps {
  routes: BusRoute[];
  buses: Bus[];
  allocations: StudentBusAllocation[];
  busChangeRequests: BusChangeRequest[];
  registeredUsers?: UserProfile[];
  attendance?: BusAttendanceRecord[];
  adminIdentity: string;
  onAllocateStudent: (input: Omit<StudentBusAllocation, 'allocatedAt'>) => void;
  onBulkAllocateStudents?: (
    entries: Array<Omit<StudentBusAllocation, 'allocatedAt'>>
  ) => void;
  onRemoveAllocation: (email: string) => void;
  onReviewRequest: (
    requestId: string,
    decision: 'approved' | 'rejected',
    adminNote?: string
  ) => void;
}

export function StudentAllocationsSection({
  routes,
  buses,
  allocations,
  busChangeRequests,
  registeredUsers = [],
  attendance = [],
  adminIdentity,
  onAllocateStudent,
  onBulkAllocateStudents,
  onRemoveAllocation,
  onReviewRequest,
}: StudentAllocationsSectionProps) {
  const [allocMode, setAllocMode] = useState<'single' | 'bulk'>('single');
  const [studentEmail, setStudentEmail] = useState('');
  const [studentName, setStudentName] = useState('');
  const [bulkEmailsText, setBulkEmailsText] = useState('');
  const [allocSearch, setAllocSearch] = useState('');
  const [selectedRouteId, setSelectedRouteId] = useState<string>(routes[0]?.id ?? '');
  const [selectedStopId, setSelectedStopId] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  const effectiveRouteId = useMemo(() => {
    if (routes.some((r) => r.id === selectedRouteId)) return selectedRouteId;
    return routes[0]?.id ?? '';
  }, [routes, selectedRouteId]);

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === effectiveRouteId) ?? null,
    [effectiveRouteId, routes]
  );

  const busById = useMemo(() => {
    const map: Record<string, Bus> = {};
    for (const bus of buses) {
      map[bus.id] = bus;
    }
    return map;
  }, [buses]);

  const routeById = useMemo(() => {
    const map: Record<string, BusRoute> = {};
    for (const route of routes) {
      map[route.id] = route;
    }
    return map;
  }, [routes]);

  const pendingRequests = useMemo(
    () => busChangeRequests.filter((req) => req.status === 'pending'),
    [busChangeRequests]
  );

  const resolvedRequests = useMemo(
    () => busChangeRequests.filter((req) => req.status !== 'pending'),
    [busChangeRequests]
  );

  const allocationCountByRoute = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const a of allocations) {
      counts[a.routeId] = (counts[a.routeId] ?? 0) + 1;
    }
    return counts;
  }, [allocations]);

  const unallocatedRegisteredStudents = useMemo(() => {
    const allocatedEmails = new Set(allocations.map((a) => a.email.toLowerCase()));
    return registeredUsers.filter(
      (u) =>
        u.role === 'student' &&
        u.email &&
        isPsgCollegeEmail(u.email) &&
        !allocatedEmails.has(u.email.toLowerCase())
    );
  }, [allocations, registeredUsers]);

  const filteredAllocations = useMemo(() => {
    const q = allocSearch.trim().toLowerCase();
    if (!q) return allocations;
    return allocations.filter(
      (a) =>
        a.studentName.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        (routeById[a.routeId]?.name.toLowerCase().includes(q) ?? false) ||
        (routeById[a.routeId]?.code.toLowerCase().includes(q) ?? false)
    );
  }, [allocSearch, allocations, routeById]);

  const handleBulkAllocateSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedRoute) {
      setFormError('Create a route first before allotting a bus.');
      return;
    }
    const rawTokens = bulkEmailsText
      .split(/[\n,;]+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    if (rawTokens.length === 0) {
      setFormError('Paste at least one @psgitech.ac.in student email.');
      return;
    }
    const invalid = rawTokens.filter((e) => !isPsgCollegeEmail(e));
    if (invalid.length > 0) {
      setFormError(`Invalid college email(s): ${invalid.slice(0, 3).join(', ')}`);
      return;
    }

    const busId = selectedRoute.assignedBusId ?? buses[0]?.id ?? '';
    const stopId =
      selectedStopId && selectedRoute.stops.some((s) => s.stopId === selectedStopId)
        ? selectedStopId
        : selectedRoute.stops[0]?.stopId ?? null;

    const entries = rawTokens.map((email) => {
      const derivedName = (email.split('@')[0] ?? 'Student')
        .split(/[._-]+/)
        .filter(Boolean)
        .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
        .join(' ');
      return {
        email,
        studentName: derivedName || 'Student',
        busId,
        routeId: selectedRoute.id,
        stopId,
        allocatedBy: adminIdentity,
      };
    });

    setFormError(null);
    if (onBulkAllocateStudents) {
      onBulkAllocateStudents(entries);
    } else {
      entries.forEach((entry) => onAllocateStudent(entry));
    }
    setBulkEmailsText('');
  };

  const handleAllocateSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedEmail = studentEmail.trim().toLowerCase();
    const trimmedName = studentName.trim();

    if (!isPsgCollegeEmail(normalizedEmail)) {
      setFormError('Enter a valid @psgitech.ac.in student email.');
      return;
    }
    if (trimmedName.length < 2) {
      setFormError('Enter the student name.');
      return;
    }
    if (!selectedRoute) {
      setFormError('Create a route first before allotting a bus.');
      return;
    }

    const busId = selectedRoute.assignedBusId ?? buses[0]?.id ?? '';
    const stopId =
      selectedStopId && selectedRoute.stops.some((s) => s.stopId === selectedStopId)
        ? selectedStopId
        : selectedRoute.stops[0]?.stopId ?? null;

    setFormError(null);
    onAllocateStudent({
      email: normalizedEmail,
      studentName: trimmedName,
      busId,
      routeId: selectedRoute.id,
      stopId,
      allocatedBy: adminIdentity,
    });

    setStudentEmail('');
    setStudentName('');
    setSelectedStopId('');
  };

  return (
    <div className="space-y-6">
      {/* Quick Visual Bus Capacity Overview (Click any route card to select for allocation) */}
      {routes.length > 0 && (
        <section aria-label="Bus capacity overview">
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {routes.map((route) => {
              const bus = route.assignedBusId ? busById[route.assignedBusId] : null;
              const capacity = bus?.capacity ?? 45;
              const count = allocationCountByRoute[route.id] ?? 0;
              const pct = Math.min(100, Math.round((count / Math.max(1, capacity)) * 100));
              const isSelected = route.id === effectiveRouteId;
              return (
                <button
                  key={route.id}
                  type="button"
                  onClick={() => {
                    setSelectedRouteId(route.id);
                    setSelectedStopId('');
                  }}
                  className={`rounded-[24px] border p-4 text-left transition-all ${
                    isSelected
                      ? 'border-slate-950 bg-slate-950 text-white shadow-lg'
                      : 'border-slate-200 bg-white text-slate-950 shadow-sm hover:border-[#6c1d45]/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-[0.12em] ${
                        isSelected ? 'text-[#f2c966]' : 'text-[#6c1d45]'
                      }`}
                    >
                      <BusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      {route.code} {bus ? `· ${bus.code}` : ''}
                    </span>
                    <span className="text-xs font-extrabold tabular-eta">
                      {count} / {capacity} seats
                    </span>
                  </div>
                  <p className="mt-1.5 truncate text-sm font-extrabold">{route.name}</p>
                  <div
                    className={`mt-3 h-2 w-full overflow-hidden rounded-full ${
                      isSelected ? 'bg-white/15' : 'bg-slate-100'
                    }`}
                  >
                    <div
                      className={`h-full rounded-full transition-all ${
                        pct >= 90
                          ? 'bg-rose-500'
                          : pct >= 70
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Bus Change Requests Queue */}
      <section aria-label="Bus change requests queue">
        <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#6c1d45]/10 text-[#6c1d45]">
                <Inbox className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                  Bus Change Requests
                </h2>
                <p className="text-xs text-slate-500">
                  {pendingRequests.length} pending · {busChangeRequests.length} total
                </p>
              </div>
            </div>
            {pendingRequests.length > 0 && (
              <span className="rounded-full bg-[#6c1d45] px-3 py-1 text-xs font-extrabold text-[#f2c966] tabular-eta">
                {pendingRequests.length} Pending
              </span>
            )}
          </div>

          {busChangeRequests.length === 0 ? (
            <EmptyGateState
              title="No bus change requests"
              description="Student route change requests will appear here for approval."
            />
          ) : (
            <div className="space-y-3">
              {pendingRequests.map((req) => {
                const fromRoute = req.fromRouteId ? routeById[req.fromRouteId] : null;
                const toRoute = routeById[req.requestedRouteId];
                const noteValue = reviewNotes[req.id] ?? '';

                return (
                  <article
                    key={req.id}
                    data-testid="bus-change-request-card"
                    className="rounded-[22px] border border-[#e7b343]/50 bg-[#FEF6E1]/50 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-extrabold text-slate-950">
                          {req.studentName}{' '}
                          <span className="font-semibold text-slate-500">
                            ({req.studentEmail})
                          </span>
                        </p>
                        <p className="mt-1 text-xs font-bold text-slate-800">
                          {fromRoute ? `${fromRoute.code} ${fromRoute.name}` : 'Unassigned'} →{' '}
                          {toRoute ? `${toRoute.code} ${toRoute.name}` : req.requestedRouteId}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-slate-700 ring-1 ring-slate-200 tabular-eta">
                          {req.travelDate}
                        </span>
                        <StatusBadge status="delayed" label="Pending" size="sm" />
                      </div>
                    </div>

                    <p className="mt-2 text-xs leading-5 text-slate-700">
                      {req.reason}
                    </p>

                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        value={noteValue}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({
                            ...prev,
                            [req.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional note"
                        aria-label={`Admin note for ${req.studentEmail}`}
                        className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-950 outline-none focus:border-emerald-600"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          data-testid={`approve-request-${req.id}`}
                          onClick={() =>
                            onReviewRequest(
                              req.id,
                              'approved',
                              noteValue.trim() || undefined
                            )
                          }
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white transition-colors hover:bg-emerald-700"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Approve
                        </button>
                        <button
                          type="button"
                          data-testid={`reject-request-${req.id}`}
                          onClick={() =>
                            onReviewRequest(
                              req.id,
                              'rejected',
                              noteValue.trim() || undefined
                            )
                          }
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white transition-colors hover:bg-rose-700"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          Reject
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}

              {resolvedRequests.map((req) => {
                const fromRoute = req.fromRouteId ? routeById[req.fromRouteId] : null;
                const toRoute = routeById[req.requestedRouteId];

                return (
                  <article
                    key={req.id}
                    className="rounded-[22px] border border-slate-200/80 bg-[#f5f8f7] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-950">
                          {req.studentName}{' '}
                          <span className="font-medium text-slate-500">
                            ({req.studentEmail})
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {fromRoute ? `${fromRoute.code}` : 'Unassigned'} →{' '}
                          {toRoute ? `${toRoute.code} ${toRoute.name}` : req.requestedRouteId} ·{' '}
                          {req.travelDate}
                        </p>
                      </div>
                      <StatusBadge
                        status={req.status === 'approved' ? 'on_time' : 'alert'}
                        label={req.status === 'approved' ? 'Approved' : 'Rejected'}
                        size="sm"
                      />
                    </div>
                    {req.adminNote && (
                      <p className="mt-1.5 text-xs text-slate-500">
                        Note: {req.adminNote}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Allot Bus to Student Form + Allocated List */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section aria-label="Allot bus to student" className="lg:col-span-5">
          <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
                  <GraduationCap className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                    Allot Bus to Student
                  </h2>
                  <p className="text-xs text-slate-500">
                    Single or bulk assign by college email
                  </p>
                </div>
              </div>
              <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setAllocMode('single');
                    setFormError(null);
                  }}
                  className={
                    allocMode === 'single'
                      ? 'rounded-lg bg-white px-2.5 py-1 text-slate-950 shadow-sm'
                      : 'px-2.5 py-1 text-slate-500'
                  }
                >
                  Single
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAllocMode('bulk');
                    setFormError(null);
                  }}
                  className={
                    allocMode === 'bulk'
                      ? 'inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-slate-950 shadow-sm'
                      : 'inline-flex items-center gap-1 px-2.5 py-1 text-slate-500'
                  }
                >
                  <Users className="h-3 w-3" aria-hidden="true" />
                  Bulk
                </button>
              </div>
            </div>

            <form
              onSubmit={
                allocMode === 'bulk' ? handleBulkAllocateSubmit : handleAllocateSubmit
              }
              className="space-y-3.5"
              noValidate
            >
              {allocMode === 'single' ? (
                <>
                  <div>
                    <label
                      htmlFor="alloc-student-email"
                      className="block text-xs font-bold text-slate-700"
                    >
                      Student email (@psgitech.ac.in)
                    </label>
                    <input
                      id="alloc-student-email"
                      data-testid="alloc-student-email"
                      type="email"
                      value={studentEmail}
                      onChange={(e) => setStudentEmail(e.target.value)}
                      placeholder="student@psgitech.ac.in"
                      className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3.5 text-sm font-medium text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
                      required
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="alloc-student-name"
                      className="block text-xs font-bold text-slate-700"
                    >
                      Student name
                    </label>
                    <input
                      id="alloc-student-name"
                      data-testid="alloc-student-name"
                      type="text"
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder="Full name"
                      className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3.5 text-sm font-medium text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
                      required
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label
                    htmlFor="alloc-bulk-emails"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Student emails (one per line or comma-separated)
                  </label>
                  <textarea
                    id="alloc-bulk-emails"
                    rows={4}
                    value={bulkEmailsText}
                    onChange={(e) => setBulkEmailsText(e.target.value)}
                    placeholder={'23cs001@psgitech.ac.in\n23cs002@psgitech.ac.in\n23ec015@psgitech.ac.in'}
                    className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] p-3 text-sm font-medium text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="alloc-route"
                  className="block text-xs font-bold text-slate-700"
                >
                  Route &amp; bus
                </label>
                <select
                  id="alloc-route"
                  data-testid="alloc-route"
                  value={effectiveRouteId}
                  onChange={(e) => {
                    setSelectedRouteId(e.target.value);
                    setSelectedStopId('');
                  }}
                  disabled={routes.length === 0}
                  className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white disabled:opacity-50"
                >
                  {routes.length === 0 ? (
                    <option value="">No routes available</option>
                  ) : (
                    routes.map((route) => {
                      const bus = route.assignedBusId ? busById[route.assignedBusId] : null;
                      return (
                        <option key={route.id} value={route.id}>
                          {route.code} · {route.name}
                          {bus ? ` (${bus.code})` : ''}
                        </option>
                      );
                    })
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="alloc-stop"
                  className="block text-xs font-bold text-slate-700"
                >
                  Boarding stop
                </label>
                <select
                  id="alloc-stop"
                  data-testid="alloc-stop"
                  value={selectedStopId}
                  onChange={(e) => setSelectedStopId(e.target.value)}
                  disabled={!selectedRoute || selectedRoute.stops.length === 0}
                  className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white disabled:opacity-50"
                >
                  {!selectedRoute || selectedRoute.stops.length === 0 ? (
                    <option value="">No stops on route</option>
                  ) : (
                    selectedRoute.stops.map((stop) => (
                      <option key={stop.stopId} value={stop.stopId}>
                        {stop.name} ({stop.scheduledTime})
                      </option>
                    ))
                  )}
                </select>
              </div>

              {formError && (
                <p
                  role="alert"
                  className="rounded-2xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200"
                >
                  {formError}
                </p>
              )}

              <button
                type="submit"
                data-testid="alloc-submit-btn"
                disabled={routes.length === 0}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-5 text-sm font-bold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637] disabled:opacity-45"
              >
                <Plus className="h-4 w-4 text-[#f2c966]" aria-hidden="true" />
                {allocMode === 'bulk' ? 'Bulk Allot Students' : 'Allot Bus'}
              </button>
            </form>

            {unallocatedRegisteredStudents.length > 0 && selectedRoute && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-emerald-700">
                  Signed-In Students Awaiting Bus ({unallocatedRegisteredStudents.length})
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  1-click assign straight to {selectedRoute.code} · {selectedRoute.name}
                </p>
                <div className="mt-2.5 space-y-2">
                  {unallocatedRegisteredStudents.slice(0, 8).map((stu) => (
                    <div
                      key={stu.uid}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-[#f5f8f7] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-extrabold text-slate-950">
                          {stu.name}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {stu.email}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onAllocateStudent({
                            email: stu.email!.toLowerCase(),
                            studentName: stu.name,
                            busId: selectedRoute.assignedBusId ?? buses[0]?.id ?? '',
                            routeId: selectedRoute.id,
                            stopId:
                              selectedStopId &&
                              selectedRoute.stops.some((s) => s.stopId === selectedStopId)
                                ? selectedStopId
                                : selectedRoute.stops[0]?.stopId ?? null,
                            allocatedBy: adminIdentity,
                          })
                        }
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        Assign {selectedRoute.code}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        <section aria-label="Allocated students list" className="lg:col-span-7">
          <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                  Allocated Students ({allocations.length})
                </h2>
                <p className="mt-0.5 text-xs font-semibold text-slate-500">
                  Live QR Attendance:{' '}
                  <strong className="text-emerald-700">
                    {attendance.filter((a) => a.status === 'in_bus').length} In Bus
                  </strong>{' '}
                  ·{' '}
                  <strong className="text-slate-700">
                    {attendance.filter((a) => a.status === 'left_bus').length} Left Bus
                  </strong>
                </p>
              </div>
              {allocations.length > 0 && (
                <div className="relative w-full sm:w-56">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={allocSearch}
                    onChange={(e) => setAllocSearch(e.target.value)}
                    placeholder="Filter by name, email, route..."
                    aria-label="Filter allocated students"
                    className="h-9 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] pl-8 pr-3 text-xs font-medium text-slate-900 outline-none focus:border-emerald-600 focus:bg-white"
                  />
                </div>
              )}
            </div>

            {filteredAllocations.length === 0 ? (
              <EmptyGateState
                title={allocations.length === 0 ? 'No students allocated yet' : 'No matching students'}
                description="Allot a bus to a student using their @psgitech.ac.in email."
              />
            ) : (
              <div className="space-y-2.5">
                {filteredAllocations.map((alloc) => {
                  const route = routeById[alloc.routeId];
                  const bus = alloc.busId ? busById[alloc.busId] : null;
                  const stop = route?.stops.find((s) => s.stopId === alloc.stopId);
                  const latestAtt = attendance.find(
                    (att) =>
                      att.studentEmail.toLowerCase() === alloc.email.toLowerCase()
                  );

                  return (
                    <div
                      key={alloc.email}
                      data-testid="student-allocation-row"
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-[#f5f8f7] px-4 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-extrabold text-slate-950">
                            {alloc.studentName}
                          </p>
                          {latestAtt && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                                latestAtt.status === 'in_bus'
                                  ? 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {latestAtt.status === 'in_bus'
                                ? `In Bus ${latestAtt.busCode}`
                                : `Left Bus ${latestAtt.busCode}`}
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-slate-500">
                          {alloc.email}
                        </p>
                        <p className="mt-1 text-xs font-semibold text-slate-700">
                          {route ? `${route.code} · ${route.name}` : alloc.routeId}
                          {bus ? ` · ${bus.code}` : ''}
                          {stop ? ` · ${stop.name}` : ''}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Allocated {formatRelativeTime(alloc.allocatedAt)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {routes.length > 1 && (
                          <select
                            aria-label={`Change route for ${alloc.email}`}
                            value={alloc.routeId}
                            onChange={(e) => {
                              const nextRoute = routeById[e.target.value];
                              if (!nextRoute) return;
                              onAllocateStudent({
                                email: alloc.email,
                                studentName: alloc.studentName,
                                busId: nextRoute.assignedBusId ?? buses[0]?.id ?? '',
                                routeId: nextRoute.id,
                                stopId: nextRoute.stops[0]?.stopId ?? null,
                                allocatedBy: adminIdentity,
                              });
                            }}
                            className="h-8 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800 outline-none focus:border-emerald-600"
                          >
                            {routes.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.code} · {r.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          type="button"
                          aria-label={`Remove allocation for ${alloc.email}`}
                          onClick={() => onRemoveAllocation(alloc.email)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-rose-600 ring-1 ring-slate-200 transition-colors hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
