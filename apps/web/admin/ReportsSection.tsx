'use client';

import React, { useMemo } from 'react';
import {
  BarChart3,
  Clock,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Printer,
  QrCode,
  ShieldAlert,
  Users,
} from 'lucide-react';
import type {
  Bus,
  BusAttendanceRecord,
  BusRoute,
  DelayReason,
  DriverProfile,
  Grievance,
  Notice,
  RouteAnalytics,
  StudentBusAllocation,
  Trip,
  UserProfile,
} from '@bus-track/shared';
import { EmptyGateState } from '@bus-track/ui';
import {
  downloadBusAttendanceCsv,
  downloadFleetRoutesCsv,
  downloadGrievancesCsv,
  downloadNoticesAndDelaysCsv,
  downloadStudentAllocationsCsv,
  downloadTransportBackupJson,
  openPrintableExecutiveReport,
} from '@/lib/reportExports';
import { formatDelayReasonLabel } from './types';

export interface ReportsSectionProps {
  analytics: RouteAnalytics[];
  routes: BusRoute[];
  buses: Bus[];
  drivers: DriverProfile[];
  trips: Trip[];
  allocations: StudentBusAllocation[];
  users: UserProfile[];
  grievances: Grievance[];
  notices: Notice[];
  attendance?: BusAttendanceRecord[];
  onExportToast?: (label: string) => void;
}

const DELAY_REASONS: DelayReason[] = [
  'traffic',
  'breakdown',
  'weather',
  'roadblock',
];

interface ReasonSummaryRow {
  reason: DelayReason;
  label: string;
  incidentCount: number;
  totalMinutes: number;
  avgMinutes: number | null;
  affectedRouteCodes: string[];
}

export function ReportsSection({
  analytics,
  routes,
  buses,
  drivers,
  trips,
  allocations,
  users,
  grievances,
  notices,
  attendance = [],
  onExportToast,
}: ReportsSectionProps) {
  const reportBundle = useMemo(
    () => ({
      routes,
      buses,
      drivers,
      trips,
      allocations,
      users,
      grievances,
      notices,
      attendance,
    }),
    [routes, buses, drivers, trips, allocations, users, grievances, notices, attendance]
  );

  const fleetSummary = useMemo(() => {
    const activeTrips = trips.filter(
      (t) => t.status === 'active' || t.status === 'delayed'
    );
    const onTimeTrips = trips.filter(
      (t) =>
        (t.status === 'active' || t.status === 'arrived') &&
        t.activeDelayMinutes === 0
    );
    const liveDelayIncidents = trips.reduce(
      (sum, trip) =>
        sum +
        (trip.delayReports.length > 0
          ? trip.delayReports.length
          : trip.activeDelayMinutes > 0
            ? 1
            : 0),
      0
    );
    const totalCapacity = buses.reduce((sum, b) => sum + b.capacity, 0);
    const seatUtilizationPct =
      totalCapacity > 0
        ? Math.min(100, Math.round((allocations.length / totalCapacity) * 100))
        : 0;

    if (analytics.length > 0) {
      const totalOnTime = analytics.reduce(
        (sum, item) => sum + item.onTimeRatePercent,
        0
      );
      const totalDelay = analytics.reduce(
        (sum, item) => sum + item.avgDelayMinutes,
        0
      );
      const totalTrips7d = analytics.reduce(
        (sum, item) => sum + item.totalTrips7d,
        0
      );
      return {
        avgOnTimePercent: Math.round(totalOnTime / analytics.length),
        avgDelayMinutes: Number((totalDelay / analytics.length).toFixed(1)),
        totalTripsCount: totalTrips7d,
        liveDelayIncidents,
        seatUtilizationPct,
      };
    }

    const computedOnTime =
      trips.length > 0
        ? Math.round((onTimeTrips.length / trips.length) * 100)
        : 100;
    const totalDelayMins = trips.reduce(
      (sum, t) => sum + t.activeDelayMinutes,
      0
    );
    const avgDelay =
      activeTrips.length > 0
        ? Number((totalDelayMins / activeTrips.length).toFixed(1))
        : 0;

    return {
      avgOnTimePercent: computedOnTime,
      avgDelayMinutes: avgDelay,
      totalTripsCount: trips.length,
      liveDelayIncidents,
      seatUtilizationPct,
    };
  }, [analytics, allocations.length, buses, trips]);

  const routeCodeById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const r of routes) {
      map[r.id] = r.code;
    }
    return map;
  }, [routes]);

  const delayBreakdown = useMemo<ReasonSummaryRow[]>(() => {
    const allReports = trips.flatMap((trip) => {
      if (trip.delayReports.length > 0) {
        return trip.delayReports;
      }
      if (trip.activeDelayReason && trip.activeDelayMinutes > 0) {
        return [
          {
            id: `active-${trip.id}`,
            tripId: trip.id,
            routeId: trip.routeId,
            busId: trip.busId,
            reportedBy: trip.driverId,
            reason: trip.activeDelayReason,
            delayMinutes: trip.activeDelayMinutes,
            createdAt: trip.updatedAt,
          },
        ];
      }
      return [];
    });

    return DELAY_REASONS.map((reason) => {
      const matching = allReports.filter((r) => r.reason === reason);
      const totalMinutes = matching.reduce((sum, r) => sum + r.delayMinutes, 0);
      const routeCodes = Array.from(
        new Set(matching.map((r) => routeCodeById[r.routeId] ?? r.routeId))
      );
      return {
        reason,
        label: formatDelayReasonLabel(reason),
        incidentCount: matching.length,
        totalMinutes,
        avgMinutes:
          matching.length > 0
            ? Number((totalMinutes / matching.length).toFixed(1))
            : null,
        affectedRouteCodes: routeCodes,
      };
    });
  }, [routeCodeById, trips]);

  const hasFleetData =
    routes.length > 0 || buses.length > 0 || trips.length > 0 || analytics.length > 0;

  return (
    <div className="space-y-6">
      {/* Official Report Downloads Center */}
      <section
        aria-label="Download transport reports"
        className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#6c1d45] text-[#f2c966] shadow-md shadow-[#6c1d45]/20">
              <Download className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#6c1d45]">
                Official Transport Exports
              </p>
              <h2 className="mt-0.5 text-xl font-extrabold tracking-[-0.03em] text-slate-950">
                Download Reports &amp; Audit Data
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Export privacy-compliant CSV spreadsheets, JSON backups, or printable PDF reports (driver contacts redacted)
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="download-executive-pdf-btn"
            onClick={() => {
              openPrintableExecutiveReport(reportBundle);
              onExportToast?.('Opened Printable Executive PDF Report');
            }}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-[#6c1d45] px-5 text-xs font-extrabold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637]"
          >
            <Printer className="h-4 w-4 text-[#f2c966]" aria-hidden="true" />
            <span>Print / Save PDF Report</span>
          </button>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <button
            type="button"
            data-testid="download-attendance-csv-btn"
            onClick={() => {
              downloadBusAttendanceCsv(reportBundle);
              onExportToast?.('Downloaded QR Bus Attendance CSV');
            }}
            className="flex flex-col items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 text-left transition-colors hover:border-emerald-500 hover:bg-white"
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-600 text-white">
              <QrCode className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-extrabold text-slate-950">
                Bus Attendance CSV
              </p>
              <p className="mt-0.5 text-[11px] text-emerald-800">
                {attendance.filter((a) => a.status === 'in_bus').length} in bus ·{' '}
                {attendance.length} scans
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => {
              downloadFleetRoutesCsv(reportBundle);
              onExportToast?.('Downloaded Fleet & Routes CSV');
            }}
            className="flex flex-col items-start gap-2 rounded-2xl border border-slate-200 bg-[#f5f8f7] p-4 text-left transition-colors hover:border-[#6c1d45]/40 hover:bg-white"
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-extrabold text-slate-950">
                Fleet &amp; Routes CSV
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {routes.length} routes · {buses.length} buses
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              downloadStudentAllocationsCsv(reportBundle);
              onExportToast?.('Downloaded Student Allocations CSV');
            }}
            className="flex flex-col items-start gap-2 rounded-2xl border border-slate-200 bg-[#f5f8f7] p-4 text-left transition-colors hover:border-[#6c1d45]/40 hover:bg-white"
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#6c1d45]/10 text-[#6c1d45]">
              <Users className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-extrabold text-slate-950">
                Student Roster CSV
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {allocations.length} allotted student{allocations.length === 1 ? '' : 's'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              downloadGrievancesCsv(reportBundle);
              onExportToast?.('Downloaded Grievances Audit CSV');
            }}
            className="flex flex-col items-start gap-2 rounded-2xl border border-slate-200 bg-[#f5f8f7] p-4 text-left transition-colors hover:border-[#6c1d45]/40 hover:bg-white"
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-amber-50 text-amber-700">
              <FileText className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-extrabold text-slate-950">
                Grievances Audit CSV
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {grievances.length} ticket{grievances.length === 1 ? '' : 's'} logged
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              downloadNoticesAndDelaysCsv(reportBundle);
              onExportToast?.('Downloaded Notices & Delays CSV');
            }}
            className="flex flex-col items-start gap-2 rounded-2xl border border-slate-200 bg-[#f5f8f7] p-4 text-left transition-colors hover:border-[#6c1d45]/40 hover:bg-white"
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-200/80 text-slate-800">
              <Clock className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-extrabold text-slate-950">
                Notices &amp; Delays CSV
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {notices.length} notices · {fleetSummary.liveDelayIncidents} delays
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              downloadTransportBackupJson(reportBundle);
              onExportToast?.('Downloaded Full Transport Backup JSON');
            }}
            className="flex flex-col items-start gap-2 rounded-2xl border border-slate-200 bg-[#f5f8f7] p-4 text-left transition-colors hover:border-[#6c1d45]/40 hover:bg-white"
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-950 text-[#f2c966]">
              <FileJson className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-extrabold text-slate-950">
                Full Backup JSON
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Complete system snapshot
              </p>
            </div>
          </button>
        </div>
      </section>

      {!hasFleetData ? (
        <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
          <EmptyGateState
            title="No trip reports yet"
            description="Trip punctuality and delay metrics will appear here once buses and routes are active."
          />
        </div>
      ) : (
        <>
          {/* Fleet Reliability Summary */}
          <section
            aria-label="Fleet reliability summary"
            className="rounded-[28px] bg-slate-950 p-6 text-white shadow-xl"
          >
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#f2c966]">
              Live Fleet Analytics
            </p>
            <h2 className="mt-1 text-xl font-extrabold tracking-[-0.03em] text-white sm:text-2xl">
              Fleet Performance Overview
            </h2>

            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
                <p className="text-xs font-semibold text-slate-400">On-Time Rate</p>
                <p className="mt-2 text-2xl font-extrabold text-emerald-300 tabular-eta">
                  {fleetSummary.avgOnTimePercent}%
                </p>
              </div>

              <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
                <p className="text-xs font-semibold text-slate-400">Avg Delay</p>
                <p className="mt-2 text-2xl font-extrabold text-[#f2c966] tabular-eta">
                  {fleetSummary.avgDelayMinutes}
                  <span className="ml-1 text-sm font-semibold text-slate-400">min</span>
                </p>
              </div>

              <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
                <p className="text-xs font-semibold text-slate-400">Seat Occupancy</p>
                <p className="mt-2 text-2xl font-extrabold text-white tabular-eta">
                  {fleetSummary.seatUtilizationPct}%
                </p>
              </div>

              <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
                <p className="text-xs font-semibold text-slate-400">Active / Tracked</p>
                <p className="mt-2 text-2xl font-extrabold text-white tabular-eta">
                  {fleetSummary.totalTripsCount}
                </p>
              </div>
            </div>
          </section>

          {/* Route-by-Route Live Performance & Occupancy */}
          {routes.length > 0 && (
            <div className="grid gap-6 lg:grid-cols-12">
              <section
                aria-label="Route occupancy and live speed"
                className="lg:col-span-7"
              >
                <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="mb-5 flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                        Route Occupancy &amp; Live Status
                      </h2>
                      <p className="text-xs text-slate-500">
                        Allocated student load vs bus seat capacity per corridor
                      </p>
                    </div>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
                      <BarChart3 className="h-5 w-5" aria-hidden="true" />
                    </span>
                  </div>

                  <div className="space-y-4">
                    {routes.map((route) => {
                      const bus = buses.find(
                        (b) =>
                          b.id === route.assignedBusId ||
                          b.assignedRouteId === route.id
                      );
                      const trip = trips.find((t) => t.routeId === route.id);
                      const count = allocations.filter(
                        (a) => a.routeId === route.id
                      ).length;
                      const capacity = bus?.capacity ?? 52;
                      const pct = Math.min(
                        100,
                        Math.round((count / Math.max(1, capacity)) * 100)
                      );
                      const speed = trip?.currentLocation
                        ? `${Math.round(trip.currentLocation.speedKmh)} km/h`
                        : 'Parked';

                      return (
                        <div key={route.id} className="space-y-2">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <div>
                              <p className="text-sm font-extrabold text-slate-950">
                                {route.code} · {route.name}
                              </p>
                              <p className="text-xs font-medium text-slate-500 tabular-eta">
                                {bus?.code ?? 'Unassigned'} · {route.stops.length} stops ·{' '}
                                {route.totalDistanceKm.toFixed(1)} km · {speed}
                              </p>
                            </div>
                            <div className="text-right">
                              <span className="text-base font-extrabold text-slate-950 tabular-eta">
                                {count} / {capacity} seats
                              </span>
                              {trip && trip.activeDelayMinutes > 0 && (
                                <p className="text-[11px] font-bold text-amber-700 tabular-eta">
                                  Live: +{trip.activeDelayMinutes} min
                                </p>
                              )}
                            </div>
                          </div>

                          <div
                            role="progressbar"
                            aria-label={`${route.name} seat occupancy`}
                            aria-valuenow={pct}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            className="h-3 w-full overflow-hidden rounded-full bg-slate-100"
                          >
                            <div
                              className="h-full rounded-full bg-emerald-600 transition-all"
                              style={{ width: `${Math.max(pct, count > 0 ? 6 : 0)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              <section aria-label="Delay status per route" className="lg:col-span-5">
                <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="mb-5 flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                        Live Punctuality by Route
                      </h2>
                      <p className="text-xs text-slate-500">
                        Current delay &amp; shift schedule status
                      </p>
                    </div>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#6c1d45]/10 text-[#6c1d45]">
                      <Clock className="h-5 w-5" aria-hidden="true" />
                    </span>
                  </div>

                  <div className="space-y-3">
                    {routes.map((route) => {
                      const trip = trips.find((t) => t.routeId === route.id);
                      const liveDelay = trip?.activeDelayMinutes ?? 0;
                      const bus = buses.find((b) => b.id === route.assignedBusId);

                      return (
                        <div
                          key={route.id}
                          className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-[#f5f8f7] px-4 py-3.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-extrabold text-slate-950">
                              {route.code} · {route.name}
                            </p>
                            <p className="text-xs font-medium text-slate-500 tabular-eta">
                              {bus?.code ?? 'No bus'} · Departs {route.startTime}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p
                              className={`text-sm font-extrabold tabular-eta ${
                                liveDelay > 0 ? 'text-amber-700' : 'text-emerald-700'
                              }`}
                            >
                              {liveDelay > 0 ? `+${liveDelay} min` : 'On time'}
                            </p>
                            <p className="text-[11px] font-semibold text-slate-400">
                              {trip?.status ?? 'scheduled'}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* Delay Reason Breakdown Table */}
          <section aria-label="Delay reason breakdown">
            <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-5 flex items-center justify-between gap-3">
                <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                  Delay Reason Breakdown
                </h2>
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-amber-50 text-amber-700">
                  <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase tracking-[0.12em] text-slate-400">
                      <th scope="col" className="pb-3 pr-4 font-bold">
                        Reason
                      </th>
                      <th scope="col" className="pb-3 pr-4 text-right font-bold">
                        Incidents
                      </th>
                      <th scope="col" className="pb-3 pr-4 text-right font-bold">
                        Total Delay
                      </th>
                      <th scope="col" className="pb-3 pr-4 text-right font-bold">
                        Avg Delay
                      </th>
                      <th scope="col" className="pb-3 font-bold">
                        Routes
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {delayBreakdown.map((row) => (
                      <tr key={row.reason}>
                        <td className="py-3.5 pr-4 font-extrabold text-slate-950">
                          {row.label}
                        </td>
                        <td className="py-3.5 pr-4 text-right font-bold text-slate-950 tabular-eta">
                          {row.incidentCount}
                        </td>
                        <td className="py-3.5 pr-4 text-right font-medium text-slate-800 tabular-eta">
                          {row.totalMinutes > 0 ? `${row.totalMinutes} min` : '0 min'}
                        </td>
                        <td className="py-3.5 pr-4 text-right font-medium text-slate-800 tabular-eta">
                          {row.avgMinutes !== null ? `${row.avgMinutes} min` : '—'}
                        </td>
                        <td className="py-3.5 text-xs font-semibold text-slate-500">
                          {row.affectedRouteCodes.length > 0
                            ? row.affectedRouteCodes.join(', ')
                            : 'None'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
