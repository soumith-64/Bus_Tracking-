'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Bell,
  BellRing,
  Bus,
  CheckCircle2,
  Clock,
  Gauge,
  KeyRound,
  LogOut,
  Map as MapIcon,
  MapPin,
  Navigation,
  RefreshCw,
  ShieldCheck,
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
  type NavItem,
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

type ParentSectionId = 'status' | 'map' | 'stops' | 'alerts';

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
        `Invite code "${cleaned}" was not found or has expired. Try demo code ${DEMO_INVITE_CODE}.`
      );
    }
  }, [ready, store, signInAsRole]);

  const parentProfile = useMemo(
    () => state.users.find((u) => u.role === 'parent') ?? null,
    [state.users]
  );

  // Resolve active parent link reactively from store so student route/stop changes sync live
  const activeLink = useMemo(() => {
    if (!linkedCode) return null;
    const now = Date.now();
    return (
      state.parentLinks.find(
        (link) =>
          link.code === linkedCode && link.active && link.expiresAt > now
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
        (n.expiresAt == null || n.expiresAt > now)
    );
  }, [linkedRoute, state.notices]);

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
          `Enter a valid 6-character code (letters A–Z and digits 0–9). Demo code: ${DEMO_INVITE_CODE}.`
        );
        return;
      }

      const verified = store.verifyParentCode(parsed.data);
      if (!verified) {
        setCodeError(
          `No active student bus found for code "${parsed.data}". Try the demo code ${DEMO_INVITE_CODE}.`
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
    [codeInput, store, signInAsRole, pushToast]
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
    [parentProfile, activeLink, store, pushToast]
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

  const handleRefresh = useCallback(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 350));
    setLastManualRefresh(Date.now());
  }, []);

  const handleNavigateSection = useCallback((item: NavItem) => {
    const id = item.id as ParentSectionId;
    setActiveTab(id);
    if (typeof document !== 'undefined') {
      const target = document.getElementById(`parent-${id}`);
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
    const alertBadge =
      activeTrip && activeTrip.activeDelayMinutes > 0 ? 1 : undefined;
    return [
      { id: 'status', label: 'Status', href: '#parent-status', icon: Bus },
      { id: 'map', label: 'Map', href: '#parent-map', icon: MapIcon },
      { id: 'stops', label: 'Stops', href: '#parent-stops', icon: MapPin },
      {
        id: 'alerts',
        label: 'Alerts',
        href: '#parent-alerts',
        icon: Bell,
        badgeCount: alertBadge,
      },
    ];
  }, [activeTrip]);

  if (!ready) {
    return (
      <BusRoadLoader
        size="fullscreen"
        label="Loading parent tracking view..."
      />
    );
  }

  // JOIN CARD STATE (No college email field at all)
  if (!activeLink || !linkedRoute) {
    return (
      <div className="flex min-h-screen flex-col bg-warm-grey text-charcoal dark:bg-asphalt-deep dark:text-road-white">
        <header className="border-b border-border-warm bg-surface dark:border-[#3A3F47] dark:bg-asphalt">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
            <div className="flex items-center gap-3">
              <Link
                href="/"
                aria-label="Back to home portals"
                className="flex h-9 w-9 items-center justify-center rounded-control border border-border-warm bg-warm-grey text-charcoal transition-colors hover:border-amber-bus dark:border-[#3A3F47] dark:bg-asphalt-deep dark:text-amber-bus"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>
              <div>
                <p className="font-display text-base font-bold leading-tight text-charcoal dark:text-road-white">
                  Smart College Bus Tracking
                </p>
                <p className="text-xs text-ink-muted dark:text-[#C9C5BC]">
                  Parent Read-Only Portal · {COLLEGE_NAME}
                </p>
              </div>
            </div>
            <ThemeToggle />
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-10 sm:px-6">
          <PageTransition transitionKey="parent-join">
            <Card padding="lg">
              <CardHeader className="mb-5">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-bus-soft px-2.5 py-1 text-xs font-semibold text-charcoal dark:bg-[#332A14] dark:text-amber-bus">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>No college email required</span>
                  </div>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-charcoal sm:text-3xl dark:text-road-white">
                    Track Your Child&apos;s College Bus
                  </h1>
                  <p className="text-sm text-ink-muted dark:text-[#C9C5BC]">
                    Enter the 6-character invite code generated by your child in the Student app to view live bus status, ETA, and campus arrival updates.
                  </p>
                </div>
              </CardHeader>

              <CardContent>
                <form onSubmit={handleJoinSubmit} className="space-y-4" noValidate>
                  <div>
                    <label
                      htmlFor="parent-code-input"
                      className="mb-1.5 block text-sm font-semibold text-charcoal dark:text-road-white"
                    >
                      Parent Invite Code
                    </label>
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
                      className="h-14 w-full rounded-control border-2 border-border-warm bg-warm-grey px-4 font-display text-xl font-bold tracking-[0.2em] text-charcoal placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal focus:border-amber-bus focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt-deep dark:text-road-white"
                    />
                    <p
                      id="parent-code-hint"
                      className="mt-2 text-xs text-ink-muted dark:text-[#C9C5BC]"
                    >
                      Ask your child to open <strong className="text-charcoal dark:text-road-white">Parent Share</strong> in their Student Portal for their 6-character code.
                    </p>
                  </div>

                  {codeError && (
                    <div
                      role="alert"
                      className="rounded-control border border-status-alert bg-[#FCECEB] px-3.5 py-2.5 text-sm font-medium text-status-alert dark:bg-[#351918] dark:text-[#FCA5A5]"
                    >
                      {codeError}
                    </div>
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    fullWidth
                    data-testid="parent-join-submit"
                    leftIcon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
                  >
                    Track Child&apos;s Bus
                  </Button>
                </form>

                {/* Helpful demo code strip */}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-control border border-border-warm bg-warm-grey px-4 py-3 text-xs dark:border-[#3A3F47] dark:bg-asphalt-deep">
                  <div>
                    <span className="font-semibold text-charcoal dark:text-road-white">
                      Demo invite code:{' '}
                    </span>
                    <span className="font-display text-sm font-bold tracking-widest text-charcoal dark:text-amber-bus">
                      {DEMO_INVITE_CODE}
                    </span>
                    <span className="block text-ink-muted dark:text-[#C9C5BC]">
                      OMR Express · Ananya Krishnan
                    </span>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setCodeInput(DEMO_INVITE_CODE);
                      setCodeError(null);
                    }}
                  >
                    Use {DEMO_INVITE_CODE}
                  </Button>
                </div>
              </CardContent>
            </Card>

            <div className="mt-6">
              <PrivacyNoteBanner variant="compact" privacyHref="/privacy" />
            </div>
          </PageTransition>
        </main>

        <AppFooter
          collegeName={COLLEGE_NAME}
          privacyHref="/privacy"
          transportContact={TRANSPORT_CONTACT}
        />
      </div>
    );
  }

  // LINKED PARENT LIVE VIEW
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
    state.updatedAt
  );

  const sidebarHeader = (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-charcoal text-amber-bus">
        <KeyRound className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="truncate font-display text-sm font-bold text-charcoal dark:text-road-white">
          Parent View
        </p>
        <p className="truncate text-xs text-ink-muted dark:text-[#A6ADB6]">
          {activeLink.studentName} · {activeLink.code}
        </p>
      </div>
    </div>
  );

  const sidebarFooter = (
    <div className="space-y-2.5">
      <Button
        variant="secondary"
        size="sm"
        fullWidth
        onClick={handleSwitchCode}
        leftIcon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
      >
        Switch Invite Code
      </Button>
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
        ariaLabel="Parent portal navigation"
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
                  {activeLink.studentName}&apos;s Bus
                </h1>
                <p className="truncate text-xs text-ink-muted dark:text-[#C9C5BC]">
                  Read-only · {getRouteDisplayName(linkedRoute)} · Code {activeLink.code}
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
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSwitchCode}
                className="md:hidden"
                aria-label="Switch invite code"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </Button>
              <div className="md:hidden">
                <ThemeToggle />
              </div>
            </div>
          </div>
        </header>

        <PullToRefreshBus
          onRefresh={handleRefresh}
          refreshingLabel="Updating child's bus location..."
          className="flex-1"
        >
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-5 sm:px-6 md:pb-10">
            <PageTransition transitionKey={`parent-linked-${activeLink.code}`}>
              {/* Read-only scope confirmation strip */}
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-card border border-border-warm bg-surface px-4 py-3 text-xs dark:border-[#3A3F47] dark:bg-asphalt">
                <div className="flex items-center gap-2">
                  <ShieldCheck
                    className="h-4 w-4 shrink-0 text-amber-bus"
                    aria-hidden="true"
                  />
                  <span className="text-charcoal dark:text-road-white">
                    <strong>Read-only Parent View</strong> — scoped strictly to{' '}
                    <strong>{activeLink.studentName}</strong> on{' '}
                    <strong>{getRouteDisplayName(linkedRoute)}</strong>.
                  </span>
                </div>
                <span
                  className={
                    isArrived
                      ? 'inline-flex items-center gap-1.5 rounded-full bg-[#E9F4EE] px-2.5 py-0.5 font-semibold text-status-ontime dark:bg-[#1B3025] dark:text-[#6EE7B7]'
                      : 'inline-flex items-center gap-1.5 rounded-full bg-amber-bus-soft px-2.5 py-0.5 font-semibold text-charcoal dark:bg-[#332A14] dark:text-amber-bus'
                  }
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {isArrived
                      ? 'Reached Anna Engineering College'
                      : 'En route to Anna Engineering College'}
                  </span>
                </span>
              </div>

              {/* Delay / Route Notice Banner */}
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

              {/* Responsive Split Layout */}
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Primary Column: Big Status Card + Prominent Reached College Alert + Stop Timeline */}
                <div className="space-y-6 lg:col-span-7">
                  {/* BIG STATUS CARD */}
                  <section
                    id="parent-status"
                    role="region"
                    aria-label="Bus Status"
                    data-testid="status-card"
                    className="scroll-mt-20 rounded-card border border-border-warm bg-surface p-5 sm:p-6 dark:border-[#3A3F47] dark:bg-asphalt"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-control bg-charcoal px-2.5 py-1 font-display text-xs font-bold tracking-wide text-amber-bus">
                          <Bus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{linkedRoute.code}</span>
                        </span>
                        <span className="text-sm font-semibold text-charcoal dark:text-road-white">
                          {getRouteDisplayName(linkedRoute)}
                        </span>
                        {assignedBus && (
                          <span className="text-xs font-medium text-ink-muted dark:text-[#C9C5BC]">
                            · {assignedBus.code}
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

                    {/* Hero Status & ETA */}
                    <div className="mt-5 flex flex-col justify-between gap-4 border-b border-border-warm pb-5 sm:flex-row sm:items-end dark:border-[#3A3F47]">
                      <div className="min-w-0 space-y-1.5">
                        <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#C9C5BC]">
                          Live Bus Status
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

                    {/* Progress / Arrived Door / Empty Gate */}
                    <div className="mt-5">
                      {!isTripRunning ? (
                        <EmptyGateState
                          title="Today’s bus trip has not started yet"
                          description={`${getRouteDisplayName(linkedRoute)} is scheduled to depart at ${linkedRoute.startTime}. Live tracking starts automatically when the driver begins the trip.`}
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
                          totalStops={linkedRoute.stops.length}
                          nextStopName={nextStopName}
                          destinationName="Anna Engineering College"
                          status={badge.status}
                        />
                      )}
                    </div>

                    {/* Telemetry footer */}
                    <div className="mt-5 grid grid-cols-2 gap-3 border-t border-border-warm pt-4 text-xs sm:grid-cols-3 dark:border-[#3A3F47]">
                      <div className="flex items-center gap-2 text-ink-muted dark:text-[#C9C5BC]">
                        <MapPin className="h-4 w-4 shrink-0 text-amber-bus" aria-hidden="true" />
                        <div className="min-w-0">
                          <span className="block text-[11px] uppercase tracking-wider">
                            Boarding stop
                          </span>
                          <span className="block truncate font-semibold text-charcoal dark:text-road-white">
                            {linkedStop?.name ?? 'Assigned stop'}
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

                  {/* PROMINENT REACHED COLLEGE ALERT TOGGLE */}
                  <section id="parent-alerts" className="scroll-mt-20">
                    <Card>
                      <CardHeader>
                        <div>
                          <CardTitle>Campus Arrival Alert</CardTitle>
                          <p className="mt-0.5 text-xs text-ink-muted dark:text-[#C9C5BC]">
                            Get peace of mind the moment your child&apos;s bus reaches college.
                          </p>
                        </div>
                        <BellRing
                          className="h-5 w-5 shrink-0 text-amber-bus"
                          aria-hidden="true"
                        />
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div data-testid="parent-reached-college-toggle">
                          <TurnSignalToggle
                            label="Reached college"
                            description="Send an immediate notification when the bus arrives at Anna Engineering College Main Gate."
                            checked={reachedCollegeAlertEnabled}
                            onChange={handleToggleReachedCollege}
                          />
                        </div>

                        <Button
                          variant={pushPermission === 'granted' ? 'secondary' : 'charcoal'}
                          size="md"
                          fullWidth
                          onClick={() => void handleEnablePush()}
                          leftIcon={<Bell className="h-4 w-4" aria-hidden="true" />}
                        >
                          {pushPermission === 'granted'
                            ? 'Arrival Push Notifications Enabled'
                            : pushPermission === 'denied'
                              ? 'Browser Notifications Blocked (Retry)'
                              : 'Enable Browser Arrival Alerts'}
                        </Button>

                        {routeNotices.length > 0 && (
                          <div className="border-t border-border-warm pt-3 dark:border-[#3A3F47]">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#C9C5BC]">
                              Transport Office Notices
                            </h3>
                            <ul className="mt-2 space-y-2">
                              {routeNotices.slice(0, 2).map((notice) => (
                                <li
                                  key={notice.id}
                                  className="rounded-control border border-border-warm bg-warm-grey px-3 py-2 text-xs dark:border-[#3A3F47] dark:bg-asphalt-deep"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-charcoal dark:text-road-white">
                                      {notice.title}
                                    </span>
                                    <span className="shrink-0 text-[11px] tabular-eta text-ink-muted dark:text-[#A6ADB6]">
                                      {formatShortTime(notice.createdAt)}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-ink-muted dark:text-[#C9C5BC]">
                                    {notice.message}
                                  </p>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </section>
                </div>

                {/* Secondary Column: Live Map + Read-Only Stop Timeline */}
                <div className="space-y-6 lg:col-span-5">
                  {/* LIVE ROUTE MAP */}
                  <section id="parent-map" className="scroll-mt-20">
                    <Card padding="none" className="overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-warm px-4 py-3 dark:border-[#3A3F47]">
                        <div>
                          <h2 className="font-display text-base font-bold text-charcoal dark:text-road-white">
                            Live Bus Map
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
                            routePath={linkedRoute.polyline}
                            coveredPath={coveredPath}
                            bus={busMarker}
                            userStopId={stopId}
                            selectedStopId={stopId}
                            followBus={followBus}
                            heightClassName="h-[340px] sm:h-[380px]"
                            ariaLabel="Interactive child bus route map"
                          />
                        </div>
                      </div>
                    </Card>
                  </section>

                  {/* READ-ONLY STOP TIMELINE */}
                  <section id="parent-stops" className="scroll-mt-20">
                    <Card>
                      <CardHeader>
                        <div>
                          <CardTitle>Route Stops</CardTitle>
                          <p className="mt-0.5 text-xs text-ink-muted dark:text-[#C9C5BC]">
                            Live arrival estimates along {getRouteDisplayName(linkedRoute)}
                          </p>
                        </div>
                        <span className="rounded-control bg-warm-grey px-2.5 py-1 text-xs font-semibold tabular-eta text-charcoal dark:bg-asphalt-deep dark:text-road-white">
                          {linkedRoute.stops.length} stops
                        </span>
                      </CardHeader>
                      <CardContent>
                        <div data-testid="stop-timeline">
                          <StopTimeline
                            stops={timelineStops}
                            orientation="vertical"
                          />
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

export default ParentPortal;
