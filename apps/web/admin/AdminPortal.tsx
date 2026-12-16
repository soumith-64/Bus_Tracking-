'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BarChart3,
  Bus as BusIcon,
  MapPin,
  Megaphone,
  Radio,
  RotateCcw,
  Users,
} from 'lucide-react';
import type { BusRoute, NoticeSeverity } from '@bus-track/shared';
import {
  AppFooter,
  BottomNav,
  BusRoadLoader,
  Button,
  PageTransition,
  ThemeToggle,
  type NavItem,
} from '@bus-track/ui';
import { useBusData } from '@/lib/busDataContext';
import { FleetAssignmentsSection } from './FleetAssignmentsSection';
import { FleetLiveSection } from './FleetLiveSection';
import { NoticesSection } from './NoticesSection';
import { ReportsSection } from './ReportsSection';
import { RoutesStopsSection } from './RoutesStopsSection';
import type { AdminTabId } from './types';

const COLLEGE_NAME =
  process.env.NEXT_PUBLIC_COLLEGE_NAME || 'Anna Engineering College, Chennai';
const TRANSPORT_EMAIL =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_EMAIL || 'transport@annaeng.edu.in';
const TRANSPORT_PHONE =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_PHONE || '+91 44 2235 8400';

interface AdminTabDef {
  id: AdminTabId;
  label: string;
  shortLabel: string;
  icon: NavItem['icon'];
}

const ADMIN_TABS: AdminTabDef[] = [
  { id: 'fleet', label: 'Fleet Live', shortLabel: 'Fleet', icon: Radio },
  { id: 'routes', label: 'Routes & Stops', shortLabel: 'Routes', icon: MapPin },
  { id: 'notices', label: 'Notices', shortLabel: 'Notices', icon: Megaphone },
  { id: 'assignments', label: 'Buses & Drivers', shortLabel: 'Buses', icon: Users },
  { id: 'reports', label: 'Reports', shortLabel: 'Reports', icon: BarChart3 },
];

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

  const busCodeById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const b of state.buses) {
      map[b.id] = b.code;
    }
    return map;
  }, [state.buses]);

  const mobileNavItems = useMemo<NavItem[]>(
    () =>
      ADMIN_TABS.map((tab) => ({
        id: tab.id,
        label: tab.shortLabel,
        href: `#admin-${tab.id}`,
        icon: tab.icon,
        badgeCount: tab.id === 'notices' ? state.notices.length : undefined,
      })),
    [state.notices.length]
  );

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
      <div className="flex min-h-screen flex-col items-center justify-center bg-warm-grey dark:bg-asphalt-deep">
        <BusRoadLoader size="lg" label="Loading Transport Operations..." />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-warm-grey pb-20 md:pb-0 dark:bg-asphalt-deep">
      {/* Top Operations Bar */}
      <header className="border-b border-border-warm bg-surface dark:border-[#3A3F47] dark:bg-asphalt">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-charcoal text-amber-bus">
              <BusIcon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-base font-bold leading-tight text-charcoal sm:text-lg dark:text-road-white">
                Transport Office Admin
              </h1>
              <p className="text-xs text-ink-muted dark:text-[#A6ADB6]">
                Smart College Bus Tracking · {COLLEGE_NAME}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="inline-flex h-10 items-center gap-1.5 rounded-control border border-border-warm bg-surface px-3 text-xs font-semibold text-charcoal transition-colors hover:bg-warm-grey dark:border-[#3A3F47] dark:bg-asphalt-deep dark:text-road-white dark:hover:bg-[#323740]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Portals</span>
            </Link>
            <ThemeToggle />
          </div>
        </div>

        {/* Prominent Demo Data Active Banner */}
        {hasDemoData && (
          <div className="border-t border-charcoal/15 bg-amber-bus-soft dark:border-amber-bus/30 dark:bg-[#2B2413]">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  data-testid="admin-demo-badge"
                  className="inline-flex items-center rounded-full border border-charcoal bg-amber-bus px-2.5 py-0.5 font-display text-xs font-bold text-charcoal"
                >
                  Demo Data Active
                </span>
                <p className="text-xs font-medium text-charcoal dark:text-road-white">
                  Seeded dataset loaded: 3 routes, 15 stops, 3 buses — {COLLEGE_NAME}.
                </p>
              </div>
              <Button
                variant="charcoal"
                size="sm"
                leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={handleResetDemo}
              >
                Reset Demo Data
              </Button>
            </div>
          </div>
        )}

        {/* Accessible Section Tabs */}
        <div className="border-t border-border-warm bg-surface dark:border-[#3A3F47] dark:bg-asphalt">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div
              role="tablist"
              aria-label="Transport admin sections"
              className="flex items-center gap-1 overflow-x-auto py-2"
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
                    className={`inline-flex shrink-0 items-center gap-2 rounded-control border px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                      isSelected
                        ? 'border-charcoal bg-charcoal text-amber-bus dark:border-amber-bus dark:bg-amber-bus dark:text-charcoal'
                        : 'border-transparent bg-transparent text-ink-muted hover:bg-warm-grey hover:text-charcoal dark:text-[#A6ADB6] dark:hover:bg-asphalt-deep dark:hover:text-road-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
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

      {/* One-handed Mobile Bottom Navigation */}
      <BottomNav
        variant="bottom-only"
        className="md:hidden"
        items={mobileNavItems}
        activeId={activeTab}
        ariaLabel="Mobile admin navigation"
        onNavigate={(item) => setActiveTab(item.id as AdminTabId)}
      />
    </div>
  );
}

export default AdminPortal;
