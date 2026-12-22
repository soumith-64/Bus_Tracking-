'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Bell,
  BellRing,
  Bus,
  BusFront,
  CheckCircle2,
  Clock,
  Crosshair,
  Gauge,
  KeyRound,
  Languages,
  LogOut,
  Map as MapIcon,
  MapPin,
  Navigation,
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
  EmptyGateState,
  InstallAppButton,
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
import { CornerNotificationTicker } from '@/components/CornerNotificationTicker';
import {
  buildBusMarker,
  buildCoveredPath,
  buildMapStops,
  buildTimelineStops,
  formatClockTime,
  formatShortTime,
  getHeadlineStatusText,
  getRouteDisplayName,
  mapTripToBadge,
  resolveActiveBanner,
  resolveDisplayEta,
} from '@/student/routeFormatting';

type ParentSectionId = 'status' | 'stops' | 'alerts';
type PortalLocale = 'en' | 'ta';

const CAMPUS_NAME = 'PSG iTech, Coimbatore';
const CAMPUS_SHORT = 'PSG iTech';
const TRANSPORT_OFFICE_CONTACT = 'Transport Office · transport@psgitech.ac.in';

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

function getStatusPillStyle(
  status: ReturnType<typeof mapTripToBadge>['status'],
): string {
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
  const router = useRouter();
  const {
    state,
    store,
    ready,
    userLocation,
    refreshUserLocation,
    signInAsRole,
    signOut,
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
  const [localReachedAlert, setLocalReachedAlert] = useState(true);
  const [dismissedBannerTitle, setDismissedBannerTitle] = useState<string | null>(
    null,
  );

  const prevReachedRef = useRef<boolean | null>(null);
  const prevDelayRef = useRef<number | null>(null);

  // Track connectivity & push permission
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

  // Support deep link /parent?code=XXXXXX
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
      setCodeError(`Invite code "${cleaned}" was not found or has expired.`);
    }
  }, [ready, store, signInAsRole]);

  const parentProfile = useMemo(
    () => state.users.find((u) => u.role === 'parent') ?? null,
    [state.users],
  );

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
    if (!busId) return null;
    return state.buses.find((b) => b.id === busId) ?? null;
  }, [linkedRoute, activeTrip?.busId, state.buses]);

  const assignedDriver = useMemo(() => {
    if (!linkedRoute) return null;
    const driverId = activeTrip?.driverId ?? linkedRoute.assignedDriverId;
    if (!driverId) return null;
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

  const reachedCollegeAlertEnabled =
    parentProfile?.notifications.reachedCollege ?? localReachedAlert;

  // Notify parent on campus arrival or delay transitions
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
        title: `${activeLink.studentName}’s bus reached ${CAMPUS_SHORT}`,
        body: `${assignedBus?.code ?? 'Bus'} arrived at campus.`,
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
        body: activeTrip.activeDelayNote || 'Live ETAs updated.',
        severity:
          activeTrip.activeDelayReason === 'breakdown' ? 'alert' : 'delay',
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
        setCodeError('Enter a valid 6-character invite code.');
        return;
      }

      const verified = store.verifyParentCode(parsed.data);
      if (!verified) {
        setCodeError(
          `No active bus found for invite code "${parsed.data}".`,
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
        body: `Live tracking active for ${verified.studentName}.`,
        severity: 'info',
      });
    },
    [codeInput, store, signInAsRole, pushToast],
  );

  const handleSignOut = useCallback(() => {
    setLinkedCode(null);
    signOut();
    router.replace('/');
  }, [signOut, router]);

  const handleLocateMe = useCallback(() => {
    refreshUserLocation();
    pushToast({
      title:
        locale === 'ta'
          ? 'உங்கள் இடம் புதுப்பிக்கப்படுகிறது'
          : 'Updating your location',
      body:
        locale === 'ta'
          ? 'வரைபடத்தில் உங்கள் GPS இடம் காட்டப்படும்.'
          : 'Centering live GPS marker on the map.',
      severity: 'info',
    });
  }, [refreshUserLocation, pushToast, locale]);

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
          : 'Reached college alert off',
        body: checked
          ? `You will be alerted when the bus reaches ${CAMPUS_SHORT}.`
          : 'Campus arrival notifications paused.',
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
        title: 'Arrival push enabled',
        body: `Alerts active for ${CAMPUS_SHORT} arrival.`,
        severity: 'info',
      });
    } else if (result === 'denied') {
      pushToast({
        title: 'Notifications blocked',
        body: 'Allow notifications in browser settings.',
        severity: 'delay',
      });
    } else {
      pushToast({
        title: 'In-app alerts active',
        body: 'Arrival updates appear live on this page.',
        severity: 'info',
      });
    }
  }, [requestNotificationPermission, pushToast]);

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
        label="Loading parent portal..."
      />
    );
  }

  // =========================================================================
  // 1. CLEAN MINIMAL INVITE-CODE JOIN SCREEN (Zero Demo Copy, Zero Email Input)
  // =========================================================================
  if (!activeLink || !linkedRoute) {
    return (
      <div className="flex min-h-[100svh] flex-col bg-[#f1f6f4] text-slate-950">
        <main className="flex flex-1 items-center justify-center p-5 md:p-10">
          <div className="w-full max-w-md rounded-[30px] border border-white bg-white p-6 shadow-2xl shadow-slate-900/10 md:p-9">
            <div className="mb-6 flex items-center justify-between">
              <Link href="/">
                <Brand />
              </Link>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700">
                <ShieldCheck size={13} aria-hidden="true" />
                Read-Only
              </span>
            </div>

            <h1 className="text-2xl font-extrabold tracking-[-0.04em] text-slate-950 sm:text-3xl">
              Parent Tracking
            </h1>
            <p className="mt-1.5 text-sm text-slate-500">
              Enter your child&apos;s 6-character invite code to track their bus
              live.
            </p>

            <form
              onSubmit={handleJoinSubmit}
              className="mt-6 space-y-4"
              noValidate
            >
              <div>
                <label
                  htmlFor="parent-code-input"
                  className="block text-xs font-bold uppercase tracking-[0.14em] text-slate-500"
                >
                  Invite Code
                </label>
                <div className="mt-2 flex h-[54px] items-center gap-3 rounded-2xl border border-slate-200 bg-[#f5f8f7] px-4 focus-within:border-[#6c1d45] focus-within:bg-white">
                  <KeyRound
                    size={18}
                    className="shrink-0 text-slate-400"
                    aria-hidden="true"
                  />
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
                    placeholder="6-character code"
                    className="h-full flex-1 bg-transparent text-base font-extrabold uppercase tracking-[0.2em] text-slate-950 outline-none placeholder:text-xs placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400"
                  />
                </div>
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
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-5 text-sm font-bold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637]"
              >
                <span>Track Bus</span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </form>

            <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
              <Link
                href="/"
                className="font-bold text-slate-600 transition-colors hover:text-slate-950"
              >
                ← Back to sign in
              </Link>
              <Link
                href="/privacy"
                className="font-semibold text-emerald-700 underline underline-offset-2"
              >
                Privacy
              </Link>
            </div>
          </div>
        </main>

        <AppFooter
          collegeName={CAMPUS_NAME}
          privacyHref="/privacy"
          transportContact={TRANSPORT_OFFICE_CONTACT}
        />
      </div>
    );
  }

  // =========================================================================
  // 2. LINKED PARENT LIVE VIEW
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

  const lastUpdatedTs = Math.max(activeTrip?.updatedAt ?? 0, state.updatedAt);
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
            FULL-BLEED MAPLIBRE GL HERO STAGE
        ============================================================ */}
        <section
          aria-label="Child live bus map and status"
          className="relative w-full md:h-[100svh] md:min-h-[760px]"
        >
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
                userLocation={userLocation}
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
            <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-3 pt-3 sm:px-5 sm:pt-4 md:px-7 md:pt-6">
              <Link
                href="/"
                className="pointer-events-auto flex min-w-0 items-center gap-2 rounded-2xl bg-white/95 p-2 pr-3 shadow-lg shadow-slate-900/10 backdrop-blur-xl transition-transform hover:-translate-y-0.5 md:px-3"
              >
                <span className="flex items-center gap-2 md:hidden">
                  <Brand compact />
                  <span className="truncate text-sm font-extrabold tracking-[-0.04em] text-[#6c1d45]">
                    PSGiTech
                  </span>
                </span>
                <span className="hidden md:inline-flex">
                  <Brand />
                </span>
              </Link>

              <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
                {!isOnline && (
                  <span
                    role="status"
                    className="hidden items-center gap-1.5 rounded-full bg-amber-50/95 px-3 py-2 text-xs font-bold text-amber-800 shadow-lg shadow-slate-900/10 backdrop-blur-xl sm:inline-flex"
                  >
                    <WifiOff size={14} aria-hidden="true" />
                    <span>Offline</span>
                  </span>
                )}

                <button
                  type="button"
                  onClick={handleLocateMe}
                  aria-label="My location"
                  title={isTamil ? 'என் இடம்' : 'My location'}
                  className={`icon-button shadow-lg shadow-slate-900/10 backdrop-blur-xl ${
                    userLocation
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/95 text-slate-900'
                  }`}
                >
                  <Crosshair size={18} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => setFollowBus((prev) => !prev)}
                  aria-label={
                    followBus ? 'Stop following bus' : 'Follow bus on map'
                  }
                  title={followBus ? 'Following bus' : 'Follow bus'}
                  className={`icon-button hidden shadow-lg shadow-slate-900/10 backdrop-blur-xl sm:inline-grid ${
                    followBus
                      ? 'bg-[#6c1d45] text-white'
                      : 'bg-white/95 text-slate-900'
                  }`}
                >
                  <Navigation size={18} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setLocale((prev) => (prev === 'en' ? 'ta' : 'en'))
                  }
                  aria-label={
                    isTamil
                      ? 'Switch language to English'
                      : 'Switch language to Tamil'
                  }
                  title={isTamil ? 'English' : 'தமிழ்'}
                  className="icon-button relative hidden bg-white/95 text-slate-900 shadow-lg shadow-slate-900/10 backdrop-blur-xl md:inline-grid"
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
                  title={isTamil ? 'வருகை அறிவிப்பு' : 'Arrival alerts'}
                  className="icon-button relative bg-white/95 text-slate-900 shadow-lg shadow-slate-900/10 backdrop-blur-xl"
                >
                  <Bell size={19} aria-hidden="true" />
                  <span
                    aria-hidden="true"
                    className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white"
                  />
                </button>

                <InstallAppButton
                  compact
                  className="hidden shadow-lg shadow-slate-900/10 sm:inline-flex"
                />

                <button
                  type="button"
                  data-testid="logout-btn"
                  onClick={handleSignOut}
                  aria-label="Sign out"
                  title={isTamil ? 'வெளியேறு' : 'Sign out'}
                  className="icon-button bg-white/95 text-slate-900 shadow-lg shadow-slate-900/10 backdrop-blur-xl hover:text-rose-700"
                >
                  <LogOut size={18} aria-hidden="true" />
                </button>

                <div
                  aria-label="Parent Read-Only View"
                  title={activeLink.studentName}
                  className="grid h-10 w-10 place-items-center rounded-full bg-[#6c1d45] text-xs font-bold text-white shadow-lg shadow-[#6c1d45]/25"
                >
                  PR
                </div>
              </div>
            </header>

            {/* Compact Top-Corner Flashing & Moving Notification Ticker */}
            {activeBanner && dismissedBannerTitle !== activeBanner.title && (
              <div className="pointer-events-none absolute right-3 top-16 z-20 sm:right-16 sm:top-20">
                <CornerNotificationTicker
                  testId="delay-banner"
                  role="alert"
                  severity={
                    activeBanner.severity === 'delayed'
                      ? 'delay'
                      : activeBanner.severity
                  }
                  title={activeBanner.title}
                  message={activeBanner.message}
                  onDismiss={() => setDismissedBannerTitle(activeBanner.title)}
                />
              </div>
            )}

            {/* Floating Live Map Pill */}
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
                {isTamil ? 'நேரடி வரைபடம்' : 'Live map'} ·{' '}
                {assignedBus?.code ?? linkedRoute.code}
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
              {/* Greeting + LIVE Pill */}
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold uppercase tracking-[0.16em] text-[#6c1d45]">
                    {isTamil
                      ? `காலை வணக்கம் · ${activeLink.code}`
                      : `Good morning · ${activeLink.code}`}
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

              {/* Campus Arrival Chip */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#f5f8f7] px-3.5 py-2.5 text-xs">
                <span className="truncate font-bold text-slate-700">
                  {getRouteDisplayName(linkedRoute)} ·{' '}
                  {linkedStop?.name ?? 'Boarding Stop'}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    isArrived
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  <CheckCircle2 size={12} aria-hidden="true" />
                  <span>
                    {isArrived
                      ? isTamil
                        ? 'கல்லூரி வந்தடைந்தது'
                        : 'Reached college'
                      : isTamil
                        ? 'வழியில் உள்ளது'
                        : 'En route'}
                  </span>
                </span>
              </div>

              {/* Live Student Bus Attendance Badge for Parents */}
              {(() => {
                const childAttendance = (state.attendance ?? []).find(
                  (a) =>
                    a.studentUid === activeLink.studentUid ||
                    a.studentName.toLowerCase() ===
                      activeLink.studentName.toLowerCase(),
                );
                if (!childAttendance) return null;
                const inBus = childAttendance.status === 'in_bus';
                return (
                  <div
                    className={`mt-2.5 flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 text-xs ${
                      inBus
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 bg-slate-100 text-slate-800'
                    }`}
                  >
                    <span className="font-extrabold">
                      {inBus
                        ? `${activeLink.studentName} is In Bus ${childAttendance.busCode}`
                        : `${activeLink.studentName} Left Bus ${childAttendance.busCode}`}
                    </span>
                    <span className="shrink-0 font-bold tabular-eta">
                      {formatShortTime(
                        inBus
                          ? childAttendance.boardedAt
                          : (childAttendance.leftAt ?? childAttendance.updatedAt),
                      )}
                    </span>
                  </div>
                );
              })()}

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
                    {isTamil ? 'ஒதுக்கப்பட்ட பேருந்து' : 'ALLOCATED BUS'}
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

                {/* Bus + Speed + Progress */}
                <div className="relative mt-4 border-t border-white/10 pt-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#8d285b] text-white shadow-md shadow-[#6c1d45]/30">
                        <BusFront size={19} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">
                          {assignedBus?.code ?? 'Bus'} ·{' '}
                          {getRouteDisplayName(linkedRoute)}
                        </p>
                        <p className="truncate text-[11px] font-medium text-slate-400">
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

                  <div className="mt-4">
                    {!isTripRunning ? (
                      <EmptyGateState
                        title="No active trip"
                        description={`Departure: ${linkedRoute.startTime}`}
                        className="px-4 py-4"
                      />
                    ) : isArrived ? (
                      <ArrivedDoorAnimation
                        arrived={true}
                        stopName={`${CAMPUS_SHORT} Main Gate`}
                        busNumber={assignedBus?.code}
                        className="p-4"
                      />
                    ) : (
                      <StatusRoadProgress
                        progress={statusSummary.progressPercent / 100}
                        completedStops={completedStopsCount}
                        totalStops={linkedRoute.stops.length}
                        nextStopName={nextStopName}
                        destinationName={CAMPUS_SHORT}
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
            </div>
          </div>
        </section>

        {/* ============================================================
            DETAIL SECTIONS: REACHED COLLEGE ALERT + READ-ONLY TIMELINE
        ============================================================ */}
        <section
          aria-label="Campus arrival alerts and read-only stop timeline"
          className="bg-[#f5f8f7] px-4 py-8 sm:px-6 md:py-10"
        >
          <div className="mx-auto max-w-6xl">
            <div className="grid gap-6 lg:grid-cols-12">
              {/* LEFT: CAMPUS ARRIVAL ALERT */}
              <section
                id="parent-alerts"
                className="scroll-mt-6 space-y-6 lg:col-span-5"
              >
                <div className="rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <h2 className="text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                      {isTamil ? 'வருகை அறிவிப்பு' : 'Campus Arrival Alert'}
                    </h2>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                      <BellRing size={19} aria-hidden="true" />
                    </span>
                  </div>

                  <div data-testid="parent-reached-college-toggle">
                    <TurnSignalToggle
                      label={isTamil ? 'கல்லூரி வந்தடைந்தது' : 'Reached college'}
                      description={`Notify when the bus arrives at ${CAMPUS_SHORT}.`}
                      checked={reachedCollegeAlertEnabled}
                      onChange={handleToggleReachedCollege}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleEnablePush()}
                    className={`mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-xs font-extrabold transition-colors ${
                      pushPermission === 'granted'
                        ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'bg-slate-950 text-white hover:bg-slate-800'
                    }`}
                  >
                    <Bell size={15} aria-hidden="true" />
                    <span>
                      {pushPermission === 'granted'
                        ? 'Push Alerts Enabled'
                        : pushPermission === 'denied'
                          ? 'Notifications Blocked (Retry)'
                          : 'Enable Arrival Alerts'}
                    </span>
                  </button>

                  {routeNotices.length > 0 && (
                    <div className="mt-5 border-t border-slate-100 pt-4">
                      <h3 className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                        Notices
                      </h3>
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
                            <p className="mt-1 text-slate-600">
                              {notice.message}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Assigned Bus Summary */}
                <div className="rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm">
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-2xl bg-[#f5f8f7] p-3">
                      <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <Bus
                          size={13}
                          className="text-[#6c1d45]"
                          aria-hidden="true"
                        />
                        Bus
                      </span>
                      <p className="mt-1 font-bold text-slate-900">
                        {assignedBus?.code ?? '—'}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#f5f8f7] p-3">
                      <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <User
                          size={13}
                          className="text-[#6c1d45]"
                          aria-hidden="true"
                        />
                        Driver
                      </span>
                      <p className="mt-1 truncate font-bold text-slate-900">
                        {assignedDriver?.name ?? '—'}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#f5f8f7] p-3">
                      <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <MapPin
                          size={13}
                          className="text-[#6c1d45]"
                          aria-hidden="true"
                        />
                        Boarding Stop
                      </span>
                      <p className="mt-1 truncate font-bold text-slate-900">
                        {linkedStop?.name ?? '—'}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#f5f8f7] p-3">
                      <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <Clock
                          size={13}
                          className="text-[#6c1d45]"
                          aria-hidden="true"
                        />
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
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <h2 className="text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                        {isTamil ? 'வழித்தட நிறுத்தங்கள்' : 'Route Stops'}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {getRouteDisplayName(linkedRoute)} · Read-only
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

        {/* Mobile Bottom Navigation */}
        <nav
          aria-label="Parent portal navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
        >
          <div className="grid h-[68px] grid-cols-3 px-2">
            {(
              [
                { id: 'status', label: 'Map', icon: MapIcon },
                { id: 'alerts', label: 'Alert', icon: Bell },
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
        collegeName={CAMPUS_NAME}
        privacyHref="/privacy"
        transportContact={TRANSPORT_OFFICE_CONTACT}
      />
    </div>
  );
}

export default ParentPortal;
