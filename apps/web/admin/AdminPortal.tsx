'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BarChart3,
  MapPin,
  Megaphone,
  Radio,
  RotateCcw,
  Users,
} from 'lucide-react';
import type { BusRoute, NoticeSeverity } from '@bus-track/shared';
import {
  AppFooter,
  Brand,
  BusRoadLoader,
  PageTransition,
} from '@bus-track/ui';
import { useBusData } from '@/lib/busDataContext';
import { FleetAssignmentsSection } from './FleetAssignmentsSection';
import { FleetLiveSection } from './FleetLiveSection';
import { NoticesSection } from './NoticesSection';
import { ReportsSection } from './ReportsSection';
import { RoutesStopsSection } from './RoutesStopsSection';
import type { AdminTabId } from './types';

const COLLEGE_NAME =
  process.env.NEXT_PUBLIC_COLLEGE_NAME || 'PSG College of Technology · Anna Engineering College';
const TRANSPORT_EMAIL =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_EMAIL || 'transport@annaeng.edu.in';
const TRANSPORT_PHONE =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_PHONE || '+91 44 2235 8400';

interface AdminTabDef {
  id: AdminTabId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ADMIN_TABS: AdminTabDef[] = [
  { id: 'fleet', label: 'Fleet Live', shortLabel: 'Fleet', icon: Radio },
  { id: 'routes', label: 'Routes & Stops', shortLabel: 'Routes', icon: MapPin },
  { id: 'notices', label: 'Notices', shortLabel: 'Notices', icon: Megaphone },
  { id: 'assignments', label: 'Buses & Drivers', shortLabel: 'Buses', icon: Users },
  { id: 'reports', label: 'Reports', shortLabel: 'Reports', icon: BarChart3 },
];

const NAV_LINKS = [
  { href: '/student', label: 'Student Map', active: false },
  { href: '/parent', label: 'Parent', active: false },
  { href: '/driver', label: 'Driver', active: false },
  { href: '/admin', label: 'Admin', active: true },
  { href: '/privacy', label: 'Privacy', active: false },
] as const;

export function AdminPortal() {
  const { state, store, ready, isDemoMode, currentUser, pushToast } = useBusData();
  const [activeTab, setActiveTab] = useState<AdminTabId>('fleet');

  const hasDemoData = useMemo(
    () =>
      isDemoMode ||
      state.routes.some((r) => r.isDemo) ||
      state.buses.some((b) => b.isDemo) ||
      state.trips.some((t) => t.isDemo) ||
      state.analytics.some((a) => a.isDemo),
    [isDemoMode, state.analytics, state.buses, state.routes, state.trips]
  );

  const activeTripsCount = useMemo(
    () =>
      state.trips.filter(
        (t) => t.status === 'active' || t.status === 'delayed'
      ).length,
    [state.trips]
  );

  const busCodeById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const b of state.buses) {
      map[b.id] = b.code;
    }
    return map;
  }, [state.buses]);

  const handleResetDemo = () => {
    store.resetDemoData();
    pushToast({
      title: 'Demo data reset',
      body: 'Restored 3 seeded routes, 15 stops, and 3 buses for Anna Engineering College.',
      severity: 'info',
    });
  };

  const handleAdvanceDemoBus = (tripId: string) => {
    const updated = store.advanceDemoBus(tripId, 450);
    if (updated) {
      pushToast({
        title: 'Demo GPS stepped forward',
        body: 'Updated bus location and recomputed live stop ETAs.',
        severity: 'info',
      });
    }
  };

  const handleBroadcastNotice = (input: {
    routeId: string | null;
    severity: NoticeSeverity;
    title: string;
    message: string;
  }) => {
    store.createNotice(
      {
        title: input.title,
        message: input.message,
        severity: input.severity,
        routeId: input.routeId,
      },
      {
        uid: currentUser?.uid ?? 'uid-admin-1',
        name: currentUser?.name ?? 'Transport Office',
      }
    );

    const routeName = input.routeId
      ? state.routes.find((r) => r.id === input.routeId)?.name ?? 'Selected route'
      : 'All Routes';

    pushToast({
      title: 'Notice broadcast sent',
      body: `Published "${input.title}" to ${routeName}.`,
      severity: input.severity,
    });
  };

  const handleDeleteNotice = (noticeId: string) => {
    store.deleteNotice(noticeId);
    pushToast({
      title: 'Notice removed',
      body: 'The notice is no longer displayed in student and parent feeds.',
      severity: 'info',
    });
  };

  const handleUpsertRoute = (route: BusRoute, summaryMessage: string) => {
    store.upsertRoute(route);
    pushToast({
      title: 'Route updated',
      body: summaryMessage,
      severity: 'info',
    });
  };

  const handleAssignBusAndDriver = (
    routeId: string,
    busId: string | null,
    driverId: string | null
  ) => {
    store.assignBusAndDriver(routeId, busId, driverId);
    const routeName =
      state.routes.find((r) => r.id === routeId)?.name ?? 'Route';
    pushToast({
      title: 'Assignment saved',
      body: `Updated bus and driver assignment for ${routeName}.`,
      severity: 'info',
    });
  };

  const handleUpdateRouteDeparture = (route: BusRoute, newStartTime: string) => {
    store.upsertRoute(route);
    pushToast({
      title: 'Timetable updated',
      body: `${route.name} morning departure set to ${newStartTime}.`,
      severity: 'info',
    });
  };

  const handleTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % ADMIN_TABS.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + ADMIN_TABS.length) % ADMIN_TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = ADMIN_TABS.length - 1;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      const targetTab = ADMIN_TABS[nextIndex];
      if (targetTab) {
        setActiveTab(targetTab.id);
      }
    }
  };

  if (!ready) {
    return (
      <div className="flex min-h-[100svh] flex-col items-center justify-center bg-[#f5f8f7]">
        <BusRoadLoader size="lg" label="Loading Transport Operations..." />
      </div>
    );
  }

  return (
    <div className="flex min-h-[100svh] flex-col bg-[#f5f8f7] pb-20 text-slate-950 md:pb-0">
      {/* Sticky Frosted WOwBus / PSGiTech PageShell Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-20 max-w-6xl items-center justify-between gap-3 px-4 lg:px-8">
          <div className="flex min-w-0 items-center gap-3.5">
            <Link
              href="/"
              aria-label="Back to portal home"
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

            <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
              <span className="live-dot h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              {activeTripsCount} live
            </span>
          </div>
        </div>
      </header>

      {/* Main Operations Content Area */}
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
        {/* PageShell Eyebrow + Heading + Demo Data Control */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">
                Transport Office Operations
              </p>
              <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-slate-950 md:text-4xl">
                Fleet Command &amp; Dispatch
              </h1>
              <p className="mt-1.5 text-sm leading-6 text-slate-500">
                Smart College Bus Tracking · {COLLEGE_NAME}
              </p>
            </div>
          </div>

          {/* Prominent Demo Data Active Banner */}
          {hasDemoData && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[#e7b343]/50 bg-[#FEF6E1] px-5 py-3.5 shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <span
                  data-testid="admin-demo-badge"
                  className="inline-flex items-center rounded-full bg-[#6c1d45] px-3 py-1 text-xs font-extrabold tracking-wide text-[#f2c966]"
                >
                  Demo Data Active
                </span>
                <p className="text-xs font-semibold text-slate-800 sm:text-sm">
                  Seeded dataset loaded: 3 routes, 15 stops, 3 buses — {COLLEGE_NAME}.
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetDemo}
                className="inline-flex items-center gap-2 rounded-2xl bg-slate-950 px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#f2c966]" aria-hidden="true" />
                Reset Demo Data
              </button>
            </div>
          )}

          {/* Accessible Section Tabs */}
          <div
            role="tablist"
            aria-label="Transport admin sections"
            className="flex items-center gap-1.5 overflow-x-auto rounded-[22px] border border-slate-200 bg-white p-1.5 shadow-sm"
          >
            {ADMIN_TABS.map((tab, index) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`admin-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`admin-panel-${tab.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, index)}
                  className={
                    isSelected
                      ? 'inline-flex shrink-0 items-center gap-2 rounded-2xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors sm:text-sm'
                      : 'inline-flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 sm:text-sm'
                  }
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${isSelected ? 'text-[#f2c966]' : 'text-slate-400'}`}
                  />
                  <span>{tab.label}</span>
                  {tab.id === 'notices' && state.notices.length > 0 && (
                    <span
                      className={
                        isSelected
                          ? 'rounded-full bg-[#6c1d45] px-2 py-0.5 text-[11px] font-extrabold text-[#f2c966] tabular-eta'
                          : 'rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-extrabold text-slate-700 tabular-eta'
                      }
                    >
                      {state.notices.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <PageTransition key={activeTab} transitionKey={activeTab}>
          <div
            id={`admin-panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`admin-tab-${activeTab}`}
          >
            {activeTab === 'fleet' && (
              <FleetLiveSection
                buses={state.buses}
                routes={state.routes}
                drivers={state.drivers}
                trips={state.trips}
                noticesCount={state.notices.length}
                isDemo={hasDemoData}
                onAdvanceDemoBus={handleAdvanceDemoBus}
              />
            )}

            {activeTab === 'routes' && (
              <RoutesStopsSection
                routes={state.routes}
                trips={state.trips}
                busCodeById={busCodeById}
                onUpsertRoute={handleUpsertRoute}
              />
            )}

            {activeTab === 'notices' && (
              <NoticesSection
                routes={state.routes}
                notices={state.notices}
                onBroadcastNotice={handleBroadcastNotice}
                onDeleteNotice={handleDeleteNotice}
              />
            )}

            {activeTab === 'assignments' && (
              <FleetAssignmentsSection
                routes={state.routes}
                buses={state.buses}
                drivers={state.drivers}
                onAssignBusAndDriver={handleAssignBusAndDriver}
                onUpdateRouteDeparture={handleUpdateRouteDeparture}
              />
            )}

            {activeTab === 'reports' && (
              <ReportsSection
                analytics={state.analytics}
                routes={state.routes}
                trips={state.trips}
                isDemo={hasDemoData}
              />
            )}
          </div>
        </PageTransition>
      </main>

      <AppFooter
        collegeName={COLLEGE_NAME}
        privacyHref="/privacy"
        transportContact={`${TRANSPORT_EMAIL} · ${TRANSPORT_PHONE}`}
      />

      {/* Mobile Sticky Bottom Tab Bar (zero dead anchor links) */}
      <nav
        aria-label="Mobile admin navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-2 py-2 backdrop-blur-xl md:hidden"
      >
        <div className="grid grid-cols-5 gap-1">
          {ADMIN_TABS.map((tab) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={isSelected ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={
                  isSelected
                    ? 'flex flex-col items-center justify-center gap-1 rounded-xl bg-slate-950 py-2 text-[11px] font-bold text-white'
                    : 'flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-bold text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                }
              >
                <Icon
                  className={`h-4 w-4 ${isSelected ? 'text-[#f2c966]' : 'text-slate-400'}`}
                />
                <span>{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default AdminPortal;
