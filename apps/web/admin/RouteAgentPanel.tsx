'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Cpu,
  MapPin,
  RefreshCw,
  Route as RouteIcon,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  PSGITECH_CAMPUS,
  type BusRoute,
  type OptimizedRouteProposal,
  type StudentLocationSample,
  type UserProfile,
} from '@bus-track/shared';
import { BusLiveMap, TurnSignalToggle, type MapStopPoint } from '@bus-track/ui';
import { getFirebaseClient } from '@/lib/firebase';

export interface RouteAgentPanelProps {
  selectedRoute: BusRoute;
  samples: StudentLocationSample[];
  proposals: OptimizedRouteProposal[];
  users: UserProfile[];
  onProposalSaved: (proposal: OptimizedRouteProposal) => void;
  onApplyProposal: (proposalId: string) => void;
}

const REGULAR_ANALYSIS_INTERVAL_MS = 45_000;

export function RouteAgentPanel({
  selectedRoute,
  samples,
  proposals,
  users,
  onProposalSaved,
  onApplyProposal,
}: RouteAgentPanelProps) {
  const [analyzing, setAnalyzing] = useState(false);
  const [autoAnalyzeRegularly, setAutoAnalyzeRegularly] = useState(true);
  const [autoFinalizeMap, setAutoFinalizeMap] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const lastAnalyzedSampleCountRef = useRef<number>(-1);

  const routeSamples = useMemo(
    () => samples.filter((s) => s.routeId === selectedRoute.id),
    [samples, selectedRoute.id]
  );

  const consentedStudentsCount = useMemo(() => {
    const emails = new Set<string>(
      routeSamples.map((s) => s.studentEmail.toLowerCase())
    );
    for (const u of users) {
      if (
        u.routeId === selectedRoute.id &&
        u.notifications?.routeOptimizationConsent &&
        u.email
      ) {
        emails.add(u.email.toLowerCase());
      }
    }
    return emails.size;
  }, [routeSamples, selectedRoute.id, users]);

  const currentProposal = useMemo(
    () => proposals.find((p) => p.routeId === selectedRoute.id) ?? null,
    [proposals, selectedRoute.id]
  );

  const runRouteAnalysis = useCallback(
    async (finalizeImmediately: boolean) => {
      setAnalyzing(true);
      setErrorMsg(null);
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        const fb = getFirebaseClient();
        const token = await fb?.auth.currentUser?.getIdToken().catch(() => null);
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }

        const resp = await fetch('/api/agent/analyze-route', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            routeId: selectedRoute.id,
            autoFinalize: finalizeImmediately,
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          proposals?: OptimizedRouteProposal[];
          error?: string;
        };

        if (!resp.ok || !data.ok || !data.proposals?.[0]) {
          setErrorMsg(data.error || 'Could not analyze route right now.');
          return;
        }

        const proposal = data.proposals[0];
        lastAnalyzedSampleCountRef.current = routeSamples.length;
        onProposalSaved(proposal);
        if (finalizeImmediately) {
          onApplyProposal(proposal.id);
        }
      } catch {
        setErrorMsg('Network error contacting Route Optimization Agent.');
      } finally {
        setAnalyzing(false);
      }
    },
    [onApplyProposal, onProposalSaved, routeSamples.length, selectedRoute.id]
  );

  // Regular scheduled analysis loop: re-analyzes automatically when new opt-in student samples arrive
  useEffect(() => {
    if (!autoAnalyzeRegularly) return;

    const timer = setInterval(() => {
      if (analyzing) return;
      if (
        routeSamples.length > 0 &&
        routeSamples.length !== lastAnalyzedSampleCountRef.current
      ) {
        void runRouteAnalysis(autoFinalizeMap);
      }
    }, REGULAR_ANALYSIS_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [
    analyzing,
    autoAnalyzeRegularly,
    autoFinalizeMap,
    routeSamples.length,
    runRouteAnalysis,
  ]);

  const previewStops = useMemo<MapStopPoint[]>(() => {
    const stopsToRender = currentProposal?.optimizedStops ?? selectedRoute.stops;
    return stopsToRender.map((s, idx) => ({
      id: s.stopId,
      name: s.name,
      lat: s.location.lat,
      lng: s.location.lng,
      sequence: idx + 1,
      passed: Boolean(currentProposal?.applied),
    }));
  }, [currentProposal, selectedRoute.stops]);

  const previewPolyline =
    currentProposal?.optimizedPolyline ?? selectedRoute.polyline;

  return (
    <section
      aria-label="LLM Route Optimization Agent"
      data-testid="route-agent-panel"
      className="rounded-[28px] border border-[#6c1d45]/20 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-slate-950 text-[#f2c966] shadow-md">
            <Cpu className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#6c1d45]">
                Consent-Based LLM Route Analyst
              </p>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Opt-In Student Data Only
              </span>
            </div>
            <h3 className="mt-1 text-xl font-extrabold tracking-[-0.03em] text-slate-950">
              Smart Route Optimization — {selectedRoute.code} ({selectedRoute.name})
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Regularly analyzes consented student boarding locations + OSRM road network to finalize the optimal route map
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={analyzing}
            data-testid="run-route-agent-btn"
            onClick={() => void runRouteAnalysis(false)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-slate-200 bg-[#f5f8f7] px-4 text-xs font-extrabold text-slate-900 transition-colors hover:bg-slate-100 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 text-[#6c1d45] ${analyzing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{analyzing ? 'Analyzing Corridor...' : 'Analyze Route Now'}</span>
          </button>

          <button
            type="button"
            disabled={analyzing}
            data-testid="finalize-route-map-btn"
            onClick={() => {
              if (currentProposal && !currentProposal.applied) {
                onApplyProposal(currentProposal.id);
              } else {
                void runRouteAnalysis(true);
              }
            }}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#6c1d45] px-5 text-xs font-extrabold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637] disabled:opacity-60"
          >
            <Compass className="h-4 w-4 text-[#f2c966]" aria-hidden="true" />
            <span>
              {currentProposal && !currentProposal.applied
                ? 'Finalize & Apply Route Map'
                : 'Analyze & Finalize Perfect Route'}
            </span>
          </button>
        </div>
      </div>

      {/* Live Telemetry & Regular Schedule Controls */}
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-[#f5f8f7] p-4">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Consented Students</span>
            <Users className="h-4 w-4 text-[#6c1d45]" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-slate-950 tabular-eta">
            {consentedStudentsCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Explicitly accepted location sharing
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-[#f5f8f7] p-4">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Collected Location Pings</span>
            <MapPin className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-slate-950 tabular-eta">
            {routeSamples.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Auto-expires after 7 days
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-[#f5f8f7] p-4">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Optimized Corridor</span>
            <RouteIcon className="h-4 w-4 text-[#6c1d45]" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-emerald-700 tabular-eta">
            {(currentProposal?.optimizedDistanceKm ?? selectedRoute.totalDistanceKm).toFixed(1)}{' '}
            km
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {currentProposal?.applied
              ? 'Finalized & live on all maps'
              : currentProposal
                ? 'Proposal ready to finalize'
                : 'Ready for analysis'}
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <TurnSignalToggle
          checked={autoAnalyzeRegularly}
          onChange={setAutoAnalyzeRegularly}
          label="Regular Background Analysis (Every 45s)"
          description="Automatically re-runs LLM + OSRM analysis whenever new consented student pings arrive."
        />
        <TurnSignalToggle
          checked={autoFinalizeMap}
          onChange={setAutoFinalizeMap}
          label="Auto-Finalize Optimal Route Map"
          description="Immediately updates the live student & driver route map after each scheduled analysis."
        />
      </div>

      {errorMsg && (
        <p
          role="alert"
          className="mt-4 rounded-2xl bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200"
        >
          {errorMsg}
        </p>
      )}

      {/* Finalized / Proposed Route Map + LLM Reasoning Insights */}
      {currentProposal && (
        <div className="mt-5 grid gap-5 rounded-[24px] border border-slate-200 bg-[#f5f8f7] p-5 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-[0.14em] text-slate-900">
                {currentProposal.applied
                  ? 'Finalized Optimal Route Map (Live)'
                  : 'Proposed Optimal Route Map'}
              </span>
              <span className="rounded-full bg-slate-950 px-3 py-1 text-[11px] font-bold text-[#f2c966]">
                {currentProposal.engine}
              </span>
            </div>

            <BusLiveMap
              key={`proposal-${currentProposal.id}-${currentProposal.applied ? 'live' : 'draft'}`}
              defaultViewMode="street"
              stops={previewStops}
              routePath={previewPolyline}
              center={previewStops[0] ? { lat: previewStops[0].lat, lng: previewStops[0].lng } : PSGITECH_CAMPUS}
              routeColor={currentProposal.applied ? '#059669' : '#6c1d45'}
              heightClassName="h-[310px]"
              ariaLabel={`Optimized route map for ${selectedRoute.name}`}
            />
          </div>

          <div className="flex flex-col justify-between space-y-4 lg:col-span-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#6c1d45]">
                  Agent Findings
                </span>
                {currentProposal.applied && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Live on Student Map
                  </span>
                )}
              </div>

              <p className="rounded-2xl bg-white p-3.5 text-xs font-semibold leading-relaxed text-slate-800 ring-1 ring-slate-200/80">
                {currentProposal.summary}
              </p>

              <ul className="space-y-2">
                {currentProposal.recommendations.map((rec, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2 rounded-2xl bg-white px-3.5 py-2.5 text-xs text-slate-700 ring-1 ring-slate-200/70"
                  >
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#6c1d45]/10 text-[10px] font-extrabold text-[#6c1d45]">
                      {idx + 1}
                    </span>
                    <span className="leading-5">{rec}</span>
                  </li>
                ))}
              </ul>
            </div>

            {!currentProposal.applied && (
              <button
                type="button"
                onClick={() => onApplyProposal(currentProposal.id)}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-xs font-extrabold text-white shadow-md shadow-emerald-700/20 transition-colors hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Apply Finalized Route to Live Fleet
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
