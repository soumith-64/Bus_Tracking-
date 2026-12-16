'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Bell,
  BellRing,
  Bus,
  Check,
  Clock,
  Copy,
  Gauge,
  KeyRound,
  Map as MapIcon,
  MapPin,
  Navigation,
  RefreshCw,
  Share2,
  User,
  WifiOff,
} from 'lucide-react';
import {
  AnimatedEtaNumber,
  AppFooter,
  ArrivedDoorAnimation,
  BottomNav,
  BusLiveMap,
  BusRoadLoader,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DelayBanner,
  EmptyGateState,
  PageTransition,
  PrivacyNoteBanner,
  PullToRefreshBus,
  StatusBadge,
  StatusRoadProgress,
  StopTimeline,
  ThemeToggle,
  TurnSignalToggle,
  type MapStopPoint,
  type NavItem,
} from '@bus-track/ui';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  deriveStudentStatus,
  type NotificationPreferences,
} from '@bus-track/shared';
import { useBusData } from '@/lib/busDataContext';
import {
  buildBusMarker,
  buildCoveredPath,
  buildMapStops,
  buildTimelineStops,
  COLLEGE_NAME,
  DEMO_INVITE_CODE,
  formatClockTime,
  formatShortTime,
  getHeadlineStatusText,
  getRouteDisplayName,
  getRouteOptionLabel,
  mapTripToBadge,
  resolveActiveBanner,
  resolveDisplayEta,
  TRANSPORT_CONTACT,
} from './routeFormatting';

type StudentSectionId = 'status' | 'map' | 'alerts' | 'share';

export function StudentPortal() {
  const {
    state,
    store,
    ready,
    currentUser,
    signInAsRole,
    pushToast,
    requestNotificationPermission,
  } = useBusData();

  const [activeTab, setActiveTab] = useState<StudentSectionId>('status');
  const [followBus, setFollowBus] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [pushPermission, setPushPermission] = useState<
    NotificationPermission | 'unsupported'
  >('default');
  const [lastManualRefresh, setLastManualRefresh] = useState<number | null>(null);

  const prevDelayMinutesRef = useRef<number | null>(null);
  const prevReachedCollegeRef = useRef<boolean | null>(null);

  // Ensure demo student role session is set cleanly when landing on /student
  useEffect(() => {
    if (ready && !currentUser) {
      signInAsRole('student');
    }
  }, [ready, currentUser, signInAsRole]);

  // Track online/offline status & browser notification permission
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(window.navigator.onLine);

    if ('Notification' in window) {
      setPushPermission(window.Notification.permission);
    } else {
      setPushPermission('unsupported');
    }

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const studentProfile = useMemo(() => {
    if (currentUser?.role === 'student') {
      return currentUser;
    }
    return state.users.find((u) => u.role === 'student') ?? null;
  }, [currentUser, state.users]);

  const activeRoutes = useMemo(
    () => state.routes.filter((r) => r.active),
    [state.routes]
  );

  const selectedRoute = useMemo(() => {
    if (activeRoutes.length === 0) return null;
    const byPref = activeRoutes.find((r) => r.id === studentProfile?.routeId);
    return byPref ?? activeRoutes[0] ?? null;
  }, [activeRoutes, studentProfile?.routeId]);

  const selectedStopId = useMemo(() => {
    if (!selectedRoute || selectedRoute.stops.length === 0) return '';
    const exists = selectedRoute.stops.some(
      (s) => s.stopId === studentProfile?.stopId
    );
    if (exists && studentProfile?.stopId) {
      return studentProfile.stopId;
    }
    const preferredIdx = Math.min(3, Math.max(0, selectedRoute.stops.length - 2));
    return selectedRoute.stops[preferredIdx]?.stopId ?? selectedRoute.stops[0]?.stopId ?? '';
  }, [selectedRoute, studentProfile?.stopId]);

  const selectedStop = useMemo(
    () => selectedRoute?.stops.find((s) => s.stopId === selectedStopId) ?? null,
    [selectedRoute, selectedStopId]
  );

  const notifications: NotificationPreferences = useMemo(
    () => studentProfile?.notifications ?? DEFAULT_NOTIFICATION_PREFERENCES,
    [studentProfile?.notifications]
  );

  const activeTrip = useMemo(() => {
    if (!selectedRoute) return null;
    return state.trips.find((t) => t.routeId === selectedRoute.id) ?? null;
  }, [selectedRoute, state.trips]);

  const assignedBus = useMemo(() => {
    if (!selectedRoute) return null;
    const busId = activeTrip?.busId ?? selectedRoute.assignedBusId;
    return state.buses.find((b) => b.id === busId) ?? null;
  }, [selectedRoute, activeTrip?.busId, state.buses]);

  const assignedDriver = useMemo(() => {
    if (!selectedRoute) return null;
    const driverId = activeTrip?.driverId ?? selectedRoute.assignedDriverId;
    return state.drivers.find((d) => d.id === driverId) ?? null;
  }, [selectedRoute, activeTrip?.driverId, state.drivers]);

  const routeNotices = useMemo(() => {
    if (!selectedRoute) return [];
    const now = Date.now();
    return state.notices.filter(
      (n) =>
        (n.routeId === null || n.routeId === selectedRoute.id) &&
        (n.expiresAt == null || n.expiresAt > now)
    );
  }, [selectedRoute, state.notices]);

  const routeNotifications = useMemo(() => {
    if (!selectedRoute) return [];
    return state.notifications
      .filter((n) => n.routeId === selectedRoute.id || n.routeId === 'all')
      .slice(0, 6);
  }, [selectedRoute, state.notifications]);

  const activeParentLink = useMemo(() => {
    if (!studentProfile) return null;
    return (
      state.parentLinks.find(
        (l) => l.studentUid === studentProfile.uid && l.active
      ) ?? null
    );
  }, [state.parentLinks, studentProfile]);

  const displayedInviteCode =
    activeParentLink?.code ?? studentProfile?.parentInviteCode ?? DEMO_INVITE_CODE;

  // Trigger in-app toast when driver reports a new delay or reaches college
  useEffect(() => {
    if (!activeTrip || !selectedRoute) return;
    const currentDelay = activeTrip.activeDelayMinutes;
    const currentReached = activeTrip.reachedCollege;

    if (
      prevDelayMinutesRef.current !== null &&
      currentDelay >= 10 &&
      prevDelayMinutesRef.current < 10 &&
      notifications.delayOver10m
    ) {
      pushToast({
        title: `${getRouteDisplayName(selectedRoute)} delayed by ${currentDelay} min`,
        body:
          activeTrip.activeDelayNote ||
          `Delay reported (${activeTrip.activeDelayReason ?? 'route'}). Stop ETAs updated.`,
        severity: activeTrip.activeDelayReason === 'breakdown' ? 'alert' : 'delay',
      });
    }

    if (
      prevReachedCollegeRef.current !== null &&
      currentReached &&
      !prevReachedCollegeRef.current &&
      notifications.reachedCollege
    ) {
      pushToast({
        title: `${assignedBus?.code ?? 'College Bus'} reached campus`,
        body: `${getRouteDisplayName(selectedRoute)} arrived at Anna Engineering College.`,
        severity: 'info',
      });
    }

    prevDelayMinutesRef.current = currentDelay;
    prevReachedCollegeRef.current = currentReached;
  }, [
    activeTrip,
    selectedRoute,
    assignedBus?.code,
    notifications.delayOver10m,
    notifications.reachedCollege,
    pushToast,
  ]);

  const persistPreferences = useCallback(
    (next: {
      routeId?: string;
      stopId?: string;
      notifications?: NotificationPreferences;
    }) => {
      if (!studentProfile || !selectedRoute) return;
      const targetRouteId = next.routeId ?? selectedRoute.id;
      const targetRoute =
        state.routes.find((r) => r.id === targetRouteId) ?? selectedRoute;
      const validStop = targetRoute.stops.some((s) => s.stopId === next.stopId)
        ? (next.stopId as string)
        : targetRoute.stops.some((s) => s.stopId === selectedStopId)
          ? selectedStopId
          : (targetRoute.stops[0]?.stopId ?? selectedStopId);

      store.updateStudentPreferences(studentProfile.uid, {
        routeId: targetRouteId,
        stopId: validStop,
        notifications: next.notifications ?? notifications,
        locale: studentProfile.locale,
      });
    },
    [studentProfile, selectedRoute, selectedStopId, notifications, state.routes, store]
  );

  const handleRouteChange = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
      const nextRouteId = event.target.value;
      const nextRoute = state.routes.find((r) => r.id === nextRouteId);
      if (!nextRoute) return;

      const tripForRoute = state.trips.find((t) => t.routeId === nextRouteId);
      const upcomingStop = tripForRoute?.stopEtas.find((s) => !s.passed);
      const defaultStopId =
        upcomingStop?.stopId ??
        nextRoute.stops[Math.min(2, Math.max(0, nextRoute.stops.length - 1))]?.stopId ??
        nextRoute.stops[0]?.stopId ??
        '';

      persistPreferences({ routeId: nextRouteId, stopId: defaultStopId });
    },
    [state.routes, state.trips, persistPreferences]
  );

  const handleStopChange = useCallback(
    (nextStopId: string) => {
      persistPreferences({ stopId: nextStopId });
    },
    [persistPreferences]
  );

  const handleMapStopClick = useCallback(
    (stop: MapStopPoint) => {
      handleStopChange(stop.id);
      pushToast({
        title: 'Boarding stop updated',
        body: `Your boarding stop is now ${stop.name}.`,
        severity: 'info',
      });
    },
    [handleStopChange, pushToast]
  );

  const handleToggleAlert = useCallback(
    (key: keyof Pick<NotificationPreferences, 'tripStarted' | 'approaching10m' | 'delayOver10m' | 'routeChange'>, value: boolean) => {
      const nextPrefs: NotificationPreferences = {
        ...notifications,
        [key]: value,
      };
      persistPreferences({ notifications: nextPrefs });
    },
    [notifications, persistPreferences]
  );

  const handleEnablePush = useCallback(async () => {
    const result = await requestNotificationPermission();
    setPushPermission(result);
    if (result === 'granted') {
      pushToast({
        title: 'Browser push alerts enabled',
        body: 'You will receive alerts when your bus starts, approaches, or is delayed.',
        severity: 'info',
      });
    } else if (result === 'denied') {
      pushToast({
        title: 'Browser notifications blocked',
        body: 'Enable notifications in browser site settings to receive background push alerts.',
        severity: 'delay',
      });
    } else {
      pushToast({
        title: 'In-app alerts active',
        body: 'Browser push is not supported on this device; live alerts appear inside the app.',
        severity: 'info',
      });
    }
  }, [requestNotificationPermission, pushToast]);

  const handleGenerateParentCode = useCallback(() => {
    if (!studentProfile || !selectedRoute || !selectedStopId) return;
    const link = store.generateParentCode(
      studentProfile.uid,
      selectedRoute.id,
      selectedStopId
    );
    setCopiedCode(false);
    setCopiedLink(false);
    pushToast({
      title: 'New parent invite code ready',
      body: `Share code ${link.code} with your parent for read-only tracking of ${getRouteDisplayName(selectedRoute)}.`,
      severity: 'info',
    });
  }, [studentProfile, selectedRoute, selectedStopId, store, pushToast]);

  const handleCopyCode = useCallback(async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(displayedInviteCode);
      }
      setCopiedCode(true);
      pushToast({
        title: 'Invite code copied',
        body: `Code ${displayedInviteCode} copied to clipboard.`,
        severity: 'info',
      });
      setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      pushToast({
        title: `Invite code: ${displayedInviteCode}`,
        body: 'Copy the 6-character code above and send it to your parent.',
        severity: 'info',
      });
    }
  }, [displayedInviteCode, pushToast]);

  const handleCopyShareLink = useCallback(async () => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : '';
    const url = `${origin}/parent?code=${encodeURIComponent(displayedInviteCode)}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
      }
      setCopiedLink(true);
      pushToast({
        title: 'Parent tracking link copied',
        body: `Direct link for code ${displayedInviteCode} copied.`,
        severity: 'info',
      });
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      pushToast({
        title: 'Share link ready',
        body: url,
        severity: 'info',
      });
    }
  }, [displayedInviteCode, pushToast]);

  const handleRefresh = useCallback(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 350));
    setLastManualRefresh(Date.now());
  }, []);

  const handleNavigateSection = useCallback((item: NavItem) => {
    const id = item.id as StudentSectionId;
    setActiveTab(id);
    if (typeof document !== 'undefined') {
      const target = document.getElementById(`student-${id}`);
      if (target) {
        const prefersReduced = window.matchMedia(
          '(prefers-reduced-motion: reduce)'
        ).matches;
        target.scrollIntoView({
          behavior: prefersReduced ? 'auto' : 'smooth',
          block: 'start',
        });
      }
    }
  }, []);

  const navItems: NavItem[] = useMemo(() => {
    const alertBadgeCount =
      (activeTrip && activeTrip.activeDelayMinutes > 0 ? 1 : 0) +
      routeNotices.filter((n) => n.severity !== 'info').length;

    return [
      { id: 'status', label: 'Status', href: '#student-status', icon: Bus },
      { id: 'map', label: 'Map', href: '#student-map', icon: MapIcon },
      {
        id: 'alerts',
        label: 'Alerts',
        href: '#student-alerts',
        icon: Bell,
        badgeCount: alertBadgeCount > 0 ? alertBadgeCount : undefined,
      },
      { id: 'share', label: 'Parent Share', href: '#student-share', icon: Share2 },
    ];
  }, [activeTrip, routeNotices]);

  if (!ready || !selectedRoute) {
    return (
      <BusRoadLoader
        size="fullscreen"
        label="Loading live bus status..."
      />
    );
  }

  const statusSummary = deriveStudentStatus({
    trip: activeTrip,
    route: selectedRoute,
    stopId: selectedStopId,
  });

  const badge = mapTripToBadge(activeTrip, statusSummary);
  const headlineStatus = getHeadlineStatusText(activeTrip, statusSummary);
  const displayEta = resolveDisplayEta(activeTrip, selectedRoute, selectedStopId);
  const activeBanner = resolveActiveBanner(activeTrip, routeNotices);
  const timelineStops = buildTimelineStops(selectedRoute, activeTrip, selectedStopId);
  const mapStops = buildMapStops(selectedRoute, activeTrip, selectedStopId);
  const coveredPath = buildCoveredPath(selectedRoute, activeTrip);
  const busMarker = buildBusMarker(activeTrip, assignedBus?.code);

  const isTripRunning =
    activeTrip !== null &&
    activeTrip.status !== 'scheduled' &&
    activeTrip.status !== 'ended';
  const isArrived =
    activeTrip !== null &&
    (activeTrip.status === 'arrived' || activeTrip.reachedCollege);

  const completedStopsCount =
    isTripRunning && activeTrip
      ? isArrived
        ? selectedRoute.stops.length
        : Math.max(0, activeTrip.lastPassedStopIndex + 1)
      : 0;

  const nextStopName =
    isTripRunning && activeTrip && !isArrived
      ? selectedRoute.stops[activeTrip.nextStopIndex]?.name
      : undefined;

  const lastUpdatedTs = Math.max(
    activeTrip?.updatedAt ?? 0,
    lastManualRefresh ?? 0,
    state.updatedAt
  );

  const sidebarHeader = (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-charcoal text-amber-bus">
        <Bus className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="truncate font-display text-sm font-bold text-charcoal dark:text-road-white">
          Student Portal
        </p>
        <p className="truncate text-xs text-ink-muted dark:text-[#A6ADB6]">
          {studentProfile?.name ?? 'Student Rider'}
        </p>
      </div>
    </div>
  );

  const sidebarFooter = (
    <div className="space-y-3">
      <Link
        href="/"
        className="flex items-center gap-2 rounded-control border border-border-warm px-3 py-2 text-xs font-medium text-charcoal transition-colors hover:bg-warm-grey dark:border-[#3A3F47] dark:text-road-white dark:hover:bg-asphalt"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>All Portals</span>
      </Link>
      <ThemeToggle showLabel className="w-full justify-start" />
    </div>
  );

  return (
    <div className="flex min-h-screen bg-warm-grey text-charcoal dark:bg-asphalt-deep dark:text-road-white">
      <BottomNav
        items={navItems}
        activeId={activeTab}
        onNavigate={handleNavigateSection}
        variant="responsive"
        headerSlot={sidebarHeader}
        footerSlot={sidebarFooter}
        ariaLabel="Student portal navigation"
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 border-b border-border-warm bg-surface dark:border-[#3A3F47] dark:bg-asphalt">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <Link
                href="/"
                aria-label="Back to home portals"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-border-warm bg-warm-grey text-charcoal transition-colors hover:border-amber-bus md:hidden dark:border-[#3A3F47] dark:bg-asphalt-deep dark:text-amber-bus"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>
              <div className="min-w-0">
                <h1 className="truncate font-display text-base font-bold leading-tight text-charcoal sm:text-lg dark:text-road-white">
                  Smart College Bus Tracking
                </h1>
                <p className="truncate text-xs text-ink-muted dark:text-[#C9C5BC]">
                  {getRouteDisplayName(selectedRoute)} · {assignedBus?.code ?? 'Bus'}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {!isOnline && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 rounded-full border border-status-delayed/30 bg-[#FDF0EA] px-2.5 py-1 text-xs font-semibold text-status-delayed dark:bg-[#362016] dark:text-[#FDBA74]"
                >
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Offline</span>
                </span>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleRefresh()}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                aria-label="Refresh bus status"
              >
                <span className="hidden sm:inline">Refresh</span>
              </Button>
              <div className="md:hidden">
                <ThemeToggle />
              </div>
            </div>
          </div>
        </header>

        {/* Main scrollable region wrapped in PullToRefreshBus */}
        <PullToRefreshBus
          onRefresh={handleRefresh}
          refreshingLabel="Updating bus location..."
          className="flex-1"
        >
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-5 sm:px-6 md:pb-10">
            <PageTransition transitionKey="student-portal">
              {/* Offline Banner */}
              {!isOnline && (
                <div
                  role="status"
                  className="mb-4 flex items-center gap-2.5 rounded-card border border-status-delayed bg-[#FDF0EA] px-4 py-3 text-sm text-charcoal dark:bg-[#362016] dark:text-road-white"
                >
                  <WifiOff
                    className="h-4 w-4 shrink-0 text-status-delayed dark:text-[#FDBA74]"
                    aria-hidden="true"
                  />
                  <span>
                    You are offline — showing the last known bus position and scheduled stop times.
                  </span>
                </div>
              )}

              {/* Route & Boarding Stop Picker */}
              <section
                aria-label="Route and boarding stop selection"
                className="mb-5 rounded-card border border-border-warm bg-surface p-4 dark:border-[#3A3F47] dark:bg-asphalt"
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="student-route-select"
                      className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#C9C5BC]"
                    >
                      Bus Route
                    </label>
                    <select
                      id="student-route-select"
                      data-testid="route-select"
                      value={selectedRoute.id}
                      onChange={handleRouteChange}
                      className="h-11 w-full rounded-control border border-border-warm bg-warm-grey px-3 text-sm font-semibold text-charcoal focus:border-amber-bus focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt-deep dark:text-road-white"
                    >
                      {activeRoutes.map((route) => (
                        <option key={route.id} value={route.id}>
                          {getRouteOptionLabel(route)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="student-stop-select"
                      className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#C9C5BC]"
                    >
                      Boarding Stop
                    </label>
                    <select
                      id="student-stop-select"
                      data-testid="stop-select"
                      value={selectedStopId}
                      onChange={(e) => handleStopChange(e.target.value)}
                      className="h-11 w-full rounded-control border border-border-warm bg-warm-grey px-3 text-sm font-semibold text-charcoal focus:border-amber-bus focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt-deep dark:text-road-white"
                    >
                      {selectedRoute.stops.map((stop) => (
                        <option key={stop.stopId} value={stop.stopId}>
                          {stop.name} ({stop.scheduledTime})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              {/* Active Delay / Route Notice Banner */}
              {activeBanner && (
                <div data-testid="delay-banner" className="mb-5">
                  <DelayBanner
                    visible={true}
                    severity={activeBanner.severity}
                    title={activeBanner.title}
                    message={activeBanner.message}
                    delayMinutes={activeBanner.delayMinutes}
                    updatedAt={activeBanner.updatedAt}
                  />
                </div>
              )}

              {/* Responsive Desktop Split Layout / Mobile One-Handed Stack */}
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Primary Column: Big Status Card + Stop Timeline */}
                <div className="space-y-6 lg:col-span-7">
                  {/* BIG STATUS CARD — Largest visual element on screen */}
                  <section
                    id="student-status"
                    role="region"
                    aria-label="Bus Status"
                    data-testid="status-card"
                    className="scroll-mt-20 rounded-card border border-border-warm bg-surface p-5 sm:p-6 dark:border-[#3A3F47] dark:bg-asphalt"
                  >
                    {/* Header pill row */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-control bg-charcoal px-2.5 py-1 font-display text-xs font-bold tracking-wide text-amber-bus">
                          <Bus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{selectedRoute.code}</span>
                        </span>
                        <span className="text-sm font-semibold text-charcoal dark:text-road-white">
                          {getRouteDisplayName(selectedRoute)}
                        </span>
                        {assignedBus && (
                          <span className="text-xs font-medium text-ink-muted dark:text-[#C9C5BC]">
                            · {assignedBus.code} ({assignedBus.registrationNumber})
                          </span>
                        )}
                      </div>

                      <StatusBadge
                        status={badge.status}
                        label={badge.label}
                        pulse={badge.isLive}
                        size="md"
                      />
                    </div>

                    {/* Hero Status & ETA Block */}
                    <div className="mt-5 flex flex-col justify-between gap-4 border-b border-border-warm pb-5 sm:flex-row sm:items-end dark:border-[#3A3F47]">
                      <div className="min-w-0 space-y-1.5">
                        <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#C9C5BC]">
                          Current Bus Status
                        </p>
                        <h2 className="font-display text-3xl font-bold tracking-tight text-charcoal sm:text-4xl dark:text-road-white">
                          {headlineStatus}
                        </h2>
                        <p className="text-sm text-ink-muted dark:text-[#C9C5BC]">
                          {displayEta.caption}
                        </p>
                      </div>

                      <div className="shrink-0 sm:text-right">
                        <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#C9C5BC]">
                          Arrival ETA
                        </p>
                        <div data-testid="eta-minutes" className="mt-1">
                          <AnimatedEtaNumber
                            minutes={displayEta.minutes}
                            unit="min"
                            arrivingLabel={displayEta.arrivingLabel}
                            unavailableLabel="--"
                            size="hero"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Road Progress / Arrived Door / Empty Gate State */}
                    <div className="mt-5">
                      {!isTripRunning ? (
                        <EmptyGateState
                          title={
                            activeTrip?.status === 'ended'
                              ? 'Today’s trip has ended'
                              : 'No trip running right now'
                          }
                          description={`Next scheduled departure for ${getRouteDisplayName(selectedRoute)} is at ${selectedRoute.startTime}. Live GPS tracking starts automatically when the driver begins the trip.`}
                        />
                      ) : isArrived ? (
                        <ArrivedDoorAnimation
                          arrived={true}
                          stopName="Anna Engineering College Main Gate"
                          busNumber={assignedBus?.code}
                        />
                      ) : (
                        <StatusRoadProgress
                          progress={statusSummary.progressPercent / 100}
                          completedStops={completedStopsCount}
                          totalStops={selectedRoute.stops.length}
                          nextStopName={nextStopName}
                          destinationName="Anna Engineering College"
                          status={badge.status}
                        />
                      )}
                    </div>

                    {/* Operational Telemetry Strip */}
                    <div className="mt-5 grid grid-cols-2 gap-3 border-t border-border-warm pt-4 text-xs sm:grid-cols-3 dark:border-[#3A3F47]">
                      <div className="flex items-center gap-2 text-ink-muted dark:text-[#C9C5BC]">
                        <MapPin className="h-4 w-4 shrink-0 text-amber-bus" aria-hidden="true" />
                        <div className="min-w-0">
                          <span className="block text-[11px] uppercase tracking-wider">
                            Your stop
                          </span>
                          <span className="block truncate font-semibold text-charcoal dark:text-road-white">
                            {selectedStop?.name ?? 'Select stop'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 text-ink-muted dark:text-[#C9C5BC]">
                        <Gauge className="h-4 w-4 shrink-0 text-amber-bus" aria-hidden="true" />
                        <div className="min-w-0">
                          <span className="block text-[11px] uppercase tracking-wider">
                            Bus speed
                          </span>
                          <span className="block truncate font-semibold tabular-eta text-charcoal dark:text-road-white">
                            {isTripRunning && activeTrip?.currentLocation
                              ? `${Math.round(activeTrip.currentLocation.speedKmh)} km/h`
                              : 'Parked'}
                          </span>
                        </div>
                      </div>

                      <div className="col-span-2 flex items-center gap-2 text-ink-muted sm:col-span-1 dark:text-[#C9C5BC]">
                        <User className="h-4 w-4 shrink-0 text-amber-bus" aria-hidden="true" />
                        <div className="min-w-0">
                          <span className="block text-[11px] uppercase tracking-wider">
                            Driver
                          </span>
                          <span className="block truncate font-semibold text-charcoal dark:text-road-white">
                            {assignedDriver?.name ?? 'Assigned Driver'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* STOP TIMELINE */}
                  <Card>
                    <CardHeader>
                      <div>
                        <CardTitle>Route Stop Timeline</CardTitle>
                        <p className="mt-0.5 text-xs text-ink-muted dark:text-[#C9C5BC]">
                          {selectedRoute.stops.length} stops · Tap any stop to set it as your boarding stop
                        </p>
                      </div>
                      <span className="rounded-control bg-warm-grey px-2.5 py-1 text-xs font-semibold tabular-eta text-charcoal dark:bg-asphalt-deep dark:text-road-white">
                        {selectedRoute.totalDistanceKm.toFixed(1)} km
                      </span>
                    </CardHeader>
                    <CardContent>
                      <div data-testid="stop-timeline">
                        <StopTimeline
                          stops={timelineStops}
                          orientation="vertical"
                          onSelectStop={handleStopChange}
                        />
                      </div>
                    </CardContent>
                  </Card>
                </div>

                {/* Secondary Column: Live Map + Alerts + Parent Share */}
                <div className="space-y-6 lg:col-span-5">
                  {/* LIVE ROUTE MAP */}
                  <section id="student-map" className="scroll-mt-20">
                    <Card padding="none" className="overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-warm px-4 py-3 dark:border-[#3A3F47]">
                        <div>
                          <h2 className="font-display text-base font-bold text-charcoal dark:text-road-white">
                            Live Route Map
                          </h2>
                          <p
                            data-testid="last-updated"
                            className="mt-0.5 flex items-center gap-1 text-xs tabular-eta text-ink-muted dark:text-[#C9C5BC]"
                          >
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            <span>Updated {formatClockTime(lastUpdatedTs)}</span>
                          </p>
                        </div>

                        <Button
                          variant={followBus ? 'charcoal' : 'secondary'}
                          size="sm"
                          onClick={() => setFollowBus((prev) => !prev)}
                          leftIcon={<Navigation className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                          {followBus ? 'Following Bus' : 'Follow Bus'}
                        </Button>
                      </div>

                      <div className="p-3">
                        <div
                          data-testid="live-map"
                          data-bus-lat={busMarker ? busMarker.lat.toFixed(6) : ''}
                          data-bus-lng={busMarker ? busMarker.lng.toFixed(6) : ''}
                          data-step-index={
                            activeTrip ? String(activeTrip.lastPassedStopIndex) : '-1'
                          }
                          role="region"
                          aria-label="Live bus route map"
                        >
                          <BusLiveMap
                            stops={mapStops}
                            routePath={selectedRoute.polyline}
                            coveredPath={coveredPath}
                            bus={busMarker}
                            userStopId={selectedStopId}
                            selectedStopId={selectedStopId}
                            onStopClick={handleMapStopClick}
                            followBus={followBus}
                            heightClassName="h-[340px] sm:h-[380px]"
                            ariaLabel="Interactive bus route canvas"
                          />
                        </div>
                      </div>
                    </Card>
                  </section>

                  {/* ALERTS PANEL */}
                  <section id="student-alerts" className="scroll-mt-20">
                    <Card>
                      <CardHeader>
                        <div>
                          <CardTitle>Bus Alerts</CardTitle>
                          <p className="mt-0.5 text-xs text-ink-muted dark:text-[#C9C5BC]">
                            Only meaningful updates — no spam notifications.
                          </p>
                        </div>
                        <BellRing
                          className="h-5 w-5 shrink-0 text-amber-bus"
                          aria-hidden="true"
                        />
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <TurnSignalToggle
                          label="Bus started"
                          description="Alert when your bus leaves the first stop."
                          checked={notifications.tripStarted}
                          onChange={(val) => handleToggleAlert('tripStarted', val)}
                        />
                        <TurnSignalToggle
                          label="10 min from my stop"
                          description={`Alert when the bus is 10 min from ${selectedStop?.name ?? 'your stop'}.`}
                          checked={notifications.approaching10m}
                          onChange={(val) => handleToggleAlert('approaching10m', val)}
                        />
                        <TurnSignalToggle
                          label="Delay > 10 min"
                          description="Alert immediately if a traffic or weather delay exceeds 10 minutes."
                          checked={notifications.delayOver10m}
                          onChange={(val) => handleToggleAlert('delayOver10m', val)}
                        />
                        <TurnSignalToggle
                          label="Route change / breakdown"
                          description="Urgent transport office notices and breakdown alerts."
                          checked={notifications.routeChange}
                          onChange={(val) => handleToggleAlert('routeChange', val)}
                        />

                        <div className="pt-2">
                          <Button
                            variant={pushPermission === 'granted' ? 'secondary' : 'charcoal'}
                            size="md"
                            fullWidth
                            onClick={() => void handleEnablePush()}
                            leftIcon={<Bell className="h-4 w-4" aria-hidden="true" />}
                          >
                            {pushPermission === 'granted'
                              ? 'Web Push Notifications Enabled'
                              : pushPermission === 'denied'
                                ? 'Browser Notifications Blocked (Retry)'
                                : 'Enable Web Push Notifications'}
                          </Button>
                        </div>

                        {/* Recent Route Notices & Updates */}
                        {(routeNotices.length > 0 || routeNotifications.length > 0) && (
                          <div className="mt-4 border-t border-border-warm pt-4 dark:border-[#3A3F47]">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#C9C5BC]">
                              Recent Route Updates
                            </h3>
                            <ul className="mt-2.5 space-y-2">
                              {routeNotices.slice(0, 2).map((notice) => (
                                <li
                                  key={notice.id}
                                  className="rounded-control border border-border-warm bg-warm-grey px-3 py-2.5 text-xs dark:border-[#3A3F47] dark:bg-asphalt-deep"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-charcoal dark:text-road-white">
                                      {notice.title}
                                    </span>
                                    <span className="shrink-0 text-[11px] tabular-eta text-ink-muted dark:text-[#A6ADB6]">
                                      {formatShortTime(notice.createdAt)}
                                    </span>
                                  </div>
                                  <p className="mt-1 leading-relaxed text-ink-muted dark:text-[#C9C5BC]">
                                    {notice.message}
                                  </p>
                                </li>
                              ))}
                              {routeNotifications.slice(0, 2).map((entry) => (
                                <li
                                  key={entry.id}
                                  className="rounded-control border border-border-warm bg-surface px-3 py-2 text-xs dark:border-[#3A3F47] dark:bg-asphalt-deep"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-charcoal dark:text-road-white">
                                      {entry.title}
                                    </span>
                                    <span className="shrink-0 text-[11px] tabular-eta text-ink-muted dark:text-[#A6ADB6]">
                                      {formatShortTime(entry.sentAt)}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-ink-muted dark:text-[#C9C5BC]">
                                    {entry.body}
                                  </p>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </section>

                  {/* PARENT SHARE CARD */}
                  <section id="student-share" className="scroll-mt-20">
                    <Card>
                      <CardHeader>
                        <div>
                          <CardTitle>Parent Read-Only Share</CardTitle>
                          <p className="mt-0.5 text-xs text-ink-muted dark:text-[#C9C5BC]">
                            Parents enter this 6-character code at /parent — no college email needed.
                          </p>
                        </div>
                        <KeyRound
                          className="h-5 w-5 shrink-0 text-amber-bus"
                          aria-hidden="true"
                        />
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div className="flex items-center justify-between gap-3 rounded-control border border-border-warm bg-warm-grey px-4 py-3 dark:border-[#3A3F47] dark:bg-asphalt-deep">
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted dark:text-[#C9C5BC]">
                              Active Invite Code
                            </p>
                            <p
                              data-testid="parent-invite-code"
                              className="mt-0.5 font-display text-2xl font-bold tracking-[0.2em] text-charcoal tabular-eta dark:text-amber-bus"
                            >
                              {displayedInviteCode}
                            </p>
                          </div>

                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleCopyCode()}
                            leftIcon={
                              copiedCode ? (
                                <Check className="h-4 w-4 text-status-ontime" aria-hidden="true" />
                              ) : (
                                <Copy className="h-4 w-4" aria-hidden="true" />
                              )
                            }
                          >
                            {copiedCode ? 'Copied' : 'Copy'}
                          </Button>
                        </div>

                        <div className="flex flex-col gap-2 sm:flex-row">
                          <Button
                            variant="primary"
                            size="md"
                            fullWidth
                            data-testid="generate-parent-code"
                            onClick={handleGenerateParentCode}
                            leftIcon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
                          >
                            Generate Parent Invite Code
                          </Button>
                          <Button
                            variant="secondary"
                            size="md"
                            onClick={() => void handleCopyShareLink()}
                            leftIcon={
                              copiedLink ? (
                                <Check className="h-4 w-4 text-status-ontime" aria-hidden="true" />
                              ) : (
                                <Share2 className="h-4 w-4" aria-hidden="true" />
                              )
                            }
                            className="shrink-0"
                          >
                            {copiedLink ? 'Link Copied' : 'Copy Link'}
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  </section>
                </div>
              </div>

              {/* Privacy Note Banner */}
              <div className="mt-6">
                <PrivacyNoteBanner variant="compact" privacyHref="/privacy" />
              </div>
            </PageTransition>
          </main>
        </PullToRefreshBus>

        <AppFooter
          collegeName={COLLEGE_NAME}
          privacyHref="/privacy"
          transportContact={TRANSPORT_CONTACT}
          className="mb-16 md:mb-0"
        />
      </div>
    </div>
  );
}

export default StudentPortal;
