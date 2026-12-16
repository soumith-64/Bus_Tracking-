'use client';

import React, { useMemo } from 'react';
import { BarChart3, Clock, Info, ShieldAlert } from 'lucide-react';
import type {
  BusRoute,
  DelayReason,
  RouteAnalytics,
  Trip,
} from '@bus-track/shared';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyGateState,
} from '@bus-track/ui';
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
      <EmptyGateState
        title="No performance records yet"
        description="On-time percentages and average delay reports appear once route trips are logged."
      />
    );
  }

  return (
    <div className="space-y-6">
      {isDemo && (
        <div
          role="note"
          className="flex flex-wrap items-center gap-2 rounded-card border border-charcoal/20 bg-amber-bus-soft px-4 py-3 text-xs font-medium text-charcoal dark:border-amber-bus/40 dark:bg-[#332A14] dark:text-road-white"
        >
          <Info className="h-4 w-4 shrink-0 text-charcoal dark:text-amber-bus" aria-hidden="true" />
          <span>
            Demo Records Notice: 7-day figures below are computed directly from the seeded Anna
            Engineering College demo dataset and live session trips.
          </span>
        </div>
      )}

      {/* Top Computed Fleet Metrics */}
      <section aria-label="Fleet reliability summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card padding="sm">
          <p className="text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
            Fleet On-Time %
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-charcoal tabular-eta dark:text-road-white">
            {fleetSummary.avgOnTimePercent}%
          </p>
        </Card>

        <Card padding="sm">
          <p className="text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
            Avg Delay (7d)
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-charcoal tabular-eta dark:text-road-white">
            {fleetSummary.avgDelayMinutes}
            <span className="ml-1 text-sm font-medium text-ink-muted dark:text-[#A6ADB6]">
              min
            </span>
          </p>
        </Card>

        <Card padding="sm">
          <p className="text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
            Trips Logged (7d)
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-charcoal tabular-eta dark:text-road-white">
            {fleetSummary.totalTrips7d}
          </p>
        </Card>

        <Card padding="sm">
          <p className="text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
            Live Delay Reports
          </p>
          <p className="mt-2 font-display text-2xl font-bold text-charcoal tabular-eta dark:text-road-white">
            {fleetSummary.liveDelayIncidents}
          </p>
        </Card>
      </section>

      {/* On-Time % per Route with Charcoal/Amber Progress Bars */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section aria-label="On-time percentage by route" className="lg:col-span-7">
          <Card padding="md">
            <CardHeader>
              <div>
                <CardTitle>On-Time % by Route</CardTitle>
                <p className="mt-1 text-xs text-ink-muted dark:text-[#A6ADB6]">
                  7-day arrival punctuality across campus bus corridors
                  {isDemo ? ' (Demo records)' : ''}
                </p>
              </div>
              <BarChart3 className="h-5 w-5 text-amber-bus" aria-hidden="true" />
            </CardHeader>

            <CardContent className="space-y-5">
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
                        <p className="font-display text-sm font-bold text-charcoal dark:text-road-white">
                          {entry.routeName}
                        </p>
                        <p className="text-xs text-ink-muted tabular-eta dark:text-[#A6ADB6]">
                          {entry.busCode} · {entry.totalTrips7d} trips (7d) · Avg speed{' '}
                          {entry.avgSpeedKmh.toFixed(1)} km/h
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="font-display text-xl font-bold text-charcoal tabular-eta dark:text-amber-bus">
                          {clampedPercent}%
                        </span>
                        {liveTrip && liveTrip.activeDelayMinutes > 0 && (
                          <p className="text-[11px] font-semibold text-status-delayed tabular-eta">
                            Live: +{liveTrip.activeDelayMinutes} min delay
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Crisp Charcoal/Amber Progress Bar */}
                    <div
                      role="progressbar"
                      aria-label={`${entry.routeName} on-time percentage`}
                      aria-valuenow={clampedPercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-3.5 w-full overflow-hidden rounded-full border border-charcoal/25 bg-charcoal/10 dark:border-[#3A3F47] dark:bg-asphalt-deep"
                    >
                      <div
                        className="flex h-full items-center justify-end rounded-full bg-amber-bus pr-1"
                        style={{ width: `${clampedPercent}%` }}
                      >
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-charcoal"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </section>

        {/* Average Delay per Route */}
        <section aria-label="Average delay per route" className="lg:col-span-5">
          <Card padding="md">
            <CardHeader>
              <div>
                <CardTitle>Average Delay (min) per Route</CardTitle>
                <p className="mt-1 text-xs text-ink-muted dark:text-[#A6ADB6]">
                  Mean minutes behind timetable alongside current active delay
                </p>
              </div>
              <Clock className="h-5 w-5 text-amber-bus" aria-hidden="true" />
            </CardHeader>

            <CardContent className="space-y-3">
              {analytics.map((entry) => {
                const liveTrip = trips.find((t) => t.routeId === entry.routeId);
                const liveDelay = liveTrip?.activeDelayMinutes ?? 0;

                return (
                  <div
                    key={entry.routeId}
                    className="flex items-center justify-between gap-3 rounded-control border border-border-warm bg-warm-grey px-3.5 py-3 dark:border-[#3A3F47] dark:bg-asphalt-deep"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-bold text-charcoal dark:text-road-white">
                        {entry.routeName}
                      </p>
                      <p className="text-xs text-ink-muted tabular-eta dark:text-[#A6ADB6]">
                        {entry.busCode} · Live delay:{' '}
                        <span
                          className={
                            liveDelay > 0
                              ? 'font-semibold text-status-delayed'
                              : 'font-semibold text-status-ontime'
                          }
                        >
                          {liveDelay > 0 ? `+${liveDelay} min` : '0 min'}
                        </span>
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-display text-lg font-bold text-charcoal tabular-eta dark:text-road-white">
                        {entry.avgDelayMinutes.toFixed(1)} min
                      </p>
                      <p className="text-[11px] text-ink-muted dark:text-[#A6ADB6]">
                        7d avg
                      </p>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </section>
      </div>

      {/* Delay Reason Breakdown Table */}
      <section aria-label="Delay reason breakdown">
        <Card padding="md">
          <CardHeader>
            <div>
              <CardTitle>Delay Reason Breakdown</CardTitle>
              <p className="mt-1 text-xs text-ink-muted dark:text-[#A6ADB6]">
                Driver-reported delay categories aggregated from active and logged trip incidents
              </p>
            </div>
            <ShieldAlert className="h-5 w-5 text-status-delayed" aria-hidden="true" />
          </CardHeader>

          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border-warm text-xs uppercase tracking-wide text-ink-muted dark:border-[#3A3F47] dark:text-[#A6ADB6]">
                    <th scope="col" className="pb-2.5 pr-4 font-semibold">
                      Delay Reason
                    </th>
                    <th scope="col" className="pb-2.5 pr-4 text-right font-semibold">
                      Reported Incidents
                    </th>
                    <th scope="col" className="pb-2.5 pr-4 text-right font-semibold">
                      Total Delay (min)
                    </th>
                    <th scope="col" className="pb-2.5 pr-4 text-right font-semibold">
                      Avg Delay (min)
                    </th>
                    <th scope="col" className="pb-2.5 font-semibold">
                      Affected Routes
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-warm dark:divide-[#3A3F47]">
                  {delayBreakdown.map((row) => (
                    <tr key={row.reason}>
                      <td className="py-3 pr-4 font-display font-semibold text-charcoal dark:text-road-white">
                        {row.label}
                      </td>
                      <td className="py-3 pr-4 text-right font-semibold text-charcoal tabular-eta dark:text-road-white">
                        {row.incidentCount}
                      </td>
                      <td className="py-3 pr-4 text-right text-charcoal tabular-eta dark:text-road-white">
                        {row.totalMinutes > 0 ? `${row.totalMinutes} min` : '0 min'}
                      </td>
                      <td className="py-3 pr-4 text-right text-charcoal tabular-eta dark:text-road-white">
                        {row.avgMinutes !== null ? `${row.avgMinutes} min` : '—'}
                      </td>
                      <td className="py-3 text-xs text-ink-muted dark:text-[#C9C5BC]">
                        {row.affectedRouteCodes.length > 0
                          ? row.affectedRouteCodes.join(', ')
                          : 'None'}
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
  );
}
