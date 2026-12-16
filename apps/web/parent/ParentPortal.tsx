'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Bell,
  BellRing,
  Bus,
  BusFront,
  CheckCircle2,
  Clock,
  Gauge,
  KeyRound,
  Languages,
  LogOut,
  Map as MapIcon,
  MapPin,
  Navigation,
  RefreshCw,
  Route,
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
} from '@bus-track/ui';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  deriveStudentStatus,
  normalizeInviteCode,
  parentInviteCodeSchema,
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
  mapTripToBadge,
  resolveActiveBanner,
  resolveDisplayEta,
  TRANSPORT_CONTACT,
} from '@/student/routeFormatting';

type ParentSectionId = 'status' | 'stops' | 'alerts';
type PortalLocale = 'en' | 'ta';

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

export function ParentPortal() {
  const {
    state,
    store,
    ready,
    signInAsRole,
    pushToast,
    requestNotificationPermission,
  } = useBusData();

  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [linkedCode, setLinkedCode] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ParentSectionId>('status');
  const [followBus, setFollowBus] = useState(false);
  const [locale, setLocale] = useState<PortalLocale>('en');
  const [isOnline, setIsOnline] = useState(true);
  const [pushPermission, setPushPermission] = useState<
    NotificationPermission | 'unsupported'
  >('default');
  const [lastManualRefresh, setLastManualRefresh] = useState<number | null>(null);
  const [localReachedAlert, setLocalReachedAlert] = useState(true);

  const prevReachedRef = useRef<boolean | null>(null);
  const prevDelayRef = useRef<number | null>(null);

  // Track connectivity & Web Push permission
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

  // Support deep link /parent?code=WW4829 without breaking static prerendering
  useEffect(() => {
    if (!ready || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const rawCode = params.get('code');
    if (!rawCode) return;

    const cleaned = normalizeInviteCode(rawCode);
    const link = store.verifyParentCode(cleaned);
    if (link) {
      setLinkedCode(link.code);
      setCodeInput(link.code);
      setCodeError(null);
      signInAsRole('parent');
    } else {
      setCodeInput(cleaned);
      setCodeError(
        `Invite code "${cleaned}" was not found or has expired. Try demo code ${DEMO_INVITE_CODE}.`,
      );
    }
  }, [ready, store, signInAsRole]);

  const parentProfile = useMemo(
    () => state.users.find((u) => u.role === 'parent') ?? null,
    [state.users],
  );

  // Resolve active parent link reactively from store so student route/stop changes sync live
  const activeLink = useMemo(() => {
    if (!linkedCode) return null;
    const now = Date.now();
    return (
      state.parentLinks.find(
        (link) =>
          link.code === linkedCode && link.active && link.expiresAt > now,
      ) ?? null
    );
  }, [linkedCode, state.parentLinks]);

  const linkedRoute = useMemo(() => {
    if (!activeLink) return null;
    return state.routes.find((r) => r.id === activeLink.routeId) ?? null;
  }, [activeLink, state.routes]);

  const linkedStop = useMemo(() => {
    if (!activeLink || !linkedRoute) return null;
    return (
      linkedRoute.stops.find((s) => s.stopId === activeLink.stopId) ??
      linkedRoute.stops[0] ??
      null
    );
  }, [activeLink, linkedRoute]);

  const activeTrip = useMemo(() => {
    if (!linkedRoute) return null;
    return state.trips.find((t) => t.routeId === linkedRoute.id) ?? null;
  }, [linkedRoute, state.trips]);

  const assignedBus = useMemo(() => {
    if (!linkedRoute) return null;
    const busId = activeTrip?.busId ?? linkedRoute.assignedBusId;
    return state.buses.find((b) => b.id === busId) ?? null;
  }, [linkedRoute, activeTrip?.busId, state.buses]);

  const assignedDriver = useMemo(() => {
    if (!linkedRoute) return null;
    const driverId = activeTrip?.driverId ?? linkedRoute.assignedDriverId;
    return state.drivers.find((d) => d.id === driverId) ?? null;
  }, [linkedRoute, activeTrip?.driverId, state.drivers]);

  const routeNotices = useMemo(() => {
    if (!linkedRoute) return [];
    const now = Date.now();
    return state.notices.filter(
      (n) =>
        (n.routeId === null || n.routeId === linkedRoute.id) &&
        (n.expiresAt == null || n.expiresAt > now),
    );
  }, [linkedRoute, state.notices]);

  const activeTripsCount = useMemo(
    () => state.trips.filter((t) => t.status === 'active' || t.status === 'delayed').length,
    [state.trips],
  );

  const reachedCollegeAlertEnabled =
    parentProfile?.notifications.reachedCollege ?? localReachedAlert;

  // Notify parent immediately on campus arrival or major delay transitions
  useEffect(() => {
    if (!activeTrip || !linkedRoute || !activeLink) return;
    const reached = activeTrip.reachedCollege;
    const delayMin = activeTrip.activeDelayMinutes;

    if (
      prevReachedRef.current !== null &&
      reached &&
      !prevReachedRef.current &&
      reachedCollegeAlertEnabled
    ) {
      pushToast({
        title: `${activeLink.studentName}’s bus reached college`,
        body: `${assignedBus?.code ?? 'Bus'} (${getRouteDisplayName(linkedRoute)}) arrived at Anna Engineering College Main Gate.`,
        severity: 'info',
      });
    }

    if (
      prevDelayRef.current !== null &&
      delayMin >= 10 &&
      prevDelayRef.current < 10
    ) {
      pushToast({
        title: `${getRouteDisplayName(linkedRoute)} delayed by ${delayMin} min`,
        body:
          activeTrip.activeDelayNote ||
          'Driver reported a route delay. Live ETAs have been adjusted.',
        severity: activeTrip.activeDelayReason === 'breakdown' ? 'alert' : 'delay',
      });
    }

    prevReachedRef.current = reached;
    prevDelayRef.current = delayMin;
  }, [
    activeTrip,
    linkedRoute,
    activeLink,
    assignedBus?.code,
    reachedCollegeAlertEnabled,
    pushToast,
  ]);

  const handleJoinSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const cleaned = normalizeInviteCode(codeInput);
      const parsed = parentInviteCodeSchema.safeParse(cleaned);

      if (!parsed.success) {
        setCodeError(
          `Enter a valid 6-character code (letters A–Z and digits 0–9). Demo code: ${DEMO_INVITE_CODE}.`,
        );
        return;
      }

      const verified = store.verifyParentCode(parsed.data);
      if (!verified) {
        setCodeError(
          `No active student bus found for code "${parsed.data}". Try the demo code ${DEMO_INVITE_CODE}.`,
        );
        return;
      }

      setCodeError(null);
      setLinkedCode(verified.code);
      signInAsRole('parent');

      if (typeof window !== 'undefined') {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('code', verified.code);
        window.history.replaceState({}, '', nextUrl.toString());
      }

      pushToast({
        title: 'Linked to child’s bus',
        body: `Read-only live tracking active for ${verified.studentName}.`,
        severity: 'info',
      });
    },
    [codeInput, store, signInAsRole, pushToast],
  );

  const handleSwitchCode = useCallback(() => {
    setLinkedCode(null);
    setCodeInput('');
    setCodeError(null);
    if (typeof window !== 'undefined') {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete('code');
      window.history.replaceState({}, '', nextUrl.toString());
    }
  }, []);

  const handleToggleReachedCollege = useCallback(
    (checked: boolean) => {
      setLocalReachedAlert(checked);
      if (parentProfile && activeLink) {
        const currentPrefs =
          parentProfile.notifications ?? DEFAULT_NOTIFICATION_PREFERENCES;
        store.updateStudentPreferences(parentProfile.uid, {
          routeId: activeLink.routeId,
          stopId: activeLink.stopId,
          notifications: {
            ...currentPrefs,
            reachedCollege: checked,
          },
          locale: parentProfile.locale,
        });
      }
      pushToast({
        title: checked
          ? 'Reached college alert enabled'
          : 'Reached college alert paused',
        body: checked
          ? 'You will be notified the moment the bus arrives at Anna Engineering College.'
          : 'Campus arrival notifications are turned off.',
        severity: 'info',
      });
    },
    [parentProfile, activeLink, store, pushToast],
  );

  const handleEnablePush = useCallback(async () => {
    const result = await requestNotificationPermission();
    setPushPermission(result);
    if (result === 'granted') {
      pushToast({
        title: 'Campus arrival push enabled',
        body: 'You will receive browser alerts when the bus reaches Anna Engineering College.',
        severity: 'info',
      });
    } else if (result === 'denied') {
      pushToast({
        title: 'Browser notifications blocked',
        body: 'Allow notifications in your browser settings to receive background arrival alerts.',
        severity: 'delay',
      });
    } else {
      pushToast({
        title: 'In-app alerts active',
        body: 'Arrival updates will appear live inside this page.',
        severity: 'info',
      });
    }
  }, [requestNotificationPermission, pushToast]);

  const handleRefresh = useCallback(() => {
    setLastManualRefresh(Date.now());
  }, []);

  const scrollToSection = useCallback((sectionId: ParentSectionId) => {
    setActiveTab(sectionId);
    if (typeof document === 'undefined') return;
    const target = document.getElementById(`parent-${sectionId}`);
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

  if (!ready) {
    return (
      <BusRoadLoader
        size="fullscreen"
        label="Loading parent tracking view..."
      />
    );
  }

  // =========================================================================
  // 1. JOIN SCREEN — Exact WOwBus Figma Make Split Layout (Zero Email Inputs)
  // =========================================================================
  if (!activeLink || !linkedRoute) {
    return (
      <div className="flex min-h-[100svh] flex-col bg-[#f1f6f4] text-slate-950">
        <main className="grid flex-1 lg:grid-cols-2">
          {/* Left Dark Panel */}
          <section className="hidden overflow-hidden bg-slate-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
            <div className="flex items-center justify-between">
              <Link href="/">
                <Brand dark />
              </Link>
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-bold text-emerald-300">
                <span className="live-dot h-2 w-2 rounded-full bg-emerald-400" />
                {activeTripsCount} bus{activeTripsCount === 1 ? '' : 'es'} live
              </span>
            </div>

            <div className="my-12">
              <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-400">
                Parent Read-Only Tracking
              </p>
              <h1 className="mt-5 max-w-xl text-5xl font-extrabold leading-[1.06] tracking-[-0.05em]">
                Peace of mind from boarding stop to campus gate.
              </h1>
              <p className="mt-5 max-w-lg text-lg leading-8 text-slate-400">
                Enter your child&apos;s 6-character invite code to follow their allocated bus live
                on the map and receive instant &ldquo;Reached college&rdquo; alerts — no college
                email account required.
              </p>

              <div className="mt-10 grid max-w-lg grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#6c1d45] text-[#f2c966]">
                    <ShieldCheck size={17} aria-hidden="true" />
                  </span>
                  <p className="mt-3 text-sm font-bold text-white">Scoped to 1 route</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    Read-only live view restricted strictly to your child&apos;s allocated bus.
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-600 text-white">
                    <BellRing size={17} aria-hidden="true" />
                  </span>
                  <p className="mt-3 text-sm font-bold text-white">Campus arrival alerts</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    Instant confirmation the moment the bus reaches Anna Engineering College.
                  </p>
                </div>
              </div>
            </div>

            <p className="text-sm text-slate-500">
              Smart College Bus Tracking · Team Winter Warriors · {COLLEGE_NAME}
            </p>
          </section>

          {/* Right Floating White Join Card */}
          <section className="flex items-center justify-center p-5 md:p-10">
            <div className="w-full max-w-md rounded-[30px] border border-white bg-white p-6 shadow-2xl shadow-slate-900/10 md:p-9">
              <div className="mb-6 flex items-center justify-between lg:hidden">
                <Link href="/">
                  <Brand />
                </Link>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                  <span className="live-dot h-2 w-2 rounded-full bg-emerald-500" />
                  {activeTripsCount} live
                </span>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                <ShieldCheck size={14} aria-hidden="true" />
                No college email required
              </span>

              <h2 className="mt-3 text-3xl font-extrabold tracking-[-0.04em] text-slate-950">
                Track Your Child&apos;s College Bus
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Enter the 6-character invite code generated in the Student Portal for live ETA, map
                tracking, and campus arrival alerts.
              </p>

              <form onSubmit={handleJoinSubmit} className="mt-6 space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="parent-code-input"
                    className="block text-sm font-bold text-slate-900"
                  >
                    Parent Invite Code
                  </label>
                  <div className="mt-2 flex h-[54px] items-center gap-3 rounded-2xl border border-slate-200 bg-[#f5f8f7] px-4 focus-within:border-[#6c1d45] focus-within:bg-white">
                    <KeyRound size={18} className="shrink-0 text-slate-400" aria-hidden="true" />
                    <input
                      id="parent-code-input"
                      data-testid="parent-code-input"
                      type="text"
                      inputMode="text"
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      maxLength={8}
                      value={codeInput}
                      onChange={(e) => {
                        setCodeInput(e.target.value.toUpperCase());
                        if (codeError) setCodeError(null);
                      }}
                      placeholder={`Enter 6-character code (e.g. ${DEMO_INVITE_CODE})`}
                      aria-describedby="parent-code-hint"
                      className="h-full flex-1 bg-transparent text-base font-extrabold uppercase tracking-[0.2em] text-slate-950 outline-none placeholder:text-xs placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400"
                    />
                  </div>
                  <p id="parent-code-hint" className="mt-2 text-xs text-slate-500">
                    Ask your child to open <strong className="text-slate-800">Parent Share</strong>{' '}
                    in their Student Portal for their 6-character code.
                  </p>
                </div>

                {codeError && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
                  >
                    {codeError}
                  </div>
                )}

                <button
                  type="submit"
                  data-testid="parent-join-submit"
                  className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 text-sm font-bold text-white shadow-lg shadow-emerald-700/20 transition-colors hover:bg-emerald-700"
                >
                  <span>Track Child&apos;s Bus</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
              </form>

              {/* Demo Code Box */}
              <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-[#6c1d45]/15 bg-[#6c1d45]/5 p-4">
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#6c1d45]">
                    Demo Invite Code
                  </p>
                  <p className="mt-0.5 text-base font-extrabold tracking-[0.18em] text-slate-950">
                    {DEMO_INVITE_CODE}
                  </p>
                  <p className="text-[11px] text-slate-500">OMR Express · Ananya Krishnan</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCodeInput(DEMO_INVITE_CODE);
                    setCodeError(null);
                  }}
                  className="shrink-0 rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold text-[#6c1d45] shadow-sm transition-colors hover:bg-slate-50"
                >
                  Use {DEMO_INVITE_CODE}
                </button>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
                <Link
                  href="/"
                  className="font-bold text-slate-500 transition-colors hover:text-slate-900"
                >
                  ← Back to all portals
                </Link>
                <Link
                  href="/privacy"
                  className="font-semibold text-emerald-700 underline underline-offset-2"
                >
                  Privacy Note
                </Link>
              </div>
            </div>
          </section>
        </main>

        <AppFooter
          collegeName={COLLEGE_NAME}
          privacyHref="/privacy"
          transportContact={TRANSPORT_CONTACT}
        />
      </div>
    );
  }

  // =========================================================================
  // 2. LINKED PARENT LIVE VIEW — Full-Bleed Map + Frosted Sheet + Dark ETA Card
  // =========================================================================
  const stopId = linkedStop?.stopId ?? activeLink.stopId;
  const statusSummary = deriveStudentStatus({
    trip: activeTrip,
    route: linkedRoute,
    stopId,
  });

  const badge = mapTripToBadge(activeTrip, statusSummary);
  const headlineStatus = getHeadlineStatusText(activeTrip, statusSummary);
  const displayEta = resolveDisplayEta(activeTrip, linkedRoute, stopId);
  const activeBanner = resolveActiveBanner(activeTrip, routeNotices);
  const timelineStops = buildTimelineStops(linkedRoute, activeTrip, stopId);
  const mapStops = buildMapStops(linkedRoute, activeTrip, stopId);
  const coveredPath = buildCoveredPath(linkedRoute, activeTrip);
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
        ? linkedRoute.stops.length
        : Math.max(0, activeTrip.lastPassedStopIndex + 1)
      : 0;

  const nextStopName =
    isTripRunning && activeTrip && !isArrived
      ? linkedRoute.stops[activeTrip.nextStopIndex]?.name
      : undefined;

  const lastUpdatedTs = Math.max(
    activeTrip?.updatedAt ?? 0,
    lastManualRefresh ?? 0,
    state.updatedAt,
  );

  const routeAccentColor = getRouteAccentColor(linkedRoute.id);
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
            FULL-BLEED INTERACTIVE MAPLIBRE GL HERO STAGE
        ============================================================ */}
        <section
          aria-label="Child live bus map and status"
          className="relative w-full md:h-[100svh] md:min-h-[760px]"
        >
          {/* Full-bleed Map Canvas */}
          <div className="relative h-[52svh] min-h-[390px] w-full md:h-full">
            <div
              id="parent-map"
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
                routePath={linkedRoute.polyline}
                coveredPath={coveredPath}
                bus={busMarker}
                routeColor={routeAccentColor}
                userStopId={stopId}
                selectedStopId={stopId}
                followBus={followBus}
                controlsPosition="top-right"
                heightClassName="h-full"
                ariaLabel="Interactive child bus route map"
              />
            </div>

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
                  onClick={() => setLocale((prev) => (prev === 'en' ? 'ta' : 'en'))}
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
                  aria-label="Open campus arrival alerts"
                  title="Campus arrival alerts"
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
                  onClick={handleSwitchCode}
                  aria-label="Switch invite code"
                  title="Switch invite code"
                  className="icon-button bg-white/95 shadow-lg shadow-slate-900/10 backdrop-blur-xl"
                >
                  <LogOut size={18} aria-hidden="true" />
                </button>

                <div
                  aria-label="Parent Read-Only View"
                  title={`Parent of ${activeLink.studentName}`}
                  className="grid h-10 w-10 place-items-center rounded-full bg-[#6c1d45] text-xs font-bold text-white shadow-lg shadow-[#6c1d45]/25"
                >
                  PR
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
              FLOATING FROSTED BOTTOM-LEFT SHEET
          ============================================================ */}
          <div
            id="parent-status"
            className="relative z-20 -mt-5 mx-3 sm:mx-5 md:absolute md:bottom-6 md:left-7 md:m-0 md:max-h-[calc(100svh-112px)] md:w-[432px] md:overflow-y-auto"
          >
            <div className="rounded-[28px] border border-white/75 bg-white/96 p-5 shadow-[0_18px_60px_rgba(15,23,42,0.14)] backdrop-blur-2xl">
              {/* Top Read-only Parent Greeting + Live Pill */}
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold uppercase tracking-[0.16em] text-[#6c1d45]">
                    {isTamil
                      ? `பெற்றோர் பார்வை · ${activeLink.code}`
                      : `Parent View · Code ${activeLink.code}`}
                  </p>
                  <h1 className="mt-0.5 truncate text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                    {activeLink.studentName}&apos;s Bus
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

              {/* Campus Arrival Status Chip */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#f5f8f7] px-3.5 py-2.5 text-xs">
                <span className="truncate font-bold text-slate-700">
                  {getRouteDisplayName(linkedRoute)} · {linkedStop?.name ?? 'Boarding Stop'}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    isArrived
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  <CheckCircle2 size={12} aria-hidden="true" />
                  <span>{isArrived ? 'Reached college' : 'En route to campus'}</span>
                </span>
              </div>

              {/* Delay / Route Notice Banner */}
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
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-12 -top-14 h-40 w-40 rounded-full bg-[#a33770]/30 blur-2xl"
                />

                <div className="relative flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#f2c966]">
                    {isTamil ? 'ஒதுக்கப்பட்ட பேருந்து' : 'YOUR ALLOCATED BUS'}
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

                {/* Huge ETA */}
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
                        ? 'நிறுத்தத்திற்கு மதிப்பிடப்பட்ட நேரம்'
                        : 'estimated to boarding stop'}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-base font-extrabold tracking-[-0.02em] text-white">
                      {headlineStatus}
                    </p>
                    <p className="mt-0.5 max-w-[165px] truncate text-[11px] font-medium text-slate-400">
                      {linkedStop?.name ?? displayEta.caption}
                    </p>
                  </div>
                </div>

                {/* Bottom Strip: Bus + Speed + StatusRoadProgress */}
                <div className="relative mt-4 border-t border-white/10 pt-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#8d285b] text-white shadow-md shadow-[#6c1d45]/30">
                        <BusFront size={19} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">
                          {assignedBus?.code ?? 'Bus'} · {getRouteDisplayName(linkedRoute)}
                        </p>
                        <p className="truncate text-[11px] font-medium text-slate-400">
                          {assignedDriver?.name ?? 'Assigned Driver'} · Read-only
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

                  <div className="mt-4">
                    {!isTripRunning ? (
                      <EmptyGateState
                        title="Today’s bus trip has not started yet"
                        description={`${getRouteDisplayName(linkedRoute)} is scheduled to depart at ${linkedRoute.startTime}.`}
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
                        totalStops={linkedRoute.stops.length}
                        nextStopName={nextStopName}
                        destinationName="Anna Engineering College"
                        status={badge.status}
                      />
                    )}
                  </div>
                </div>
              </section>

              {/* Action Row */}
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => scrollToSection('stops')}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-slate-100 px-4 text-xs font-extrabold text-slate-700 transition-colors hover:bg-slate-200"
                >
                  <Route size={15} aria-hidden="true" />
                  <span>{isTamil ? 'நிறுத்தங்கள்' : 'Route Stops'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('alerts')}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-4 text-xs font-extrabold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637]"
                >
                  <BellRing size={15} aria-hidden="true" />
                  <span>{isTamil ? 'வருகை அறிவிப்பு' : 'Arrival Alert'}</span>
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
                  Only {activeLink.studentName}&apos;s allocated bus is visible · Trip-only GPS
                  deleted after 7 days.{' '}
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
            EXPANDED DETAIL CANVAS: REACHED COLLEGE ALERT + STOP TIMELINE
        ============================================================ */}
        <section
          aria-label="Campus arrival alerts and read-only stop timeline"
          className="bg-[#f5f8f7] px-4 py-8 sm:px-6 md:py-10"
        >
          <div className="mx-auto max-w-6xl">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#6c1d45]">
                  Read-Only Parent Tracking · Code {activeLink.code}
                </p>
                <h2 className="mt-0.5 text-2xl font-extrabold tracking-[-0.04em] text-slate-950">
                  {getRouteDisplayName(linkedRoute)} · Live Stops &amp; Campus Alert
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRefresh}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-100"
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={handleSwitchCode}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-[#6c1d45] shadow-sm hover:bg-slate-100"
                >
                  <LogOut size={14} aria-hidden="true" />
                  <span>Switch Code</span>
                </button>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              {/* LEFT: PROMINENT CAMPUS ARRIVAL ALERT CARD */}
              <section
                id="parent-alerts"
                className="scroll-mt-6 space-y-6 lg:col-span-5"
              >
                <div className="rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                        Campus Arrival Alert
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Get peace of mind the moment your child&apos;s bus reaches college.
                      </p>
                    </div>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                      <BellRing size={19} aria-hidden="true" />
                    </span>
                  </div>

                  <div data-testid="parent-reached-college-toggle">
                    <TurnSignalToggle
                      label="Reached college"
                      description="Send an immediate notification when the bus arrives at Anna Engineering College Main Gate."
                      checked={reachedCollegeAlertEnabled}
                      onChange={handleToggleReachedCollege}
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
                        ? 'Arrival Push Notifications Enabled'
                        : pushPermission === 'denied'
                          ? 'Browser Notifications Blocked (Retry)'
                          : 'Enable Browser Arrival Alerts'}
                    </span>
                  </button>

                  {routeNotices.length > 0 && (
                    <div className="mt-5 border-t border-slate-100 pt-4">
                      <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                        Transport Office Notices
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
                            <p className="mt-1 text-slate-600">{notice.message}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Bus & Driver Summary */}
                <div className="rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                    Assigned Bus Details
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-2xl bg-[#f5f8f7] p-3">
                      <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <Bus size={13} className="text-[#6c1d45]" aria-hidden="true" />
                        Bus
                      </span>
                      <p className="mt-1 font-bold text-slate-900">
                        {assignedBus?.code ?? 'Assigned'}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#f5f8f7] p-3">
                      <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <User size={13} className="text-[#6c1d45]" aria-hidden="true" />
                        Driver
                      </span>
                      <p className="mt-1 truncate font-bold text-slate-900">
                        {assignedDriver?.name ?? 'Assigned Driver'}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#f5f8f7] p-3">
                      <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <MapPin size={13} className="text-[#6c1d45]" aria-hidden="true" />
                        Boarding Stop
                      </span>
                      <p className="mt-1 truncate font-bold text-slate-900">
                        {linkedStop?.name ?? 'Assigned stop'}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#f5f8f7] p-3">
                      <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <Clock size={13} className="text-[#6c1d45]" aria-hidden="true" />
                        Departure
                      </span>
                      <p className="mt-1 font-bold tabular-eta text-slate-900">
                        {linkedRoute.startTime}
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              {/* RIGHT: READ-ONLY STOP TIMELINE */}
              <section id="parent-stops" className="scroll-mt-6 lg:col-span-7">
                <div className="rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
                  <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <h3 className="text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                        Route Stops (Read-Only)
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Live arrival estimates along {getRouteDisplayName(linkedRoute)}
                      </p>
                    </div>
                    <span className="rounded-xl bg-[#f5f8f7] px-3 py-1.5 text-xs font-bold tabular-eta text-slate-800">
                      {linkedRoute.stops.length} stops
                    </span>
                  </div>

                  <div data-testid="stop-timeline">
                    <StopTimeline
                      stops={timelineStops}
                      orientation="vertical"
                    />
                  </div>
                </div>
              </section>
            </div>
          </div>
        </section>

        {/* Mobile Fixed Bottom Navigation */}
        <nav
          aria-label="Parent portal navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
        >
          <div className="grid h-[68px] grid-cols-3 px-2">
            {(
              [
                { id: 'status', label: 'Live Map', icon: MapIcon },
                { id: 'alerts', label: 'Arrival Alert', icon: Bell },
                { id: 'stops', label: 'Stops', icon: Route },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition-colors ${
                    isActive ? 'text-[#6c1d45]' : 'text-slate-500'
                  }`}
                >
                  <Icon size={19} aria-hidden="true" />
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

export default ParentPortal;
