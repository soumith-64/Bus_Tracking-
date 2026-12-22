'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BarChart3,
  Bus as BusIcon,
  Download,
  GraduationCap,
  LogOut,
  Map as MapIcon,
  ShieldAlert,
} from 'lucide-react';
import {
  PSGITECH_CAMPUS,
  type GrievancePriority,
  type GrievanceStatus,
  type UserRole,
} from '@bus-track/shared';
import {
  AppFooter,
  Brand,
  BusLiveMap,
  BusRoadLoader,
  InstallAppButton,
  PageTransition,
  StatusBadge,
} from '@bus-track/ui';
import { useBusData } from '@/lib/busDataContext';
import { GrievancesSection } from '@/admin/GrievancesSection';
import { buildBusMarkerForTrip, mapTripToStatusBadge } from '@/admin/types';

type MgmtTabId = 'dashboard' | 'live' | 'grievances' | 'reports';

const COLLEGE_NAME =
  process.env.NEXT_PUBLIC_COLLEGE_NAME || 'PSG College of Technology (PSGiTech)';
const TRANSPORT_EMAIL =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_EMAIL || 'transport@psgitech.ac.in';
const TRANSPORT_PHONE =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_PHONE || '+91 44 2235 8400';

const NAV_LINKS = [
  { href: '/student', label: 'Student', active: false },
  { href: '/parent', label: 'Parent', active: false },
  { href: '/driver', label: 'Driver', active: false },
  { href: '/admin', label: 'Admin', active: false },
  { href: '/management', label: 'Management', active: true },
  { href: '/privacy', label: 'Privacy', active: false },
] as const;

function downloadCsv(filename: string, rows: Array<Array<string | number>>) {
  const escape = (v: string | number) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = rows.map((r) => r.map(escape).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ManagementPortal() {
  const router = useRouter();
  const { state, store, ready, currentUser, userLocation, signOut, pushToast } =
    useBusData();
  const [activeTab, setActiveTab] = useState<MgmtTabId>('dashboard');

  const kpis = useMemo(() => {
    const totalBuses = state.buses.length;
    const totalCapacity = state.buses.reduce((sum, b) => sum + b.capacity, 0);
    const activeTrips = state.trips.filter(
      (t) => t.status === 'active' || t.status === 'delayed'
    ).length;
    const delayedTrips = state.trips.filter((t) => t.status === 'delayed').length;
    const allocatedStudents = state.allocations.length;
    const utilizationPct =
      totalCapacity > 0
        ? Math.min(100, Math.round((allocatedStudents / totalCapacity) * 100))
        : 0;
    const totalGrievances = state.grievances.length;
    const openGrievances = state.grievances.filter(
      (g) => g.status === 'open' || g.status === 'in_progress'
    ).length;
    const escalatedGrievances = state.grievances.filter(
      (g) => g.escalated && g.status !== 'resolved' && g.status !== 'closed'
    ).length;
    const resolvedGrievances = state.grievances.filter(
      (g) => g.status === 'resolved' || g.status === 'closed'
    ).length;
    const resolutionRate =
      totalGrievances > 0
        ? Math.round((resolvedGrievances / totalGrievances) * 100)
        : 100;

    return {
      totalBuses,
      totalCapacity,
      activeTrips,
      delayedTrips,
      allocatedStudents,
      utilizationPct,
      totalGrievances,
      openGrievances,
      escalatedGrievances,
      resolutionRate,
    };
  }, [state.allocations.length, state.buses, state.grievances, state.trips]);

  const liveBusMarkers = useMemo(() => {
    const busCodeById: Record<string, string> = {};
    for (const b of state.buses) busCodeById[b.id] = b.code;
    return state.trips
      .map((trip) => buildBusMarkerForTrip(trip, busCodeById[trip.busId]))
      .filter((m): m is NonNullable<typeof m> => m !== null);
  }, [state.buses, state.trips]);

  const allStops = useMemo(() => {
    return state.routes.flatMap((route) =>
      route.stops.map((s, idx) => ({
        id: `${route.id}-${s.stopId}`,
        name: `${route.code} · ${s.name}`,
        lat: s.location.lat,
        lng: s.location.lng,
        sequence: idx + 1,
        passed: false,
      }))
    );
  }, [state.routes]);

  const handleLogout = () => {
    signOut();
    router.replace('/');
  };

  const handleUpdateGrievance = (
    grievanceId: string,
    patch: {
      status?: GrievanceStatus;
      priority?: GrievancePriority;
      escalated?: boolean;
      resolutionNote?: string;
      reviewedBy?: string;
    }
  ) => {
    store.updateGrievance(grievanceId, patch);
    pushToast({
      title: 'Management action saved',
      body: 'Grievance record updated.',
      severity: 'info',
    });
  };

  const handleAddComment = (
    grievanceId: string,
    comment: { authorName: string; authorRole: UserRole; text: string }
  ) => {
    store.addGrievanceComment(grievanceId, comment);
    pushToast({
      title: 'Directive posted',
      body: 'Management comment added to grievance.',
      severity: 'info',
    });
  };

  const exportFleetCsv = () => {
    const rows: Array<Array<string | number>> = [
      ['Bus Code', 'Registration', 'Model', 'Capacity', 'Route', 'Allocated Students', 'Trip Status'],
    ];
    for (const bus of state.buses) {
      const route = state.routes.find((r) => r.assignedBusId === bus.id);
      const count = route
        ? state.allocations.filter((a) => a.routeId === route.id).length
        : 0;
      const trip = route
        ? state.trips.find((t) => t.routeId === route.id)
        : undefined;
      rows.push([
        bus.code,
        bus.registrationNumber,
        bus.model,
        bus.capacity,
        route ? `${route.code} ${route.name}` : 'Unassigned',
        count,
        trip?.status ?? 'idle',
      ]);
    }
    downloadCsv('psgitech-fleet-report.csv', rows);
  };

  const exportAllocationsCsv = () => {
    const rows: Array<Array<string | number>> = [
      ['Student Name', 'Email', 'Route', 'Bus', 'Stop', 'Allocated By'],
    ];
    for (const a of state.allocations) {
      const route = state.routes.find((r) => r.id === a.routeId);
      const bus = state.buses.find((b) => b.id === a.busId);
      const stop = route?.stops.find((s) => s.stopId === a.stopId);
      rows.push([
        a.studentName,
        a.email,
        route ? `${route.code} ${route.name}` : a.routeId,
        bus?.code ?? '-',
        stop?.name ?? '-',
        a.allocatedBy,
      ]);
    }
    downloadCsv('psgitech-student-allocations.csv', rows);
  };

  const exportGrievancesCsv = () => {
    const rows: Array<Array<string | number>> = [
      ['Ticket', 'Submitted By', 'Email', 'Category', 'Priority', 'Status', 'Escalated', 'Subject', 'Resolution'],
    ];
    for (const g of state.grievances) {
      rows.push([
        g.ticketNo,
        g.submittedByName,
        g.submittedByEmail,
        g.category,
        g.priority,
        g.status,
        g.escalated ? 'Yes' : 'No',
        g.subject,
        g.resolutionNote,
      ]);
    }
    downloadCsv('psgitech-grievances-audit.csv', rows);
  };

  if (!ready) {
    return (
      <div className="flex min-h-[100svh] flex-col items-center justify-center bg-[#f5f8f7]">
        <BusRoadLoader size="lg" label="Loading Management Portal..." />
      </div>
    );
  }

  return (
    <div className="flex min-h-[100svh] flex-col bg-[#f5f8f7] text-slate-950">
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-20 max-w-6xl items-center justify-between gap-3 px-4 lg:px-8">
          <div className="flex min-w-0 items-center gap-3.5">
            <Link
              href="/"
              aria-label="Back to home"
              className="icon-button shrink-0 bg-slate-100 hover:bg-slate-200/80"
            >
              <ArrowLeft size={19} aria-hidden="true" />
            </Link>
            <Brand />
          </div>

          <div className="flex items-center gap-2">
            <nav aria-label="Portal navigation" className="hidden items-center gap-1 md:flex">
              {NAV_LINKS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={
                    item.active
                      ? 'rounded-xl bg-[#6c1d45] px-3.5 py-2 text-xs font-bold text-white shadow-sm'
                      : 'rounded-xl px-3.5 py-2 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950'
                  }
                >
                  {item.label}
                </Link>
              ))}
            </nav>

            <InstallAppButton compact />

            <button
              type="button"
              onClick={handleLogout}
              data-testid="logout-btn"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
        <div className="space-y-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#6c1d45]">
              Executive Oversight
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-slate-950 md:text-4xl">
              Management Portal
            </h1>
          </div>

          <div
            role="tablist"
            aria-label="Management portal sections"
            className="flex items-center gap-1.5 overflow-x-auto rounded-[22px] border border-slate-200 bg-white p-1.5 shadow-sm"
          >
            {[
              { id: 'dashboard' as const, label: 'Executive Dashboard', icon: BarChart3 },
              { id: 'live' as const, label: 'Live Fleet Map', icon: MapIcon },
              { id: 'grievances' as const, label: 'Grievance Oversight', icon: ShieldAlert },
              { id: 'reports' as const, label: 'CSV Exports', icon: Download },
            ].map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(tab.id)}
                  className={
                    isSelected
                      ? 'inline-flex shrink-0 items-center gap-2 rounded-2xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-white shadow-sm sm:text-sm'
                      : 'inline-flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 hover:text-slate-950 sm:text-sm'
                  }
                >
                  <Icon
                    className={`h-4 w-4 ${isSelected ? 'text-[#f2c966]' : 'text-slate-400'}`}
                  />
                  <span>{tab.label}</span>
                  {tab.id === 'grievances' && kpis.escalatedGrievances > 0 && (
                    <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-extrabold text-white tabular-eta">
                      {kpis.escalatedGrievances}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <PageTransition key={activeTab} transitionKey={activeTab}>
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Active Fleet
                    </span>
                    <BusIcon className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                  </div>
                  <p className="mt-2 text-3xl font-extrabold tabular-eta text-slate-950">
                    {kpis.activeTrips} / {kpis.totalBuses}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {kpis.delayedTrips} delayed right now
                  </p>
                </div>

                <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Seat Utilization
                    </span>
                    <GraduationCap className="h-5 w-5 text-[#6c1d45]" aria-hidden="true" />
                  </div>
                  <p className="mt-2 text-3xl font-extrabold tabular-eta text-slate-950">
                    {kpis.utilizationPct}%
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {kpis.allocatedStudents} of {kpis.totalCapacity} seats allocated
                  </p>
                </div>

                <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Grievance Resolution
                    </span>
                    <BarChart3 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                  </div>
                  <p className="mt-2 text-3xl font-extrabold tabular-eta text-slate-950">
                    {kpis.resolutionRate}%
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {kpis.openGrievances} open of {kpis.totalGrievances} total
                  </p>
                </div>

                <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Escalated Alerts
                    </span>
                    <ShieldAlert className="h-5 w-5 text-rose-600" aria-hidden="true" />
                  </div>
                  <p className="mt-2 text-3xl font-extrabold tabular-eta text-rose-700">
                    {kpis.escalatedGrievances}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    High-priority tickets requiring review
                  </p>
                </div>
              </div>

              <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                  Fleet &amp; Route Status Overview
                </h2>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-bold uppercase text-slate-500">
                        <th className="py-3 pr-4">Route</th>
                        <th className="py-3 pr-4">Bus</th>
                        <th className="py-3 pr-4">Students</th>
                        <th className="py-3 pr-4">Live Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {state.routes.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-xs text-slate-500">
                            No routes configured yet. Admin can create routes and buses in the Admin Portal.
                          </td>
                        </tr>
                      ) : (
                        state.routes.map((route) => {
                          const bus = state.buses.find((b) => b.id === route.assignedBusId);
                          const trip = state.trips.find((t) => t.routeId === route.id);
                          const count = state.allocations.filter((a) => a.routeId === route.id).length;
                          const badge = mapTripToStatusBadge(trip);
                          return (
                            <tr key={route.id}>
                              <td className="py-3 pr-4 font-bold text-slate-950">
                                {route.code} · {route.name}
                              </td>
                              <td className="py-3 pr-4 text-xs font-semibold text-slate-700">
                                {bus ? `${bus.code} (${bus.registrationNumber})` : 'Unassigned'}
                              </td>
                              <td className="py-3 pr-4 text-xs font-bold tabular-eta">
                                {count} / {bus?.capacity ?? 45}
                              </td>
                              <td className="py-3 pr-4">
                                <StatusBadge
                                  status={badge.status}
                                  label={badge.label}
                                  pulse={badge.pulse}
                                  size="sm"
                                />
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'live' && (
            <div className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-extrabold text-slate-950">
                  Live Campus Fleet Map
                </h2>
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                  {liveBusMarkers.length} live buses
                </span>
              </div>
              <BusLiveMap
                stops={allStops}
                buses={liveBusMarkers}
                userLocation={userLocation}
                center={userLocation ?? PSGITECH_CAMPUS}
                heightClassName="h-[520px]"
                ariaLabel="Management live fleet oversight map"
              />
            </div>
          )}

          {activeTab === 'grievances' && (
            <GrievancesSection
              grievances={state.grievances}
              routes={state.routes}
              reviewerName={currentUser?.name ?? 'Management'}
              reviewerRole="management"
              onUpdateGrievance={handleUpdateGrievance}
              onAddComment={handleAddComment}
            />
          )}

          {activeTab === 'reports' && (
            <div className="grid gap-4 md:grid-cols-3">
              <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="text-base font-extrabold text-slate-950">
                  Fleet &amp; Capacity CSV
                </h3>
                <p className="mt-1.5 text-xs text-slate-500">
                  All buses, assigned routes, seat utilization, and live trip statuses.
                </p>
                <button
                  type="button"
                  onClick={exportFleetCsv}
                  className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <Download className="h-4 w-4 text-[#f2c966]" aria-hidden="true" />
                  Download Fleet CSV
                </button>
              </div>

              <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="text-base font-extrabold text-slate-950">
                  Student Allocation CSV
                </h3>
                <p className="mt-1.5 text-xs text-slate-500">
                  Complete student-to-bus and boarding stop mapping roster.
                </p>
                <button
                  type="button"
                  onClick={exportAllocationsCsv}
                  className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download Allocations CSV
                </button>
              </div>

              <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="text-base font-extrabold text-slate-950">
                  Grievances Audit CSV
                </h3>
                <p className="mt-1.5 text-xs text-slate-500">
                  All student and crew complaints, priorities, escalations, and resolutions.
                </p>
                <button
                  type="button"
                  onClick={exportGrievancesCsv}
                  className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-[#6c1d45] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#581637]"
                >
                  <Download className="h-4 w-4 text-[#f2c966]" aria-hidden="true" />
                  Download Grievances CSV
                </button>
              </div>
            </div>
          )}
        </PageTransition>
      </main>

      <AppFooter
        collegeName={COLLEGE_NAME}
        privacyHref="/privacy"
        transportContact={`${TRANSPORT_EMAIL} · ${TRANSPORT_PHONE}`}
      />
    </div>
  );
}

export default ManagementPortal;
