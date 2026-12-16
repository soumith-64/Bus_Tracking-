'use client';

import React, { useMemo } from 'react';
import { BarChart3, Clock, Info, ShieldAlert } from 'lucide-react';
import type {
  BusRoute,
  DelayReason,
  RouteAnalytics,
  Trip,
} from '@bus-track/shared';
import { EmptyGateState } from '@bus-track/ui';
import { formatDelayReasonLabel } from './types';

export interface ReportsSectionProps {
  analytics: RouteAnalytics[];
  routes: BusRoute[];
  trips: Trip[];
  isDemo: boolean;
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
  trips,
  isDemo,
}: ReportsSectionProps) {
  const fleetSummary = useMemo(() => {
    if (analytics.length === 0) {
      return {
        avgOnTimePercent: 0,
        avgDelayMinutes: 0,
        totalTrips7d: 0,
        liveDelayIncidents: 0,
      };
    }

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
    const liveDelayIncidents = trips.reduce(
      (sum, trip) => sum + trip.delayReports.length,
      0
    );

    return {
      avgOnTimePercent: Math.round(totalOnTime / analytics.length),
      avgDelayMinutes: Number((totalDelay / analytics.length).toFixed(1)),
      totalTrips7d,
      liveDelayIncidents,
    };
  }, [analytics, trips]);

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

  if (analytics.length === 0) {
    return (
      <div className="rounded-[28px] border border-slate-200 bg-white p-2 shadow-sm">
        <EmptyGateState
          title="No performance records yet"
          description="On-time percentages and average delay reports appear once route trips are logged."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {isDemo && (
        <div
          role="note"
          className="flex flex-wrap items-center gap-2.5 rounded-[22px] border border-[#e7b343]/50 bg-[#FEF6E1] px-4 py-3 text-xs font-semibold text-slate-900"
        >
          <Info className="h-4 w-4 shrink-0 text-[#6c1d45]" aria-hidden="true" />
          <span>
            Demo Records Notice: 7-day figures below are computed directly from the seeded Anna
            Engineering College demo dataset and live session trips.
          </span>
        </div>
      )}

      {/* Dark Hero Fleet Reliability Summary */}
      <section
        aria-label="Fleet reliability summary"
        className="rounded-[28px] bg-slate-950 p-6 text-white shadow-xl"
      >
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#f2c966]">
          7-Day Punctuality &amp; Reliability
        </p>
        <h2 className="mt-1 text-xl font-extrabold tracking-[-0.03em] text-white sm:text-2xl">
          Fleet Performance Overview
        </h2>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <p className="text-xs font-semibold text-slate-400">Fleet On-Time %</p>
            <p className="mt-2 text-2xl font-extrabold text-emerald-300 tabular-eta">
              {fleetSummary.avgOnTimePercent}%
            </p>
          </div>

          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <p className="text-xs font-semibold text-slate-400">Average Delay (7d)</p>
            <p className="mt-2 text-2xl font-extrabold text-[#f2c966] tabular-eta">
              {fleetSummary.avgDelayMinutes}
              <span className="ml-1 text-sm font-semibold text-slate-400">min</span>
            </p>
          </div>

          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <p className="text-xs font-semibold text-slate-400">Trips Logged (7d)</p>
            <p className="mt-2 text-2xl font-extrabold text-white tabular-eta">
              {fleetSummary.totalTrips7d}
            </p>
          </div>

          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <p className="text-xs font-semibold text-slate-400">Live Delay Reports</p>
            <p className="mt-2 text-2xl font-extrabold text-white tabular-eta">
              {fleetSummary.liveDelayIncidents}
            </p>
          </div>
        </div>
      </section>

      {/* On-Time % per Route + Average Delay per Route */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section aria-label="On-time percentage by route" className="lg:col-span-7">
          <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">
                  Corridor Punctuality
                </p>
                <h2 className="mt-1 text-xl font-extrabold tracking-[-0.03em] text-slate-950">
                  On-Time % by Route
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  7-day arrival punctuality across campus bus corridors
                  {isDemo ? ' (Demo records)' : ''}
                </p>
              </div>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
                <BarChart3 className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>

            <div className="space-y-5">
              {analytics.map((entry) => {
                const clampedPercent = Math.min(
                  100,
                  Math.max(0, Math.round(entry.onTimeRatePercent))
                );
                const liveTrip = trips.find((t) => t.routeId === entry.routeId);
                return (
                  <div key={entry.routeId} className="space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <p className="text-sm font-extrabold text-slate-950">
                          {entry.routeName}
                        </p>
                        <p className="text-xs font-medium text-slate-500 tabular-eta">
                          {entry.busCode} · {entry.totalTrips7d} trips (7d) · Avg speed{' '}
                          {entry.avgSpeedKmh.toFixed(1)} km/h
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-xl font-extrabold text-slate-950 tabular-eta">
                          {clampedPercent}%
                        </span>
                        {liveTrip && liveTrip.activeDelayMinutes > 0 && (
                          <p className="text-[11px] font-bold text-amber-700 tabular-eta">
                            Live: +{liveTrip.activeDelayMinutes} min delay
                          </p>
                        )}
                      </div>
                    </div>

                    <div
                      role="progressbar"
                      aria-label={`${entry.routeName} on-time percentage`}
                      aria-valuenow={clampedPercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-3.5 w-full overflow-hidden rounded-full bg-slate-100"
                    >
                      <div
                        className="flex h-full items-center justify-end rounded-full bg-emerald-600 pr-1"
                        style={{ width: `${clampedPercent}%` }}
                      >
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-[#f2c966]"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Average Delay per Route */}
        <section aria-label="Average delay per route" className="lg:col-span-5">
          <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">
                  Schedule Variance
                </p>
                <h2 className="mt-1 text-xl font-extrabold tracking-[-0.03em] text-slate-950">
                  Average Delay (min) per Route
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Mean minutes behind timetable alongside current active delay
                </p>
              </div>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#6c1d45]/10 text-[#6c1d45]">
                <Clock className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>

            <div className="space-y-3">
              {analytics.map((entry) => {
                const liveTrip = trips.find((t) => t.routeId === entry.routeId);
                const liveDelay = liveTrip?.activeDelayMinutes ?? 0;

                return (
                  <div
                    key={entry.routeId}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-[#f5f8f7] px-4 py-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-slate-950">
                        {entry.routeName}
                      </p>
                      <p className="text-xs font-medium text-slate-500 tabular-eta">
                        {entry.busCode} · Live delay:{' '}
                        <span
                          className={
                            liveDelay > 0
                              ? 'font-bold text-amber-700'
                              : 'font-bold text-emerald-700'
                          }
                        >
                          {liveDelay > 0 ? `+${liveDelay} min` : '0 min'}
                        </span>
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-lg font-extrabold text-slate-950 tabular-eta">
                        {entry.avgDelayMinutes.toFixed(1)} min
                      </p>
                      <p className="text-[11px] font-semibold text-slate-400">7d avg</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Delay Reason Breakdown Table */}
      <section aria-label="Delay reason breakdown">
        <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5 flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">
                Incident Analytics
              </p>
              <h2 className="mt-1 text-xl font-extrabold tracking-[-0.03em] text-slate-950">
                Delay Reason Breakdown
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Driver-reported delay categories aggregated from active and logged trip incidents
              </p>
            </div>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-amber-50 text-amber-700">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-[0.12em] text-slate-400">
                  <th scope="col" className="pb-3 pr-4 font-bold">
                    Delay Reason
                  </th>
                  <th scope="col" className="pb-3 pr-4 text-right font-bold">
                    Reported Incidents
                  </th>
                  <th scope="col" className="pb-3 pr-4 text-right font-bold">
                    Total Delay (min)
                  </th>
                  <th scope="col" className="pb-3 pr-4 text-right font-bold">
                    Avg Delay (min)
                  </th>
                  <th scope="col" className="pb-3 font-bold">
                    Affected Routes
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
    </div>
  );
}
