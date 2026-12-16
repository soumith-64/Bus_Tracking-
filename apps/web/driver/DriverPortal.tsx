'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  BatteryCharging,
  Bus,
  CheckCircle2,
  Clock,
  CloudRain,
  Gauge,
  MapPinOff,
  Navigation,
  Pause,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
  Square,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import {
  haversineDistanceKm,
  samplePointAlongPolyline,
  snapToRoute,
  type DelayReason,
  type PushLocationInput,
  type StopEta,
  type Trip,
} from '@bus-track/shared';
import {
  AppFooter,
  BusRoadLoader,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DelayBanner,
  DriverEngineButton,
  EmptyGateState,
  PageTransition,
  PrivacyNoteBanner,
  StatusBadge,
  ThemeToggle,
  TurnSignalToggle,
  type BusStatus,
} from '@bus-track/ui';
import { useBusData } from '@/lib/busDataContext';
import {
  DRIVER_GPS_THROTTLE_MS,
  getOfflineGpsQueue,
  STATIONARY_AUTO_PAUSE_MS,
  STATIONARY_SPEED_THRESHOLD_KMH,
  StationaryThrottleTracker,
  type OfflineQueueFlushResult,
  type OfflineQueueSnapshot,
  type QueuedGpsFix,
} from './offlineQueue';

const COLLEGE_NAME =
  process.env.NEXT_PUBLIC_COLLEGE_NAME || 'Anna Engineering College, Chennai';
const TRANSPORT_EMAIL =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_EMAIL || 'transport@annaeng.edu.in';
const TRANSPORT_PHONE =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_PHONE || '+91 44 2235 8400';

const AUTO_GPS_PULSE_MS = 4_000;
const AUTO_PULSE_STEP_METERS = 180;
const MANUAL_ADVANCE_STEP_METERS = 450;
const DELAY_MINUTE_PRESETS = [10, 15, 20, 30] as const;

interface DelayPresetOption {
  reason: DelayReason;
  label: string;
  description: string;
  testId: string;
  icon: React.ComponentType<{ className?: string }>;
}

const DELAY_PRESETS: readonly DelayPresetOption[] = [
  {
    reason: 'traffic',
    label: 'Traffic',
    description: 'Heavy junction or signal congestion',
    testId: 'delay-reason-traffic',
    icon: AlertTriangle,
  },
  {
    reason: 'breakdown',
    label: 'Breakdown',
    description: 'Mechanical or tyre inspection stop',
    testId: 'delay-reason-breakdown',
    icon: Wrench,
  },
  {
    reason: 'weather',
    label: 'Weather',
    description: 'Heavy rain or waterlogging ahead',
    testId: 'delay-reason-weather',
    icon: CloudRain,
  },
  {
    reason: 'roadblock',
    label: 'Roadblock',
    description: 'Diversion, roadwork, or blocked lane',
    testId: 'delay-reason-roadblock',
    icon: Ban,
  },
];

function mapTripToBadgeStatus(trip: Trip | null): BusStatus {
  if (!trip) return 'idle';
  switch (trip.status) {
    case 'active':
      return 'on_time';
    case 'delayed':
      return trip.activeDelayReason === 'breakdown' ? 'breakdown' : 'delayed';
    case 'arrived':
      return 'arrived';
    case 'ended':
      return 'ended';
    case 'paused':
    case 'scheduled':
    default:
      return 'idle';
  }
}

function getBadgeLabel(trip: Trip | null): string {
  if (!trip) return 'Not started';
  switch (trip.status) {
    case 'active':
      return 'On time';
    case 'delayed':
      return trip.activeDelayMinutes > 0
        ? `Delayed +${trip.activeDelayMinutes}m`
        : 'Delayed';
    case 'paused':
      return 'Paused';
    case 'arrived':
      return 'Reached college';
    case 'ended':
      return 'Trip ended';
    case 'scheduled':
    default:
      return 'Scheduled';
  }
}

function formatClockTime(ts: number | null | undefined): string {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '—';
  }
}

export function DriverPortal() {
  const { state, store, ready, pushToast } = useBusData();

  const [selectedDriverId, setSelectedDriverId] = useState<string>('driver-1');
  const [delayPanelOpen, setDelayPanelOpen] = useState(false);
  const [selectedDelayReason, setSelectedDelayReason] =
    useState<DelayReason>('traffic');
  const [selectedDelayMinutes, setSelectedDelayMinutes] = useState<number>(15);
  const [delayNote, setDelayNote] = useState('');

  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(true);
  const [simulateOffline, setSimulateOffline] = useState<boolean>(false);
  const [stationaryPaused, setStationaryPaused] = useState<boolean>(false);
  const [stationaryDurationSec, setStationaryDurationSec] = useState<number>(0);
  const [gpsSourceLabel, setGpsSourceLabel] = useState<string>(
    'Route GPS simulator ready'
  );
  const [lastGpsAccuracyM, setLastGpsAccuracyM] = useState<number | null>(null);

  const offlineQueue = useMemo(() => getOfflineGpsQueue(), []);
  const [queueSnapshot, setQueueSnapshot] = useState<OfflineQueueSnapshot>(() =>
    offlineQueue.getSnapshot()
  );

  const stationaryTrackerRef = useRef<StationaryThrottleTracker>(
    new StationaryThrottleTracker({
      throttleMs: DRIVER_GPS_THROTTLE_MS,
      stationarySpeedKmh: STATIONARY_SPEED_THRESHOLD_KMH,
      stationaryPauseAfterMs: STATIONARY_AUTO_PAUSE_MS,
    })
  );
  const geoWatchIdRef = useRef<number | null>(null);
  const autoPulseTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const offlineSimDistanceKmRef = useRef<number | null>(null);

  const selectedDriver = useMemo(() => {
    return (
      state.drivers.find((d) => d.id === selectedDriverId) ??
      state.drivers[0] ??
      null
    );
  }, [selectedDriverId, state.drivers]);

  const assignedRoute = useMemo(() => {
    if (!selectedDriver) return state.routes[0] ?? null;
    return (
      state.routes.find((r) => r.id === selectedDriver.assignedRouteId) ??
      state.routes.find((r) => r.assignedDriverId === selectedDriver.id) ??
      state.routes[0] ??
      null
    );
  }, [selectedDriver, state.routes]);

  const assignedBus = useMemo(() => {
    if (!selectedDriver && !assignedRoute) return state.buses[0] ?? null;
    const busId = selectedDriver?.assignedBusId ?? assignedRoute?.assignedBusId;
    return (
      state.buses.find((b) => b.id === busId) ??
      state.buses[0] ??
      null
    );
  }, [assignedRoute, selectedDriver, state.buses]);

  const activeTrip = useMemo<Trip | null>(() => {
    if (!assignedRoute) return null;
    return state.trips.find((t) => t.routeId === assignedRoute.id) ?? null;
  }, [assignedRoute, state.trips]);

  const isGpsSharingLive = Boolean(
    activeTrip &&
      activeTrip.sharingLocation &&
      (activeTrip.status === 'active' || activeTrip.status === 'delayed')
  );
  const isTripPaused = activeTrip?.status === 'paused';
  const hasOpenTrip = Boolean(
    activeTrip &&
      (activeTrip.status === 'active' ||
        activeTrip.status === 'delayed' ||
        activeTrip.status === 'paused')
  );
  const canEndTrip = Boolean(
    activeTrip &&
      (activeTrip.status === 'active' ||
        activeTrip.status === 'delayed' ||
        activeTrip.status === 'paused' ||
        activeTrip.status === 'arrived')
  );

  const isEffectivelyOffline = !isBrowserOnline || simulateOffline;
  const isEffectivelyOfflineRef = useRef<boolean>(isEffectivelyOffline);
  isEffectivelyOfflineRef.current = isEffectivelyOffline;

  const stopTrackingLoops = useCallback(() => {
    if (autoPulseTimerRef.current !== null) {
      clearInterval(autoPulseTimerRef.current);
      autoPulseTimerRef.current = null;
    }
    if (
      geoWatchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator
    ) {
      try {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
      } catch {
        // Ignore clearWatch errors in restricted environments
      }
      geoWatchIdRef.current = null;
    }
  }, []);

  const sendQueuedItem = useCallback(
    (item: QueuedGpsFix): boolean => {
      if (isEffectivelyOfflineRef.current) {
        return false;
      }
      const trip = store.getState().trips.find((t) => t.id === item.tripId);
      if (!trip || !trip.sharingLocation) {
        // Trip already ended; drop stale queued fix cleanly
        return true;
      }
      const updated = store.pushLocationFix(item.tripId, item.fix);
      return updated !== null;
    },
    [store]
  );

  // Initialize IndexedDB/localStorage offline queue and browser online listeners
  useEffect(() => {
    void offlineQueue.init();
    const unsubQueue = offlineQueue.subscribe((snap: OfflineQueueSnapshot) => {
      setQueueSnapshot(snap);
    });

    if (typeof window !== 'undefined') {
      setIsBrowserOnline(window.navigator.onLine);
    }

    const handleOnline = () => setIsBrowserOnline(true);
    const handleOffline = () => setIsBrowserOnline(false);

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
    }

    const detachReconnect = offlineQueue.attachReconnectFlush(
      sendQueuedItem,
      () => !isEffectivelyOfflineRef.current
    );

    return () => {
      unsubQueue();
      detachReconnect();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
    };
  }, [offlineQueue, sendQueuedItem]);

  // Automatically flush queued fixes with exponential backoff when connectivity resumes
  useEffect(() => {
    if (!isEffectivelyOffline && queueSnapshot.count > 0 && !queueSnapshot.flushing) {
      void offlineQueue
        .flushWithBackoff(sendQueuedItem, () => !isEffectivelyOfflineRef.current)
        .then((res: OfflineQueueFlushResult) => {
          if (res.flushedCount > 0) {
            offlineSimDistanceKmRef.current = null;
            pushToast({
              title: 'Offline GPS queue synced',
              body: `Uploaded ${res.flushedCount} queued location update${res.flushedCount === 1 ? '' : 's'}.`,
              severity: 'info',
            });
          }
        });
    }
  }, [
    isEffectivelyOffline,
    offlineQueue,
    pushToast,
    queueSnapshot.count,
    queueSnapshot.flushing,
    sendQueuedItem,
  ]);

  const buildSyntheticStepFix = useCallback(
    (trip: Trip, stepMeters: number): PushLocationInput | null => {
      const route = store.getState().routes.find((r) => r.id === trip.routeId);
      if (!route || route.polyline.length < 2) return null;

      let baseDistKm = offlineSimDistanceKmRef.current;
      if (baseDistKm === null) {
        if (trip.currentLocation) {
          baseDistKm = snapToRoute(
            { lat: trip.currentLocation.lat, lng: trip.currentLocation.lng },
            route.polyline
          ).distanceFromStartKm;
        } else {
          baseDistKm = 0;
        }
      }

      const nextDistKm = baseDistKm + stepMeters / 1000;
      offlineSimDistanceKmRef.current = nextDistKm;
      const sampled = samplePointAlongPolyline(route.polyline, nextDistKm);

      return {
        lat: sampled.point.lat,
        lng: sampled.point.lng,
        speedKmh: trip.activeDelayMinutes > 0 ? 16 : 30,
        headingDeg: sampled.bearingDeg,
        accuracyM: 8,
        stationary: false,
        ts: Date.now(),
      };
    },
    [store]
  );

  const activeTripId = activeTrip?.id ?? null;

  // Automatic 4-second live GPS pulse + throttled browser geolocation watch while trip is active
  useEffect(() => {
    stopTrackingLoops();

    if (!isGpsSharingLive || !activeTripId || !assignedRoute) {
      return;
    }

    const tripId = activeTripId;
    const routeOrigin = assignedRoute.stops[0]?.location ?? null;

    if (
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator &&
      typeof navigator.geolocation.watchPosition === 'function'
    ) {
      try {
        geoWatchIdRef.current = navigator.geolocation.watchPosition(
          (position) => {
            const { latitude, longitude, speed, heading, accuracy } =
              position.coords;
            const speedKmh =
              typeof speed === 'number' && Number.isFinite(speed) && speed >= 0
                ? speed * 3.6
                : 24;
            const nowTs = Date.now();
            const evaluation = stationaryTrackerRef.current.evaluate(
              speedKmh,
              nowTs
            );

            setStationaryPaused(evaluation.isStationaryPaused);
            setStationaryDurationSec(
              Math.round(evaluation.stationaryDurationMs / 1000)
            );
            setLastGpsAccuracyM(
              Number.isFinite(accuracy) ? Math.round(accuracy) : 12
            );

            if (!evaluation.shouldSend) {
              return;
            }

            // Use real device coordinates when physically within 50 km of the campus corridor
            const isNearCorridor =
              routeOrigin !== null &&
              haversineDistanceKm(routeOrigin, {
                lat: latitude,
                lng: longitude,
              }) <= 50;

            if (!isNearCorridor) {
              setGpsSourceLabel('Route GPS simulator active (off-campus test)');
              return;
            }

            setGpsSourceLabel('Live device GPS active');
            const fix: PushLocationInput = {
              lat: latitude,
              lng: longitude,
              speedKmh: Math.round(speedKmh * 10) / 10,
              headingDeg:
                typeof heading === 'number' && Number.isFinite(heading) && heading >= 0
                  ? heading
                  : undefined,
              accuracyM: Number.isFinite(accuracy) ? Math.round(accuracy) : 12,
              stationary: speedKmh < STATIONARY_SPEED_THRESHOLD_KMH,
              ts: nowTs,
            };

            if (isEffectivelyOfflineRef.current) {
              void offlineQueue.enqueue(tripId, fix);
            } else {
              store.pushLocationFix(tripId, fix);
            }
          },
          () => {
            // Silently fall back to the demo GPS route simulator
            setGpsSourceLabel('Route GPS simulator active');
          },
          {
            enableHighAccuracy: true,
            maximumAge: 5_000,
            timeout: 10_000,
          }
        );
      } catch {
        setGpsSourceLabel('Route GPS simulator active');
      }
    }

    autoPulseTimerRef.current = setInterval(() => {
      const latestTrip = store.getState().trips.find((t) => t.id === tripId);
      if (
        !latestTrip ||
        !latestTrip.sharingLocation ||
        (latestTrip.status !== 'active' && latestTrip.status !== 'delayed') ||
        latestTrip.reachedCollege
      ) {
        return;
      }

      if (stationaryTrackerRef.current.getStatus().isStationaryPaused) {
        return;
      }

      if (isEffectivelyOfflineRef.current) {
        const queuedFix = buildSyntheticStepFix(
          latestTrip,
          AUTO_PULSE_STEP_METERS
        );
        if (queuedFix) {
          void offlineQueue.enqueue(tripId, queuedFix);
        }
        return;
      }

      offlineSimDistanceKmRef.current = null;
      store.advanceDemoBus(tripId, AUTO_PULSE_STEP_METERS);
    }, AUTO_GPS_PULSE_MS);

    return () => {
      stopTrackingLoops();
    };
  }, [
    activeTripId,
    assignedRoute,
    buildSyntheticStepFix,
    isGpsSharingLive,
    offlineQueue,
    stopTrackingLoops,
    store,
  ]);

  const handleStartTrip = useCallback(() => {
    if (!assignedRoute || !selectedDriver) return;

    stationaryTrackerRef.current.reset();
    setStationaryPaused(false);
    setStationaryDurationSec(0);
    offlineSimDistanceKmRef.current = null;

    if (activeTrip && activeTrip.status === 'paused') {
      store.resumeTrip(activeTrip.id);
      pushToast({
        title: 'Trip resumed',
        body: `Live GPS sharing resumed for ${assignedRoute.name}.`,
        severity: 'info',
      });
      return;
    }

    if (isGpsSharingLive && activeTrip) {
      store.advanceDemoBus(activeTrip.id, AUTO_PULSE_STEP_METERS);
      pushToast({
        title: 'Trip already live',
        body: `GPS is broadcasting on ${assignedRoute.name}. Use End Trip below when parked.`,
        severity: 'info',
      });
      return;
    }

    const started = store.startTrip(assignedRoute.id, selectedDriver.id);
    if (started) {
      setDelayPanelOpen(false);
      pushToast({
        title: 'Trip started',
        body: `Live GPS sharing is now active on ${assignedRoute.name}.`,
        severity: 'info',
      });
    }
  }, [
    activeTrip,
    assignedRoute,
    isGpsSharingLive,
    pushToast,
    selectedDriver,
    store,
  ]);

  const handlePauseOrResumeTrip = useCallback(() => {
    if (!activeTrip || !assignedRoute) return;

    if (activeTrip.status === 'paused') {
      stationaryTrackerRef.current.reset();
      setStationaryPaused(false);
      setStationaryDurationSec(0);
      store.resumeTrip(activeTrip.id);
      pushToast({
        title: 'Trip resumed',
        body: `Live GPS sharing resumed on ${assignedRoute.name}.`,
        severity: 'info',
      });
      return;
    }

    stopTrackingLoops();
    store.pauseTrip(activeTrip.id);
    pushToast({
      title: 'Trip paused',
      body: 'GPS sharing is paused until you tap Resume Trip.',
      severity: 'info',
    });
  }, [activeTrip, assignedRoute, pushToast, stopTrackingLoops, store]);

  const handleEndTrip = useCallback(() => {
    if (!activeTrip || !assignedRoute) return;

    stopTrackingLoops();
    stationaryTrackerRef.current.reset();
    setStationaryPaused(false);
    setStationaryDurationSec(0);
    offlineSimDistanceKmRef.current = null;
    setDelayPanelOpen(false);

    store.endTrip(activeTrip.id);
    pushToast({
      title: 'Trip ended',
      body: `GPS sharing stopped immediately for ${assignedRoute.name}.`,
      severity: 'info',
    });
  }, [activeTrip, assignedRoute, pushToast, stopTrackingLoops, store]);

  const handleConfirmDelay = useCallback(() => {
    if (!activeTrip || !selectedDriver) return;

    const trimmedNote = delayNote.trim();
    const updated = store.reportDelay(
      {
        tripId: activeTrip.id,
        routeId: activeTrip.routeId,
        busId: activeTrip.busId,
        reason: selectedDelayReason,
        delayMinutes: selectedDelayMinutes,
        note: trimmedNote.length > 0 ? trimmedNote : undefined,
      },
      selectedDriver.id
    );

    if (updated) {
      setDelayPanelOpen(false);
      setDelayNote('');
      pushToast({
        title: `Delay alert sent (+${selectedDelayMinutes} min)`,
        body: `Students and parents on ${assignedRoute?.name ?? 'this route'} were notified immediately.`,
        severity: selectedDelayReason === 'breakdown' ? 'alert' : 'delay',
      });
    }
  }, [
    activeTrip,
    assignedRoute?.name,
    delayNote,
    pushToast,
    selectedDelayMinutes,
    selectedDelayReason,
    selectedDriver,
    store,
  ]);

  const handleClearDelay = useCallback(() => {
    if (!activeTrip) return;
    store.clearDelay(activeTrip.id);
    pushToast({
      title: 'Delay cleared',
      body: 'Bus status returned to On time.',
      severity: 'info',
    });
  }, [activeTrip, pushToast, store]);

  const handleAdvanceStep = useCallback(() => {
    if (!activeTrip || !isGpsSharingLive) return;

    stationaryTrackerRef.current.reset();
    setStationaryPaused(false);
    setStationaryDurationSec(0);

    if (isEffectivelyOffline) {
      const fix = buildSyntheticStepFix(activeTrip, MANUAL_ADVANCE_STEP_METERS);
      if (fix) {
        void offlineQueue.enqueue(activeTrip.id, fix);
        pushToast({
          title: 'Location queued offline',
          body: 'GPS update saved locally and will sync automatically on reconnect.',
          severity: 'info',
        });
      }
      return;
    }

    offlineSimDistanceKmRef.current = null;
    const updated = store.advanceDemoBus(
      activeTrip.id,
      MANUAL_ADVANCE_STEP_METERS
    );
    if (updated?.reachedCollege) {
      pushToast({
        title: 'Reached Anna Engineering College',
        body: 'Students and parents received campus arrival confirmation.',
        severity: 'info',
      });
    }
  }, [
    activeTrip,
    buildSyntheticStepFix,
    isEffectivelyOffline,
    isGpsSharingLive,
    offlineQueue,
    pushToast,
    store,
  ]);

  const handleSimulateStationaryToggle = useCallback(
    (checked: boolean) => {
      if (checked) {
        const now = Date.now();
        stationaryTrackerRef.current.evaluate(
          0,
          now - STATIONARY_AUTO_PAUSE_MS - 1_000
        );
        const evalRes = stationaryTrackerRef.current.evaluate(0.4, now);
        setStationaryPaused(evalRes.isStationaryPaused);
        setStationaryDurationSec(Math.round(evalRes.stationaryDurationMs / 1000));
      } else {
        stationaryTrackerRef.current.reset();
        setStationaryPaused(false);
        setStationaryDurationSec(0);
      }
    },
    []
  );

  const handleManualFlush = useCallback(() => {
    if (isEffectivelyOffline) return;
    void offlineQueue
      .flushWithBackoff(sendQueuedItem, () => !isEffectivelyOfflineRef.current)
      .then((res: OfflineQueueFlushResult) => {
        if (res.flushedCount > 0) {
          offlineSimDistanceKmRef.current = null;
          pushToast({
            title: 'Queued fixes uploaded',
            body: `${res.flushedCount} offline GPS update${res.flushedCount === 1 ? '' : 's'} synced.`,
            severity: 'info',
          });
        }
      });
  }, [isEffectivelyOffline, offlineQueue, pushToast, sendQueuedItem]);

  if (!ready) {
    return (
      <BusRoadLoader
        size="fullscreen"
        label="Preparing Driver Console..."
      />
    );
  }

  const nextStopEta =
    activeTrip && activeTrip.stopEtas.length > 0
      ? activeTrip.stopEtas[activeTrip.nextStopIndex] ??
        activeTrip.stopEtas[activeTrip.stopEtas.length - 1] ??
        null
      : null;

  const passedCount = activeTrip
    ? activeTrip.stopEtas.filter((s: StopEta) => s.passed).length
    : 0;
  const totalStopsCount = assignedRoute?.stops.length ?? 0;

  return (
    <div className="flex min-h-screen flex-col bg-warm-grey dark:bg-asphalt-deep">
      <header className="border-b border-border-warm bg-surface dark:border-[#3A3F47] dark:bg-asphalt">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/"
              aria-label="Back to portal home"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control border border-border-warm bg-warm-grey text-charcoal transition-colors hover:border-charcoal dark:border-[#3A3F47] dark:bg-asphalt-deep dark:text-road-white"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-charcoal text-amber-bus">
              <Bus className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate font-display text-lg font-bold leading-tight text-charcoal dark:text-road-white">
                Driver Console
              </h1>
              <p className="truncate text-xs text-ink-muted dark:text-[#C9C5BC]">
                {assignedBus?.code ?? 'BUS-01'} ·{' '}
                {assignedRoute?.name ?? 'OMR IT Corridor Express'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <StatusBadge
              status={mapTripToBadgeStatus(activeTrip)}
              label={getBadgeLabel(activeTrip)}
              pulse={isGpsSharingLive}
              size="sm"
            />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-5 sm:px-6">
        <PageTransition className="space-y-4">
          {/* Mandatory Safety Notice */}
          <div
            role="note"
            className="flex items-center gap-3 rounded-card border-2 border-charcoal bg-amber-bus-soft px-4 py-3 text-charcoal dark:border-amber-bus dark:bg-asphalt dark:text-road-white"
          >
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-charcoal text-amber-bus"
            >
              <ShieldAlert className="h-5 w-5" />
            </span>
            <p className="font-display text-sm font-bold leading-snug sm:text-base">
              Use controls only when the bus is safely stopped
            </p>
          </div>

          {/* Always-Visible GPS Sharing Indicator Banner */}
          <section
            role="status"
            aria-live="polite"
            data-testid="driver-gps-indicator"
            className={
              isGpsSharingLive
                ? 'rounded-card border-2 border-status-ontime bg-[#E9F4EE] px-4 py-4 text-charcoal dark:bg-[#1B3025] dark:text-road-white'
                : 'rounded-card border-2 border-charcoal/30 bg-surface px-4 py-4 text-charcoal dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white'
            }
          >
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className={
                  isGpsSharingLive
                    ? 'mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-status-ontime text-road-white'
                    : 'mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-warm-grey text-charcoal dark:bg-asphalt-deep dark:text-[#C9C5BC]'
                }
              >
                {isGpsSharingLive ? (
                  <Radio className="h-5 w-5" />
                ) : (
                  <MapPinOff className="h-5 w-5" />
                )}
              </span>

              <div className="min-w-0 flex-1">
                <p className="font-display text-base font-bold leading-snug">
                  {isGpsSharingLive
                    ? `Live GPS sharing ACTIVE — visible to students on ${assignedRoute?.name ?? 'assigned route'}. Stops immediately when trip ends.`
                    : 'GPS sharing OFF — location is not tracked'}
                </p>
                <p className="mt-1 text-xs text-ink-muted dark:text-[#C9C5BC]">
                  {isGpsSharingLive
                    ? stationaryPaused
                      ? 'Bus stationary for 45 s — GPS polling auto-paused to save battery.'
                      : `${gpsSourceLabel} · Throttled every ${Math.round(DRIVER_GPS_THROTTLE_MS / 1000)} s`
                    : isTripPaused
                      ? 'Trip is paused. Location broadcast is halted until you tap Resume Trip.'
                      : activeTrip?.status === 'ended'
                        ? 'Trip ended. GPS watch cleared and bus marked parked.'
                        : activeTrip?.status === 'arrived'
                          ? 'Bus reached Anna Engineering College. Tap End Trip to close shift.'
                          : 'Tap Start Trip once parked at the origin stop to begin live sharing.'}
                </p>
              </div>
            </div>
          </section>

          {/* Active Delay Banner */}
          {activeTrip && activeTrip.activeDelayMinutes > 0 && (
            <div className="space-y-2">
              <DelayBanner
                visible
                severity={
                  activeTrip.activeDelayReason === 'breakdown'
                    ? 'alert'
                    : 'delayed'
                }
                title={`Active ${activeTrip.activeDelayReason ?? 'route'} delay`}
                message={
                  activeTrip.activeDelayNote ||
                  `Students and parents see a +${activeTrip.activeDelayMinutes} min delay alert on ${assignedRoute?.name ?? 'this route'}.`
                }
                delayMinutes={activeTrip.activeDelayMinutes}
                updatedAt={formatClockTime(activeTrip.updatedAt)}
              />
              <Button
                variant="secondary"
                size="lg"
                fullWidth
                data-testid="driver-clear-delay"
                onClick={handleClearDelay}
                leftIcon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
                className="min-h-[56px] font-display font-bold"
              >
                Clear Delay (Back On Time)
              </Button>
            </div>
          )}

          {/* Assigned Driver / Bus / Route Selector */}
          <Card>
            <CardHeader className="mb-3">
              <div>
                <CardTitle>Assigned Shift &amp; Route</CardTitle>
                <p className="mt-0.5 text-xs text-ink-muted dark:text-[#C9C5BC]">
                  Select your assigned driver profile and bus before starting
                </p>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <label
                  htmlFor="driver-assignment-select"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-[#C9C5BC]"
                >
                  Driver · Bus · Route
                </label>
                <select
                  id="driver-assignment-select"
                  data-testid="driver-route-select"
                  value={selectedDriver?.id ?? 'driver-1'}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
                    stopTrackingLoops();
                    stationaryTrackerRef.current.reset();
                    setStationaryPaused(false);
                    setStationaryDurationSec(0);
                    offlineSimDistanceKmRef.current = null;
                    setDelayPanelOpen(false);
                    setSelectedDriverId(e.target.value);
                  }}
                  className="min-h-[54px] w-full rounded-control border-2 border-border-warm bg-warm-grey px-3.5 py-2.5 font-display text-base font-semibold text-charcoal focus:border-charcoal focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt-deep dark:text-road-white dark:focus:border-amber-bus"
                >
                  {state.drivers.map((driver) => {
                    const bus = state.buses.find(
                      (b) => b.id === driver.assignedBusId
                    );
                    const route = state.routes.find(
                      (r) => r.id === driver.assignedRouteId
                    );
                    return (
                      <option key={driver.id} value={driver.id}>
                        {driver.name} — {bus?.code ?? 'BUS'} ·{' '}
                        {route ? `${route.code} ${route.name}` : 'Unassigned'}
                      </option>
                    );
                  })}
                </select>
              </div>

              {assignedRoute && assignedBus && (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-control border border-border-warm bg-warm-grey px-3 py-2 dark:border-[#3A3F47] dark:bg-asphalt-deep">
                    <p className="text-[11px] font-medium text-ink-muted dark:text-[#A6ADB6]">
                      Bus Reg.
                    </p>
                    <p className="mt-0.5 font-display text-sm font-bold text-charcoal dark:text-road-white">
                      {assignedBus.registrationNumber}
                    </p>
                  </div>
                  <div className="rounded-control border border-border-warm bg-warm-grey px-3 py-2 dark:border-[#3A3F47] dark:bg-asphalt-deep">
                    <p className="text-[11px] font-medium text-ink-muted dark:text-[#A6ADB6]">
                      Route Code
                    </p>
                    <p className="mt-0.5 font-display text-sm font-bold text-charcoal dark:text-road-white">
                      {assignedRoute.code} · {assignedRoute.startTime}
                    </p>
                  </div>
                  <div className="rounded-control border border-border-warm bg-warm-grey px-3 py-2 dark:border-[#3A3F47] dark:bg-asphalt-deep">
                    <p className="text-[11px] font-medium text-ink-muted dark:text-[#A6ADB6]">
                      Stops
                    </p>
                    <p className="mt-0.5 font-display text-sm font-bold tabular-eta text-charcoal dark:text-road-white">
                      {totalStopsCount} stops
                    </p>
                  </div>
                  <div className="rounded-control border border-border-warm bg-warm-grey px-3 py-2 dark:border-[#3A3F47] dark:bg-asphalt-deep">
                    <p className="text-[11px] font-medium text-ink-muted dark:text-[#A6ADB6]">
                      Corridor
                    </p>
                    <p className="mt-0.5 font-display text-sm font-bold tabular-eta text-charcoal dark:text-road-white">
                      {assignedRoute.totalDistanceKm.toFixed(1)} km
                    </p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Oversized Primary Driver Controls */}
          <Card padding="md">
            <CardHeader className="mb-4">
              <div>
                <CardTitle>Trip Controls</CardTitle>
                <p className="mt-0.5 text-xs text-ink-muted dark:text-[#C9C5BC]">
                  Oversized high-contrast buttons for stopped operation
                </p>
              </div>
            </CardHeader>

            <CardContent className="space-y-3.5">
              {/* Oversized Start Trip Control (>= 76px) */}
              <div data-testid="driver-start-trip">
                <DriverEngineButton
                  isRunning={isGpsSharingLive}
                  onToggle={handleStartTrip}
                  startLabel={isTripPaused ? 'Resume Trip' : 'Start Trip'}
                  stopLabel="Trip Running — Live GPS Active"
                  subtitle={
                    isGpsSharingLive
                      ? 'Broadcasting live route position — tap End Trip below when parked'
                      : 'Tap once when safely stopped to begin live GPS broadcast'
                  }
                />
              </div>

              {/* Pause / Resume & Report Delay */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Button
                  data-testid="driver-pause-trip"
                  variant={isTripPaused ? 'primary' : 'secondary'}
                  size="driver"
                  fullWidth
                  disabled={!hasOpenTrip}
                  onClick={handlePauseOrResumeTrip}
                  leftIcon={
                    isTripPaused ? (
                      <Play className="h-6 w-6" aria-hidden="true" />
                    ) : (
                      <Pause className="h-6 w-6" aria-hidden="true" />
                    )
                  }
                  className="min-h-[68px]"
                >
                  {isTripPaused ? 'Resume Trip' : 'Pause Trip'}
                </Button>

                <Button
                  data-testid="driver-report-delay"
                  variant="charcoal"
                  size="driver"
                  fullWidth
                  disabled={!hasOpenTrip}
                  aria-expanded={delayPanelOpen}
                  aria-controls="driver-delay-panel"
                  onClick={() => setDelayPanelOpen((open: boolean) => !open)}
                  leftIcon={
                    <AlertTriangle className="h-6 w-6" aria-hidden="true" />
                  }
                  className="min-h-[68px]"
                >
                  Report Delay
                </Button>
              </div>

              {/* Delay Presets Panel */}
              {delayPanelOpen && hasOpenTrip && (
                <section
                  id="driver-delay-panel"
                  aria-label="Report route delay"
                  className="space-y-4 rounded-card border-2 border-charcoal bg-warm-grey p-4 dark:border-amber-bus dark:bg-asphalt-deep"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-bold text-charcoal dark:text-road-white">
                        Select Delay Reason
                      </h3>
                      <p className="text-xs text-ink-muted dark:text-[#C9C5BC]">
                        Sends an instant alert to students &amp; parents without
                        phone calls.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDelayPanelOpen(false)}
                      className="rounded-control border border-border-warm bg-surface px-3 py-1.5 text-xs font-semibold text-charcoal hover:bg-warm-grey dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white"
                    >
                      Close
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {DELAY_PRESETS.map((preset) => {
                      const Icon = preset.icon;
                      const isSelected = selectedDelayReason === preset.reason;
                      return (
                        <button
                          key={preset.reason}
                          type="button"
                          data-testid={preset.testId}
                          aria-pressed={isSelected}
                          onClick={() => setSelectedDelayReason(preset.reason)}
                          className={
                            isSelected
                              ? 'flex min-h-[72px] flex-col items-start justify-center rounded-card border-2 border-charcoal bg-amber-bus px-4 py-3 text-left text-charcoal transition-colors'
                              : 'flex min-h-[72px] flex-col items-start justify-center rounded-card border-2 border-border-warm bg-surface px-4 py-3 text-left text-charcoal transition-colors hover:border-charcoal dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white dark:hover:border-amber-bus'
                          }
                        >
                          <span className="flex items-center gap-2 font-display text-base font-bold">
                            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                            {preset.label}
                          </span>
                          <span
                            className={
                              isSelected
                                ? 'mt-0.5 text-xs font-medium text-charcoal/85'
                                : 'mt-0.5 text-xs text-ink-muted dark:text-[#C9C5BC]'
                            }
                          >
                            {preset.description}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-[#C9C5BC]">
                      Estimated Extra Time
                    </p>
                    <div className="grid grid-cols-4 gap-2">
                      {DELAY_MINUTE_PRESETS.map((mins) => {
                        const active = selectedDelayMinutes === mins;
                        return (
                          <button
                            key={mins}
                            type="button"
                            data-testid={`delay-minutes-${mins}`}
                            aria-pressed={active}
                            onClick={() => setSelectedDelayMinutes(mins)}
                            className={
                              active
                                ? 'min-h-[56px] rounded-control border-2 border-charcoal bg-charcoal font-display text-base font-bold tabular-eta text-amber-bus dark:border-amber-bus'
                                : 'min-h-[56px] rounded-control border-2 border-border-warm bg-surface font-display text-base font-bold tabular-eta text-charcoal hover:border-charcoal dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white'
                            }
                          >
                            +{mins}m
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="driver-delay-note"
                      className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-[#C9C5BC]"
                    >
                      Optional Short Note for Riders
                    </label>
                    <input
                      id="driver-delay-note"
                      type="text"
                      maxLength={200}
                      value={delayNote}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                        setDelayNote(e.target.value)
                      }
                      placeholder="Example: Slow-moving signal traffic near Perungudi"
                      className="min-h-[48px] w-full rounded-control border border-border-warm bg-surface px-3.5 text-sm text-charcoal placeholder:text-ink-muted focus:border-charcoal focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white dark:placeholder:text-[#A6ADB6]"
                    />
                  </div>

                  <Button
                    data-testid="driver-confirm-delay"
                    variant="primary"
                    size="driver"
                    fullWidth
                    onClick={handleConfirmDelay}
                    leftIcon={
                      <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                    }
                    className="min-h-[68px]"
                  >
                    Send +{selectedDelayMinutes} Min Delay Alert
                  </Button>
                </section>
              )}

              {/* Advance Bus 1 Step (GPS Simulator) */}
              <Button
                data-testid="driver-advance-gps"
                variant="secondary"
                size="driver"
                fullWidth
                disabled={!isGpsSharingLive || Boolean(activeTrip?.reachedCollege)}
                onClick={handleAdvanceStep}
                leftIcon={
                  <Navigation className="h-5 w-5 text-charcoal dark:text-amber-bus" aria-hidden="true" />
                }
                className="min-h-[64px] text-base"
              >
                Advance Bus 1 Step (GPS Simulator)
              </Button>

              {/* Oversized End Trip Control (>= 64px) */}
              <Button
                data-testid="driver-end-trip"
                variant="danger"
                size="driver"
                fullWidth
                disabled={!canEndTrip}
                onClick={handleEndTrip}
                leftIcon={<Square className="h-5 w-5 fill-current" aria-hidden="true" />}
                className="min-h-[68px]"
              >
                End Trip &amp; Stop GPS
              </Button>
            </CardContent>
          </Card>

          {/* Live Route Telemetry OR Parked State */}
          {hasOpenTrip || activeTrip?.status === 'arrived' ? (
            <Card>
              <CardHeader className="mb-3">
                <CardTitle>Live Bus Telemetry</CardTitle>
                <span className="text-xs font-medium text-ink-muted dark:text-[#C9C5BC]">
                  Updated {formatClockTime(activeTrip?.updatedAt)}
                </span>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-control border border-border-warm bg-warm-grey p-3.5 dark:border-[#3A3F47] dark:bg-asphalt-deep">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    Next Stop
                  </p>
                  <p className="mt-1 font-display text-base font-bold text-charcoal dark:text-road-white">
                    {activeTrip?.reachedCollege
                      ? 'Anna Engineering College'
                      : nextStopEta?.stopName ?? 'Origin Stop'}
                  </p>
                  <p className="mt-0.5 text-xs font-semibold tabular-eta text-ink-muted dark:text-[#C9C5BC]">
                    {activeTrip?.reachedCollege
                      ? 'Arrived at Main Gate'
                      : nextStopEta
                        ? `ETA ${nextStopEta.etaMinutes} min · ${nextStopEta.distanceRemainingKm.toFixed(1)} km`
                        : 'Awaiting first fix'}
                  </p>
                </div>

                <div className="rounded-control border border-border-warm bg-warm-grey p-3.5 dark:border-[#3A3F47] dark:bg-asphalt-deep">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
                    <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
                    Live Speed
                  </p>
                  <p className="mt-1 font-display text-2xl font-bold tabular-eta text-charcoal dark:text-road-white">
                    {activeTrip?.currentLocation
                      ? `${Math.round(activeTrip.currentLocation.speedKmh)} km/h`
                      : '0 km/h'}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted dark:text-[#C9C5BC]">
                    {passedCount} of {totalStopsCount} stops passed
                  </p>
                </div>

                <div className="rounded-control border border-border-warm bg-warm-grey p-3.5 dark:border-[#3A3F47] dark:bg-asphalt-deep">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
                    <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                    GPS Accuracy
                  </p>
                  <p className="mt-1 font-display text-2xl font-bold tabular-eta text-charcoal dark:text-road-white">
                    ±
                    {lastGpsAccuracyM ??
                      Math.round(activeTrip?.currentLocation?.accuracyM ?? 8)}{' '}
                    m
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted dark:text-[#C9C5BC]">
                    Auto-pulse every {Math.round(AUTO_GPS_PULSE_MS / 1000)} s
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : (
            <EmptyGateState
              title="Bus parked — GPS sharing is OFF"
              description={
                activeTrip?.status === 'ended'
                  ? `${assignedBus?.code ?? 'BUS-01'} completed its shift on ${assignedRoute?.name ?? 'this route'}. Location tracking stopped immediately.`
                  : `${assignedBus?.code ?? 'BUS-01'} is scheduled for ${assignedRoute?.startTime ?? '07:10'} on ${assignedRoute?.name ?? 'this route'}. Tap Start Trip when ready.`
              }
            />
          )}

          {/* Offline Queue & Battery Status Card */}
          <Card>
            <CardHeader className="mb-3">
              <div className="flex items-center gap-2">
                <BatteryCharging
                  className="h-5 w-5 text-charcoal dark:text-amber-bus"
                  aria-hidden="true"
                />
                <CardTitle>Offline Queue &amp; Battery Saver</CardTitle>
              </div>
              <span
                className={
                  isEffectivelyOffline
                    ? 'inline-flex items-center gap-1.5 rounded-full border border-status-delayed/30 bg-[#FDF0EA] px-2.5 py-0.5 text-xs font-semibold text-status-delayed dark:bg-[#362016] dark:text-[#FDBA74]'
                    : 'inline-flex items-center gap-1.5 rounded-full border border-status-ontime/30 bg-[#E9F4EE] px-2.5 py-0.5 text-xs font-semibold text-status-ontime dark:bg-[#1B3025] dark:text-[#6EE7B7]'
                }
              >
                {isEffectivelyOffline ? (
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {isEffectivelyOffline ? 'Offline Queueing' : 'Online'}
              </span>
            </CardHeader>

            <CardContent className="space-y-3.5">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="rounded-control border border-border-warm bg-warm-grey p-3 dark:border-[#3A3F47] dark:bg-asphalt-deep">
                  <p className="text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
                    GPS Throttle Interval
                  </p>
                  <p className="mt-1 font-display text-lg font-bold tabular-eta text-charcoal dark:text-road-white">
                    {Math.round(DRIVER_GPS_THROTTLE_MS / 1000)} s
                  </p>
                  <p className="text-[11px] text-ink-muted dark:text-[#A6ADB6]">
                    Battery &amp; data optimized
                  </p>
                </div>

                <div className="rounded-control border border-border-warm bg-warm-grey p-3 dark:border-[#3A3F47] dark:bg-asphalt-deep">
                  <p className="text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
                    Stationary Auto-Pause
                  </p>
                  <p className="mt-1 font-display text-lg font-bold text-charcoal dark:text-road-white">
                    {stationaryPaused ? 'Auto-paused' : 'Active'}
                  </p>
                  <p className="text-[11px] text-ink-muted dark:text-[#A6ADB6]">
                    {stationaryPaused
                      ? `Stopped ${stationaryDurationSec} s (< ${STATIONARY_SPEED_THRESHOLD_KMH} km/h)`
                      : `Pauses if < ${STATIONARY_SPEED_THRESHOLD_KMH} km/h for 45 s`}
                  </p>
                </div>

                <div className="rounded-control border border-border-warm bg-warm-grey p-3 dark:border-[#3A3F47] dark:bg-asphalt-deep">
                  <p className="text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
                    Queued Offline Points
                  </p>
                  <p
                    data-testid="driver-offline-queue-count"
                    className="mt-1 font-display text-lg font-bold tabular-eta text-charcoal dark:text-road-white"
                  >
                    {queueSnapshot.count}
                  </p>
                  <p className="text-[11px] text-ink-muted dark:text-[#A6ADB6]">
                    Storage: {queueSnapshot.backend}
                    {queueSnapshot.lastFlushedCount > 0 && queueSnapshot.count === 0
                      ? ` · Last synced ${queueSnapshot.lastFlushedCount}`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                <TurnSignalToggle
                  checked={simulateOffline}
                  onChange={setSimulateOffline}
                  label="Simulate Offline Connection (Queue & Retry Test)"
                  description="Stores live GPS fixes in IndexedDB while offline and auto-flushes with exponential backoff on reconnect."
                />

                <TurnSignalToggle
                  checked={stationaryPaused}
                  onChange={handleSimulateStationaryToggle}
                  label="Simulate Stationary Bus (< 1.5 km/h for 45 s)"
                  description="Tests battery-saving stationary auto-pause; resumes automatically when bus moves."
                />
              </div>

              {queueSnapshot.count > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border-warm bg-amber-bus-soft px-3.5 py-2.5 text-xs text-charcoal dark:border-[#3A3F47] dark:bg-asphalt-deep dark:text-road-white">
                  <span>
                    {queueSnapshot.count} GPS fix
                    {queueSnapshot.count === 1 ? '' : 'es'} queued locally.
                    {isEffectivelyOffline
                      ? ' Turn off Offline Mode to flush automatically.'
                      : ' Ready to upload with exponential backoff.'}
                  </span>
                  {!isEffectivelyOffline && (
                    <Button
                      variant="charcoal"
                      size="sm"
                      onClick={handleManualFlush}
                      loading={queueSnapshot.flushing}
                      leftIcon={
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      }
                    >
                      Sync Now
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <PrivacyNoteBanner variant="compact" privacyHref="/privacy" />
        </PageTransition>
      </main>

      <AppFooter
        collegeName={COLLEGE_NAME}
        privacyHref="/privacy"
        transportContact={`${TRANSPORT_EMAIL} · ${TRANSPORT_PHONE}`}
      />
    </div>
  );
}

export default DriverPortal;
