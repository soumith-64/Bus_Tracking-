'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Bell,
  BellRing,
  Bus,
  BusFront,
  Check,
  Clock,
  Copy,
  Gauge,
  KeyRound,
  Languages,
  Map as MapIcon,
  MapPin,
  Navigation,
  RefreshCw,
  Route,
  Share2,
  ShieldCheck,
  User,
  WifiOff,
} from 'lucide-react';
import {
  AppFooter,
  ArrivedDoorAnimation,
  Brand,
  BusLiveMap,
  BusRoadLoader,
  DelayBanner,
  EmptyGateState,
  StatusRoadProgress,
  StopTimeline,
  TurnSignalToggle,
  type MapStopPoint,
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

type StudentSectionId = 'status' | 'stops' | 'alerts' | 'share';
type PortalLocale = 'en' | 'ta';

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

function getRouteAccentColor(routeId: string): string {
  switch (routeId) {
    case 'route-omr':
      return '#059669';
    case 'route-tambaram':
      return '#6c1d45';
    case 'route-velachery':
      return '#d97706';
    default:
      return '#059669';
  }
}

function getStatusPillStyle(status: ReturnType<typeof mapTripToBadge>['status']): string {
  switch (status) {
    case 'on_time':
    case 'arrived':
      return 'bg-emerald-50 text-emerald-700';
    case 'delayed':
      return 'bg-amber-50 text-amber-700';
    case 'breakdown':
    case 'alert':
      return 'bg-rose-50 text-rose-700';
    default:
      return 'bg-slate-100 text-slate-700';
  }
}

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
  const [locale, setLocale] = useState<PortalLocale>('en');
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

  // Sync locale from saved profile when available
  useEffect(() => {
    if (studentProfile?.locale && (studentProfile.locale === 'en' || studentProfile.locale === 'ta')) {
      setLocale(studentProfile.locale);
    }
  }, [studentProfile?.locale]);

  const activeRoutes = useMemo(
    () => state.routes.filter((r) => r.active),
    [state.routes],
  );

  const selectedRoute = useMemo(() => {
    if (activeRoutes.length === 0) return null;
    const byPref = activeRoutes.find((r) => r.id === studentProfile?.routeId);
    return byPref ?? activeRoutes[0] ?? null;
  }, [activeRoutes, studentProfile?.routeId]);

  const selectedStopId = useMemo(() => {
    if (!selectedRoute || selectedRoute.stops.length === 0) return '';
    const exists = selectedRoute.stops.some(
      (s) => s.stopId === studentProfile?.stopId,
    );
    if (exists && studentProfile?.stopId) {
      return studentProfile.stopId;
    }
    const preferredIdx = Math.min(3, Math.max(0, selectedRoute.stops.length - 2));
    return selectedRoute.stops[preferredIdx]?.stopId ?? selectedRoute.stops[0]?.stopId ?? '';
  }, [selectedRoute, studentProfile?.stopId]);

  const selectedStop = useMemo(
    () => selectedRoute?.stops.find((s) => s.stopId === selectedStopId) ?? null,
    [selectedRoute, selectedStopId],
  );

  const notifications: NotificationPreferences = useMemo(
    () => studentProfile?.notifications ?? DEFAULT_NOTIFICATION_PREFERENCES,
    [studentProfile?.notifications],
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
        (n.expiresAt == null || n.expiresAt > now),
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
        (l) => l.studentUid === studentProfile.uid && l.active,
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
      locale?: PortalLocale;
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
        locale: next.locale ?? locale,
      });
    },
    [studentProfile, selectedRoute, selectedStopId, notifications, locale, state.routes, store],
  );

  const handleToggleLocale = useCallback(() => {
    const nextLocale: PortalLocale = locale === 'en' ? 'ta' : 'en';
    setLocale(nextLocale);
    persistPreferences({ locale: nextLocale });
  }, [locale, persistPreferences]);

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
    [state.routes, state.trips, persistPreferences],
  );

  const handleStopChange = useCallback(
    (nextStopId: string) => {
      persistPreferences({ stopId: nextStopId });
    },
    [persistPreferences],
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
    [handleStopChange, pushToast],
  );

  const handleToggleAlert = useCallback(
    (
      key: keyof Pick<
        NotificationPreferences,
        'tripStarted' | 'approaching10m' | 'delayOver10m' | 'routeChange'
      >,
      value: boolean,
    ) => {
      const nextPrefs: NotificationPreferences = {
        ...notifications,
        [key]: value,
      };
      persistPreferences({ notifications: nextPrefs });
    },
    [notifications, persistPreferences],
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
      selectedStopId,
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

  const handleRefresh = useCallback(() => {
    setLastManualRefresh(Date.now());
  }, []);

  const scrollToSection = useCallback((sectionId: StudentSectionId) => {
    setActiveTab(sectionId);
    if (typeof document === 'undefined') return;
    const target = document.getElementById(`student-${sectionId}`);
    if (target) {
      const prefersReduced = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches;
      target.scrollIntoView({
        behavior: prefersReduced ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  }, []);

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
    state.updatedAt,
  );

  const studentFullName = studentProfile?.name ?? 'Ananya Krishnan';
  const studentFirstName = studentFullName.split(/\s+/)[0] ?? 'Ananya';
  const studentInitials = getInitials(studentFullName);
  const routeAccentColor = getRouteAccentColor(selectedRoute.id);
  const alertBadgeCount =
    (activeTrip && activeTrip.activeDelayMinutes > 0 ? 1 : 0) +
    routeNotices.filter((n) => n.severity !== 'info').length;
  const isTamil = locale === 'ta';
  const speedText =
    isTripRunning && activeTrip?.currentLocation
      ? `${Math.round(activeTrip.currentLocation.speedKmh)} km/h`
      : 'Parked';

  const etaNumeral =
    displayEta.minutes === null
      ? '--'
      : String(Math.max(0, Math.round(displayEta.minutes)));

  return (
    <div className="flex min-h-[100svh] flex-col bg-[#eef3f1] text-slate-950">
      <main className="relative flex-1 overflow-x-hidden bg-[#eef3f1] pb-[calc(76px+env(safe-area-inset-bottom))] text-slate-950 md:pb-0">
        {/* ============================================================
            1. FULL-BLEED INTERACTIVE MAPLIBRE GL HERO STAGE
        ============================================================ */}
        <section
          aria-label="Live bus map and status stage"
          className="relative w-full md:h-[100svh] md:min-h-[760px]"
        >
          {/* Full-bleed Map Canvas */}
          <div className="relative h-[52svh] min-h-[390px] w-full md:h-full">
            <div
              id="student-map"
              data-testid="live-map"
              data-bus-lat={busMarker ? busMarker.lat.toFixed(6) : ''}
              data-bus-lng={busMarker ? busMarker.lng.toFixed(6) : ''}
              data-step-index={
                activeTrip ? String(activeTrip.lastPassedStopIndex) : '-1'
              }
              role="region"
              aria-label="Live bus route map"
              className="h-full w-full"
            >
              <BusLiveMap
                borderless
                stops={mapStops}
                routePath={selectedRoute.polyline}
                coveredPath={coveredPath}
                bus={busMarker}
                routeColor={routeAccentColor}
                userStopId={selectedStopId}
                selectedStopId={selectedStopId}
                onStopClick={handleMapStopClick}
                followBus={followBus}
                controlsPosition="top-right"
                heightClassName="h-full"
                ariaLabel="Interactive bus route canvas"
              />
            </div>

            {/* Subtle top vignette for header readability */}
            <div
              aria-hidden="true"
              className="map-shade pointer-events-none absolute inset-x-0 top-0 z-10 h-24"
            />

            {/* Floating Frosted Top Header */}
            <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4 pt-4 md:px-7 md:pt-6">
              <Link
                href="/"
                className="pointer-events-auto flex items-center gap-2 rounded-2xl bg-white/95 p-2 pr-3 shadow-lg shadow-slate-900/10 backdrop-blur-xl transition-transform hover:-translate-y-0.5 md:px-3"
              >
                <span className="flex items-center gap-2 md:hidden">
                  <Brand compact />
                  <span className="text-sm font-extrabold tracking-[-0.04em] text-[#6c1d45]">
                    PSGiTech
                  </span>
                </span>
                <span className="hidden md:inline-flex">
                  <Brand />
                </span>
              </Link>

              <div className="pointer-events-auto flex items-center gap-2">
                {!isOnline && (
                  <span
                    role="status"
                    className="inline-flex items-center gap-1.5 rounded-full bg-amber-50/95 px-3 py-2 text-xs font-bold text-amber-800 shadow-lg shadow-slate-900/10 backdrop-blur-xl"
                  >
                    <WifiOff size={14} aria-hidden="true" />
                    <span>Offline</span>
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => setFollowBus((prev) => !prev)}
                  aria-label={followBus ? 'Stop following bus' : 'Follow bus on map'}
                  title={followBus ? 'Following bus' : 'Follow bus'}
                  className={`icon-button shadow-lg shadow-slate-900/10 backdrop-blur-xl ${
                    followBus
                      ? 'bg-[#6c1d45] text-white'
                      : 'bg-white/95 text-slate-900'
                  }`}
                >
                  <Navigation size={18} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={handleToggleLocale}
                  aria-label={
                    isTamil
                      ? 'Switch language to English'
                      : 'Switch language to Tamil'
                  }
                  title={isTamil ? 'English' : 'தமிழ்'}
                  className="icon-button relative bg-white/95 shadow-lg shadow-slate-900/10 backdrop-blur-xl"
                >
                  <Languages size={19} aria-hidden="true" />
                  <span className="absolute -bottom-1 -right-1 rounded-md bg-[#6c1d45] px-1 py-0.5 text-[9px] font-extrabold leading-none text-white">
                    {isTamil ? 'த' : 'EN'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => scrollToSection('alerts')}
                  aria-label="Open bus alerts"
                  title="Bus alerts"
                  className="icon-button relative bg-white/95 shadow-lg shadow-slate-900/10 backdrop-blur-xl"
                >
                  <Bell size={19} aria-hidden="true" />
                  <span
                    aria-hidden="true"
                    className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white"
                  />
                </button>

                <button
                  type="button"
                  onClick={handleRefresh}
                  aria-label="Refresh live bus telemetry"
                  title="Refresh"
                  className="icon-button hidden bg-white/95 shadow-lg shadow-slate-900/10 backdrop-blur-xl sm:grid"
                >
                  <RefreshCw size={18} aria-hidden="true" />
                </button>

                <div
                  aria-label={`Signed in as ${studentFullName}`}
                  title={studentFullName}
                  className="grid h-10 w-10 place-items-center rounded-full bg-[#6c1d45] text-xs font-bold text-white shadow-lg shadow-[#6c1d45]/25"
                >
                  {studentInitials}
                </div>
              </div>
            </header>

            {/* Floating Live Map Pill Badge */}
            <div
              data-testid="last-updated"
              className="pointer-events-auto absolute bottom-8 left-4 z-20 inline-flex items-center gap-2 rounded-full bg-slate-950/85 px-3 py-2 text-[11px] font-bold text-white shadow-lg backdrop-blur-md md:bottom-6 md:left-auto md:right-7"
            >
              <span
                className={
                  isTripRunning
                    ? 'live-dot h-2 w-2 rounded-full bg-emerald-400'
                    : 'h-2 w-2 rounded-full bg-amber-400'
                }
              />
              <span>
                {isTamil ? 'நேரடி வரைபடம்' : 'Live map'} · {assignedBus?.code ?? 'Bus'}
              </span>
              <span className="text-slate-500">·</span>
              <span className="tabular-eta text-slate-300">
                {formatClockTime(lastUpdatedTs)}
              </span>
            </div>
          </div>

          {/* ============================================================
              2. FLOATING FROSTED BOTTOM-LEFT SHEET (Desktop overlay / Mobile sheet)
          ============================================================ */}
          <div
            id="student-status"
            className="relative z-20 -mt-5 mx-3 sm:mx-5 md:absolute md:bottom-6 md:left-7 md:m-0 md:max-h-[calc(100svh-112px)] md:w-[432px] md:overflow-y-auto"
          >
            <div className="rounded-[28px] border border-white/75 bg-white/96 p-5 shadow-[0_18px_60px_rgba(15,23,42,0.14)] backdrop-blur-2xl">
              {/* Top Greeting & LIVE Pill */}
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold uppercase tracking-[0.16em] text-[#6c1d45]">
                    {isTamil
                      ? `காலை வணக்கம், ${studentFirstName}`
                      : `Good morning, ${studentFirstName}`}
                  </p>
                  <h1 className="mt-0.5 truncate text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                    {getRouteDisplayName(selectedRoute)}
                  </h1>
                </div>

                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold tracking-wide ${
                    isTripRunning
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <span
                    className={
                      isTripRunning
                        ? 'live-dot h-2 w-2 rounded-full bg-emerald-500'
                        : 'h-2 w-2 rounded-full bg-slate-400'
                    }
                  />
                  {isTripRunning ? 'LIVE' : 'SCHEDULED'}
                </span>
              </div>

              {/* Compact Route & Boarding Stop Selectors */}
              <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="student-route-select"
                    className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"
                  >
                    Bus Route
                  </label>
                  <select
                    id="student-route-select"
                    data-testid="route-select"
                    value={selectedRoute.id}
                    onChange={handleRouteChange}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-bold text-slate-900 transition-colors focus:border-[#6c1d45] focus:bg-white focus:outline-none"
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
                    className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"
                  >
                    Boarding Stop
                  </label>
                  <select
                    id="student-stop-select"
                    data-testid="stop-select"
                    value={selectedStopId}
                    onChange={(e) => handleStopChange(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-bold text-slate-900 transition-colors focus:border-[#6c1d45] focus:bg-white focus:outline-none"
                  >
                    {selectedRoute.stops.map((stop) => (
                      <option key={stop.stopId} value={stop.stopId}>
                        {stop.name} ({stop.scheduledTime})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Offline Warning */}
              {!isOnline && (
                <div
                  role="status"
                  className="mt-3 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900"
                >
                  <WifiOff size={15} className="shrink-0 text-amber-700" aria-hidden="true" />
                  <span>
                    Offline mode — showing last known bus position and scheduled times.
                  </span>
                </div>
              )}

              {/* Active Delay / Route Notice Banner */}
              {activeBanner && (
                <div data-testid="delay-banner" className="mt-3.5">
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

              {/* SIGNATURE DARK bg-slate-950 HERO ETA CARD */}
              <section
                role="region"
                aria-label="Bus Status"
                data-testid="status-card"
                className="dark relative mt-4 overflow-hidden rounded-[24px] bg-slate-950 p-5 text-white shadow-xl shadow-slate-950/20"
              >
                {/* Ambient burgundy glow */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-12 -top-14 h-40 w-40 rounded-full bg-[#a33770]/30 blur-2xl"
                />

                {/* Top row: Eyebrow + Status Pill */}
                <div className="relative flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#f2c966]">
                    {isTamil ? 'உங்கள் ஒதுக்கப்பட்ட பேருந்து' : 'YOUR ALLOCATED BUS'}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${getStatusPillStyle(
                      badge.status,
                    )}`}
                  >
                    {badge.isLive && (
                      <span className="live-dot h-1.5 w-1.5 rounded-full bg-current" />
                    )}
                    {badge.label}
                  </span>
                </div>

                {/* Huge ETA Display */}
                <div className="relative mt-4 flex items-end justify-between gap-4">
                  <div className="min-w-0">
                    <div
                      data-testid="eta-minutes"
                      className="flex items-baseline gap-1.5"
                      aria-live="polite"
                    >
                      <span className="text-5xl font-extrabold leading-none tracking-[-0.07em] tabular-eta text-white sm:text-6xl">
                        {etaNumeral}
                      </span>
                      {displayEta.minutes !== null && (
                        <span className="text-lg font-bold tracking-normal text-slate-300">
                          min
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs font-medium text-slate-400">
                      {isTamil
                        ? 'உங்கள் நிறுத்தத்திற்கு மதிப்பிடப்பட்ட நேரம்'
                        : 'estimated to your stop'}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-base font-extrabold tracking-[-0.02em] text-white">
                      {headlineStatus}
                    </p>
                    <p className="mt-0.5 max-w-[165px] truncate text-[11px] font-medium text-slate-400">
                      {selectedStop?.name ?? displayEta.caption}
                    </p>
                  </div>
                </div>

                {/* Bottom Strip: Bus Info + Speed + StatusRoadProgress */}
                <div className="relative mt-4 border-t border-white/10 pt-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#8d285b] text-white shadow-md shadow-[#6c1d45]/30">
                        <BusFront size={19} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">
                          {assignedBus?.code ?? 'Bus'} · {getRouteDisplayName(selectedRoute)}
                        </p>
                        <p className="truncate text-[11px] font-medium text-slate-400">
                          {assignedBus?.registrationNumber ?? selectedRoute.code} ·{' '}
                          {assignedDriver?.name ?? 'Assigned Driver'}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 rounded-xl bg-white/10 px-2.5 py-1.5 text-right">
                      <span className="flex items-center justify-end gap-1 text-xs font-extrabold tabular-eta text-[#f2c966]">
                        <Gauge size={13} aria-hidden="true" />
                        {speedText}
                      </span>
                    </div>
                  </div>

                  {/* Road Progress / Arrived Door / Empty Gate inside dark card */}
                  <div className="mt-4">
                    {!isTripRunning ? (
                      <EmptyGateState
                        title={
                          activeTrip?.status === 'ended'
                            ? 'Today’s trip has ended'
                            : 'No trip running right now'
                        }
                        description={`Next scheduled departure for ${getRouteDisplayName(selectedRoute)} is at ${selectedRoute.startTime}.`}
                        className="px-4 py-5"
                      />
                    ) : isArrived ? (
                      <ArrivedDoorAnimation
                        arrived={true}
                        stopName="Anna Engineering College Main Gate"
                        busNumber={assignedBus?.code}
                        className="p-4"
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
                </div>
              </section>

              {/* Action Row — 2 crisp Figma pills + quick alerts link */}
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => scrollToSection('stops')}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-slate-100 px-4 text-xs font-extrabold text-slate-700 transition-colors hover:bg-slate-200"
                >
                  <Route size={15} aria-hidden="true" />
                  <span>{isTamil ? 'வழித்தட நிறுத்தங்கள்' : 'Route Stops'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('share')}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-4 text-xs font-extrabold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637]"
                >
                  <Share2 size={15} aria-hidden="true" />
                  <span>{isTamil ? 'பெற்றோர் பகிர்வு' : 'Parent Share'}</span>
                </button>
              </div>

              {/* Emerald Privacy Strip */}
              <div className="mt-3.5 flex items-start gap-2.5 rounded-2xl bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-900">
                <ShieldCheck
                  size={16}
                  className="mt-0.5 shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
                <p>
                  {isTamil
                    ? 'உங்கள் ஒதுக்கப்பட்ட பேருந்து மட்டுமே தெரியும் · பயண GPS 7 நாட்களில் நீக்கப்படும்.'
                    : 'Only your allocated bus is visible · Trip-only GPS deleted after 7 days.'}{' '}
                  <Link
                    href="/privacy"
                    className="font-bold text-emerald-700 underline underline-offset-2"
                  >
                    Privacy
                  </Link>
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ============================================================
            3. EXPANDED DETAIL CANVAS (Always Mounted & Visible)
        ============================================================ */}
        <section
          aria-label="Route stops, alerts, and parent sharing"
          className="bg-[#f5f8f7] px-4 py-8 sm:px-6 md:py-10"
        >
          <div className="mx-auto max-w-6xl">
            {/* Section jump bar on desktop */}
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#6c1d45]">
                  {isTamil ? 'பயண விவரங்கள்' : 'Commute Workspace'}
                </p>
                <h2 className="mt-0.5 text-2xl font-extrabold tracking-[-0.04em] text-slate-950">
                  {getRouteDisplayName(selectedRoute)} · {selectedRoute.stops.length} Stops
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => scrollToSection('stops')}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                    activeTab === 'stops'
                      ? 'bg-[#6c1d45] text-white'
                      : 'bg-white text-slate-700 shadow-sm hover:bg-slate-100'
                  }`}
                >
                  {isTamil ? 'நிறுத்தங்கள்' : 'Route Stops'}
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('alerts')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                    activeTab === 'alerts'
                      ? 'bg-[#6c1d45] text-white'
                      : 'bg-white text-slate-700 shadow-sm hover:bg-slate-100'
                  }`}
                >
                  <span>{isTamil ? 'அறிவிப்புகள்' : 'Bus Alerts'}</span>
                  {alertBadgeCount > 0 && (
                    <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                      {alertBadgeCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('share')}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                    activeTab === 'share'
                      ? 'bg-[#6c1d45] text-white'
                      : 'bg-white text-slate-700 shadow-sm hover:bg-slate-100'
                  }`}
                >
                  {isTamil ? 'பெற்றோர் பகிர்வு' : 'Parent Share'}
                </button>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              {/* LEFT COLUMN: ROUTE STOP TIMELINE */}
              <div id="student-stops" className="scroll-mt-6 lg:col-span-7">
                <div className="rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
                  <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <h3 className="text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                        {isTamil ? 'வழித்தட நிறுத்தங்கள்' : 'Route Stop Timeline'}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {selectedRoute.stops.length} stops · Tap any stop to set it as your boarding stop
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-xl bg-[#f5f8f7] px-3 py-1.5 text-xs font-bold tabular-eta text-slate-800">
                        {selectedRoute.totalDistanceKm.toFixed(1)} km
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
                        <MapPin size={13} aria-hidden="true" />
                        {selectedStop?.name ?? 'Your stop'}
                      </span>
                    </div>
                  </div>

                  <div data-testid="stop-timeline">
                    <StopTimeline
                      stops={timelineStops}
                      orientation="vertical"
                      onSelectStop={handleStopChange}
                    />
                  </div>

                  {/* Driver & Vehicle Meta Footer */}
                  <div className="mt-5 grid grid-cols-2 gap-3 rounded-2xl bg-[#f5f8f7] p-4 text-xs sm:grid-cols-3">
                    <div className="flex items-center gap-2 text-slate-600">
                      <Bus size={15} className="shrink-0 text-[#6c1d45]" aria-hidden="true" />
                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Bus
                        </span>
                        <span className="block truncate font-bold text-slate-900">
                          {assignedBus?.code ?? 'Assigned'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-slate-600">
                      <User size={15} className="shrink-0 text-[#6c1d45]" aria-hidden="true" />
                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Driver
                        </span>
                        <span className="block truncate font-bold text-slate-900">
                          {assignedDriver?.name ?? 'Assigned Driver'}
                        </span>
                      </div>
                    </div>
                    <div className="col-span-2 flex items-center gap-2 text-slate-600 sm:col-span-1">
                      <Clock size={15} className="shrink-0 text-[#6c1d45]" aria-hidden="true" />
                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Departure
                        </span>
                        <span className="block truncate font-bold tabular-eta text-slate-900">
                          {selectedRoute.startTime}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* RIGHT COLUMN: SMART ALERTS + PARENT SHARE */}
              <div className="space-y-6 lg:col-span-5">
                {/* BUS ALERTS CARD */}
                <section
                  id="student-alerts"
                  className="scroll-mt-6 rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6"
                >
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                        {isTamil ? 'பேருந்து அறிவிப்புகள்' : 'Bus Alerts'}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Only meaningful trip alerts — zero spam notifications.
                      </p>
                    </div>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#6c1d45]/10 text-[#6c1d45]">
                      <BellRing size={19} aria-hidden="true" />
                    </span>
                  </div>

                  <div className="space-y-2.5">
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
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleEnablePush()}
                    className={`mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-xs font-extrabold transition-colors ${
                      pushPermission === 'granted'
                        ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'bg-slate-950 text-white shadow-lg shadow-slate-950/15 hover:bg-slate-800'
                    }`}
                  >
                    <Bell size={15} aria-hidden="true" />
                    <span>
                      {pushPermission === 'granted'
                        ? 'Web Push Notifications Enabled'
                        : pushPermission === 'denied'
                          ? 'Browser Notifications Blocked (Retry)'
                          : 'Enable Web Push Notifications'}
                    </span>
                  </button>

                  {/* Recent Route Notices & Updates */}
                  {(routeNotices.length > 0 || routeNotifications.length > 0) && (
                    <div className="mt-5 border-t border-slate-100 pt-4">
                      <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                        Recent Route Updates
                      </h4>
                      <ul className="mt-2.5 space-y-2">
                        {routeNotices.slice(0, 2).map((notice) => (
                          <li
                            key={notice.id}
                            className="rounded-2xl border border-slate-200/80 bg-[#f5f8f7] px-3.5 py-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900">
                                {notice.title}
                              </span>
                              <span className="shrink-0 text-[11px] tabular-eta text-slate-400">
                                {formatShortTime(notice.createdAt)}
                              </span>
                            </div>
                            <p className="mt-1 leading-relaxed text-slate-600">
                              {notice.message}
                            </p>
                          </li>
                        ))}
                        {routeNotifications.slice(0, 2).map((entry) => (
                          <li
                            key={entry.id}
                            className="rounded-2xl border border-slate-100 bg-white px-3.5 py-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900">
                                {entry.title}
                              </span>
                              <span className="shrink-0 text-[11px] tabular-eta text-slate-400">
                                {formatShortTime(entry.sentAt)}
                              </span>
                            </div>
                            <p className="mt-0.5 text-slate-600">{entry.body}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>

                {/* PARENT READ-ONLY SHARE CARD */}
                <section
                  id="student-share"
                  className="scroll-mt-6 rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6"
                >
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                        {isTamil ? 'பெற்றோர் பகிர்வு' : 'Parent Read-Only Share'}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Parents enter this 6-character code at /parent — no college email needed.
                      </p>
                    </div>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                      <KeyRound size={19} aria-hidden="true" />
                    </span>
                  </div>

                  {/* Active Invite Code Display */}
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#6c1d45]/15 bg-[#6c1d45]/5 px-4 py-3.5">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#6c1d45]">
                        Active Invite Code
                      </p>
                      <p
                        data-testid="parent-invite-code"
                        className="mt-0.5 text-2xl font-extrabold tracking-[0.22em] tabular-eta text-slate-950"
                      >
                        {displayedInviteCode}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleCopyCode()}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-bold text-slate-800 shadow-sm transition-colors hover:bg-slate-50"
                    >
                      {copiedCode ? (
                        <Check size={14} className="text-emerald-600" aria-hidden="true" />
                      ) : (
                        <Copy size={14} aria-hidden="true" />
                      )}
                      <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>

                  <div className="mt-3.5 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      data-testid="generate-parent-code"
                      onClick={handleGenerateParentCode}
                      className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-4 text-xs font-extrabold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637]"
                    >
                      <KeyRound size={15} aria-hidden="true" />
                      <span>Generate Parent Invite Code</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopyShareLink()}
                      className="flex min-h-[46px] shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-slate-100 px-4 text-xs font-extrabold text-slate-700 transition-colors hover:bg-slate-200"
                    >
                      {copiedLink ? (
                        <Check size={15} className="text-emerald-600" aria-hidden="true" />
                      ) : (
                        <Share2 size={15} aria-hidden="true" />
                      )}
                      <span>{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
                    </button>
                  </div>
                </section>
              </div>
            </div>
          </div>
        </section>

        {/* Mobile Fixed Bottom Navigation */}
        <nav
          aria-label="Student portal navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
        >
          <div className="grid h-[68px] grid-cols-4 px-2">
            {(
              [
                { id: 'status', label: 'Map', icon: MapIcon },
                { id: 'stops', label: 'Stops', icon: Route },
                { id: 'alerts', label: 'Alerts', icon: Bell, badge: alertBadgeCount },
                { id: 'share', label: 'Share', icon: Share2 },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition-colors ${
                    isActive ? 'text-[#6c1d45]' : 'text-slate-500'
                  }`}
                >
                  <span className="relative">
                    <Icon size={19} aria-hidden="true" />
                    {'badge' in item && item.badge > 0 && (
                      <span className="absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-extrabold text-white">
                        {item.badge}
                      </span>
                    )}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </main>

      <AppFooter
        collegeName={COLLEGE_NAME}
        privacyHref="/privacy"
        transportContact={TRANSPORT_CONTACT}
      />
    </div>
  );
}

export default StudentPortal;
