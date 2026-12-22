'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, useAnimate, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Ban,
  BatteryCharging,
  Bus,
  CheckCircle2,
  Clock,
  CloudRain,
  Gauge,
  MapPinOff,
  MessageSquare,
  Moon,
  Navigation,
  Pause,
  Play,
  QrCode,
  Radio,
  RefreshCw,
  ScanLine,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  Sun,
  Users,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import {
  fetchRoadRoute,
  haversineDistanceKm,
  PSGITECH_CAMPUS,
  samplePointAlongPolyline,
  snapToRoute,
  type DelayReason,
  type GeoPoint,
  type GrievanceCategory,
  type GrievancePriority,
  type PushLocationInput,
  type StopEta,
  type Trip,
} from '@bus-track/shared';
import {
  AppFooter,
  BusLiveMap,
  BusRoadLoader,
  DelayBanner,
  EmptyGateState,
  PageTransition,
  PrivacyNoteBanner,
  StatusBadge,
  TurnSignalToggle,
  type BusStatus,
} from '@bus-track/ui';
import { useBusData } from '@/lib/busDataContext';
import { BusQrModal } from '@/components/BusQrModal';
import { PortalHeader } from '@/components/PortalHeader';
import { BusQrScannerModal } from './BusQrScannerModal';
import { parseAndVerifyBusQr } from '@/lib/busQr';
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
  process.env.NEXT_PUBLIC_COLLEGE_NAME || 'PSG College of Technology (PSGiTech)';
const TRANSPORT_EMAIL =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_EMAIL || 'transport@psgitech.ac.in';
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
  const router = useRouter();
  const { state, store, ready, signOut, pushToast } = useBusData();
  const prefersReduced = useReducedMotion();
  const [engineScope, animateEngine] = useAnimate<HTMLButtonElement>();

  const [selectedDriverId, setSelectedDriverId] = useState<string>('driver-1');
  const [grievanceCategory, setGrievanceCategory] =
    useState<GrievanceCategory>('bus_condition');
  const [grievancePriority, setGrievancePriority] =
    useState<GrievancePriority>('medium');
  const [grievanceSubject, setGrievanceSubject] = useState('');
  const [grievanceDescription, setGrievanceDescription] = useState('');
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
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const [busQrModalOpen, setBusQrModalOpen] = useState(false);
  const [roadPolylineByKey, setRoadPolylineByKey] = useState<
    Record<string, GeoPoint[]>
  >({});
  const handledUrlQrRef = useRef(false);
  const prevReachedFinalRef = useRef<boolean>(false);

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
        return true;
      }
      const updated = store.pushLocationFix(item.tripId, item.fix);
      return updated !== null;
    },
    [store]
  );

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

            const isNearCorridor =
              routeOrigin !== null &&
              haversineDistanceKm(routeOrigin, {
                lat: latitude,
                lng: longitude,
              }) <= 150;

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

    if (!isGpsSharingLive && !prefersReduced && engineScope.current) {
      void animateEngine(
        engineScope.current,
        { x: [0, -3, 3, -2, 2, 0] },
        { duration: 0.3, ease: [0.22, 1, 0.36, 1] }
      );
    }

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
        body: `GPS is broadcasting on ${assignedRoute.name}. Use the red stop control below when parked.`,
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
    animateEngine,
    assignedRoute,
    engineScope,
    isGpsSharingLive,
    prefersReduced,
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
      stopTrackingLoops();
      const finalStopName =
        assignedRoute?.stops[assignedRoute.stops.length - 1]?.name ??
        'Final Stop';
      pushToast({
        title: `Reached ${finalStopName} — GPS Auto-Stopped`,
        body: 'Live GPS location access was disabled automatically upon reaching the final stop.',
        severity: 'info',
      });
    }
  }, [
    activeTrip,
    assignedRoute,
    buildSyntheticStepFix,
    isEffectivelyOffline,
    isGpsSharingLive,
    offlineQueue,
    pushToast,
    stopTrackingLoops,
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

  // Auto-snap assigned route polyline to real roads for live driver map view
  useEffect(() => {
    if (!assignedRoute || assignedRoute.stops.length < 2) return;
    const cacheKey = `${assignedRoute.id}:${assignedRoute.direction}:${assignedRoute.stops.length}`;
    if (roadPolylineByKey[cacheKey]) return;
    if (assignedRoute.polyline.length > assignedRoute.stops.length + 2) return;

    let cancelled = false;
    void fetchRoadRoute(assignedRoute.stops.map((s) => s.location)).then((res) => {
      if (cancelled || !res.snappedToRoads || res.polyline.length < 2) return;
      setRoadPolylineByKey((prev) => ({ ...prev, [cacheKey]: res.polyline }));
    });
    return () => {
      cancelled = true;
    };
  }, [assignedRoute, roadPolylineByKey]);

  const driverMapPath = useMemo(() => {
    if (!assignedRoute) return [];
    const cacheKey = `${assignedRoute.id}:${assignedRoute.direction}:${assignedRoute.stops.length}`;
    return roadPolylineByKey[cacheKey] ?? assignedRoute.polyline;
  }, [assignedRoute, roadPolylineByKey]);

  const driverMapStops = useMemo(() => {
    if (!assignedRoute) return [];
    return assignedRoute.stops.map((stop, idx) => {
      const eta = activeTrip?.stopEtas.find((s) => s.stopId === stop.stopId);
      return {
        id: stop.stopId,
        name: stop.name,
        lat: stop.location.lat,
        lng: stop.location.lng,
        sequence: idx + 1,
        passed: eta?.passed ?? false,
        isNext: activeTrip?.nextStopIndex === idx,
        etaMinutes: eta?.etaMinutes,
      };
    });
  }, [assignedRoute, activeTrip]);

  const driverBusMarker = useMemo(() => {
    if (!activeTrip?.currentLocation) return null;
    return {
      id: activeTrip.id,
      lat: activeTrip.currentLocation.lat,
      lng: activeTrip.currentLocation.lng,
      headingDeg: activeTrip.currentLocation.headingDeg,
      speedKmh: activeTrip.currentLocation.speedKmh,
      label: assignedBus?.code ?? assignedRoute?.code ?? 'BUS',
      status: mapTripToBadgeStatus(activeTrip),
    };
  }, [activeTrip, assignedBus?.code, assignedRoute?.code]);

  const handleReverseRouteShift = useCallback(() => {
    if (!assignedRoute) return;
    const reversed = store.reverseRouteDirection(assignedRoute.id);
    if (reversed) {
      pushToast({
        title:
          reversed.direction === 'from_college'
            ? 'Switched to Evening Return (Reversed)'
            : 'Switched to Morning (To PSG iTech)',
        body: `${reversed.code} stops reversed automatically — no separate return route needed.`,
        severity: 'info',
      });
    }
  }, [assignedRoute, pushToast, store]);

  /**
   * Handles a verified static in-bus QR scan (via in-app camera scanner OR native phone camera URL):
   * - If GPS sharing is OFF -> starts trip & shares live GPS securely to this website only
   * - If GPS sharing is ON  -> immediately ends trip & disables GPS access
   */
  const handleVerifiedBusQrToggle = useCallback(
    (scannedBusCode: string) => {
      setQrScannerOpen(false);
      const codeUpper = scannedBusCode.trim().toUpperCase();
      const latestState = store.getState();

      const matchedBus = latestState.buses.find(
        (b) => b.code.trim().toUpperCase() === codeUpper
      );
      const matchedRoute =
        (matchedBus
          ? latestState.routes.find(
              (r) =>
                r.assignedBusId === matchedBus.id ||
                r.id === matchedBus.assignedRouteId
            )
          : null) ??
        latestState.routes.find(
          (r) => r.code.trim().toUpperCase() === codeUpper
        ) ??
        assignedRoute;

      if (!matchedRoute) {
        pushToast({
          title: `Bus ${codeUpper} not found`,
          body: 'Ask Transport Admin to assign a route to this bus first.',
          severity: 'alert',
        });
        return;
      }

      const matchedDriver =
        latestState.drivers.find(
          (d) =>
            d.id === matchedRoute.assignedDriverId ||
            (matchedBus && d.assignedBusId === matchedBus.id)
        ) ?? selectedDriver;

      if (matchedDriver && matchedDriver.id !== selectedDriverId) {
        setSelectedDriverId(matchedDriver.id);
      }

      const existingTrip = latestState.trips.find(
        (t) => t.routeId === matchedRoute.id
      );
      const currentlySharing = Boolean(
        existingTrip &&
          existingTrip.sharingLocation &&
          (existingTrip.status === 'active' || existingTrip.status === 'delayed')
      );

      if (currentlySharing && existingTrip) {
        stopTrackingLoops();
        stationaryTrackerRef.current.reset();
        setStationaryPaused(false);
        setStationaryDurationSec(0);
        offlineSimDistanceKmRef.current = null;
        setDelayPanelOpen(false);
        store.endTrip(existingTrip.id);
        pushToast({
          title: `Bus ${codeUpper} QR Scanned — GPS Disabled`,
          body: 'Live location sharing stopped immediately. Your phone is no longer tracked.',
          severity: 'info',
        });
        return;
      }

      stationaryTrackerRef.current.reset();
      setStationaryPaused(false);
      setStationaryDurationSec(0);
      offlineSimDistanceKmRef.current = null;
      const driverId = matchedDriver?.id ?? 'driver-qr';
      const started = store.startTrip(matchedRoute.id, driverId);
      if (started) {
        pushToast({
          title: `Bus ${codeUpper} QR Verified — Live GPS Active`,
          body: `Sharing live location securely to PSGiTech Web only. Scan again to disable; auto-stops at final stop.`,
          severity: 'info',
        });
      }
    },
    [
      assignedRoute,
      pushToast,
      selectedDriver,
      selectedDriverId,
      stopTrackingLoops,
      store,
    ]
  );

  // Auto-stop device GPS watch immediately whenever the bus reaches the final stop
  useEffect(() => {
    const reachedFinal = Boolean(activeTrip?.reachedCollege);
    if (reachedFinal && !prevReachedFinalRef.current) {
      stopTrackingLoops();
      stationaryTrackerRef.current.reset();
      setStationaryPaused(false);
      setStationaryDurationSec(0);
      const finalStopName =
        assignedRoute?.stops[assignedRoute.stops.length - 1]?.name ??
        'Final Stop';
      pushToast({
        title: `Final stop reached (${finalStopName})`,
        body: 'GPS location access has been disabled automatically.',
        severity: 'info',
      });
    }
    prevReachedFinalRef.current = reachedFinal;
  }, [activeTrip?.reachedCollege, assignedRoute, pushToast, stopTrackingLoops]);

  // Support scanning the static in-bus QR directly with phone camera (/driver?qrBus=R1&sig=...)
  useEffect(() => {
    if (!ready || handledUrlQrRef.current || typeof window === 'undefined') return;
    if (state.routes.length === 0) return;

    const params = new URLSearchParams(window.location.search);
    if (!params.has('qrBus') || !params.has('sig')) return;

    handledUrlQrRef.current = true;
    const verification = parseAndVerifyBusQr(window.location.href);
    // Clean URL params so refreshing doesn't toggle GPS twice
    window.history.replaceState({}, '', window.location.pathname);

    if (!verification.valid) {
      pushToast({
        title: 'Invalid Bus QR',
        body: verification.reason,
        severity: 'alert',
      });
      return;
    }

    handleVerifiedBusQrToggle(verification.busCode);
  }, [ready, state.routes.length, handleVerifiedBusQrToggle, pushToast]);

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
    <div className="flex min-h-[100svh] flex-col bg-[#f5f8f7] text-slate-950">
      <PortalHeader
        activePortal="driver"
        statusPill={{
          label: isGpsSharingLive ? 'GPS Live' : 'GPS Off',
          live: isGpsSharingLive,
          title: isGpsSharingLive
            ? 'Live GPS is broadcasting to students'
            : 'GPS sharing is off',
        }}
        onSignOut={() => {
          stopTrackingLoops();
          signOut();
          router.replace('/');
        }}
      />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-7 sm:px-6 lg:py-10">
        {state.routes.length === 0 || state.buses.length === 0 ? (
          <div className="rounded-[28px] border border-slate-200 bg-white p-8 shadow-sm">
            <EmptyGateState
              title="No bus or route assigned yet"
              description="Add buses, drivers, and routes in the Admin portal first."
            />
            <div className="mt-5 flex justify-center">
              <Link
                href="/admin"
                className="rounded-2xl bg-[#6c1d45] px-5 py-3 text-sm font-bold text-white"
              >
                Open Admin
              </Link>
            </div>
          </div>
        ) : (
        <PageTransition className="space-y-5">
          {/* PageShell Eyebrow + Title */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">
                {selectedDriver?.staffRole === 'conductor'
                  ? 'Conductor Phone GPS Console'
                  : 'Driver / Conductor Console'}
              </p>
              <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-slate-950 md:text-4xl">
                Trip &amp; Live Phone GPS
              </h1>
              <p className="mt-1.5 text-sm leading-6 text-slate-500">
                {assignedBus?.code ?? 'Unassigned'} · {assignedRoute?.name ?? 'No route'}
              </p>
            </div>
            <StatusBadge
              status={mapTripToBadgeStatus(activeTrip)}
              label={getBadgeLabel(activeTrip)}
              pulse={isGpsSharingLive}
              size="md"
            />
          </div>

          {/* Mandatory Safety Notice */}
          <div
            role="note"
            className="flex items-center gap-3.5 rounded-[24px] border border-[#e7b343]/50 bg-[#FEF6E1] px-5 py-3.5 text-slate-950 shadow-sm"
          >
            <span
              aria-hidden="true"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#6c1d45] text-[#f2c966]"
            >
              <ShieldAlert className="h-5 w-5" />
            </span>
            <p className="text-sm font-bold leading-snug sm:text-base">
              Use controls only when the bus is safely stopped
            </p>
          </div>

          {/* Dark Hero Summary + Always-Visible GPS Privacy Status Card */}
          <section
            role="status"
            aria-live="polite"
            data-testid="driver-gps-indicator"
            className="rounded-[28px] bg-slate-950 p-6 text-white shadow-xl"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex min-w-0 flex-1 items-start gap-4">
                <span
                  aria-hidden="true"
                  className={
                    isGpsSharingLive
                      ? 'mt-0.5 grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-700/30'
                      : 'mt-0.5 grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/10 text-slate-300'
                  }
                >
                  {isGpsSharingLive ? (
                    <Radio className="h-6 w-6" />
                  ) : (
                    <MapPinOff className="h-6 w-6" />
                  )}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#f2c966]">
                    {isGpsSharingLive ? 'Broadcast Telemetry Active' : 'Privacy Standby Mode'}
                  </p>
                  <p className="mt-1.5 text-lg font-extrabold leading-snug tracking-[-0.02em] text-white sm:text-xl">
                    {isGpsSharingLive
                      ? `Live GPS sharing ACTIVE — visible to students on ${assignedRoute?.name ?? 'assigned route'}. Stops immediately when trip ends.`
                      : 'GPS sharing OFF — location is not tracked'}
                  </p>
                  <p className="mt-1.5 text-xs leading-5 text-slate-400">
                    {isGpsSharingLive
                      ? stationaryPaused
                        ? 'Bus stationary for 45 s — GPS polling auto-paused to save battery.'
                        : `${gpsSourceLabel} · Throttled every ${Math.round(DRIVER_GPS_THROTTLE_MS / 1000)} s`
                      : isTripPaused
                        ? 'Trip is paused. Location broadcast is halted until you tap Resume Trip.'
                        : activeTrip?.status === 'ended'
                          ? 'Trip ended. GPS watch cleared and bus marked parked.'
                        : activeTrip?.status === 'arrived'
                          ? `Bus reached ${assignedRoute?.stops[assignedRoute.stops.length - 1]?.name ?? 'final stop'}. GPS location access stopped automatically.`
                          : 'GPS is NOT accessed before starting at the initial stop. Scan the static in-bus QR once inside the bus to start sharing.'}
                  </p>
                </div>
              </div>

              <span
                className={
                  isGpsSharingLive
                    ? 'inline-flex shrink-0 items-center gap-2 rounded-full bg-emerald-500/15 px-3.5 py-1.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-400/30'
                    : 'inline-flex shrink-0 items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-bold text-slate-300 ring-1 ring-white/15'
                }
              >
                <span
                  className={
                    isGpsSharingLive
                      ? 'live-dot h-2 w-2 rounded-full bg-emerald-400'
                      : 'h-2 w-2 rounded-full bg-slate-400'
                  }
                  aria-hidden="true"
                />
                {isGpsSharingLive ? 'LIVE ON AIR' : 'OFF'}
              </span>
            </div>

            {assignedRoute && assignedBus && (
              <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-white/10 pt-5 sm:grid-cols-4">
                <div className="rounded-2xl bg-white/5 px-3.5 py-2.5">
                  <p className="text-[11px] font-semibold text-slate-400">Bus &amp; Plate</p>
                  <p className="mt-0.5 text-sm font-bold text-white">
                    {assignedBus.code} · {assignedBus.registrationNumber}
                  </p>
                </div>
                <div className="rounded-2xl bg-white/5 px-3.5 py-2.5">
                  <p className="text-[11px] font-semibold text-slate-400">Route Departure</p>
                  <p className="mt-0.5 text-sm font-bold text-[#f2c966] tabular-eta">
                    {assignedRoute.code} · {assignedRoute.startTime}
                  </p>
                </div>
                <div className="rounded-2xl bg-white/5 px-3.5 py-2.5">
                  <p className="text-[11px] font-semibold text-slate-400">Next Stop</p>
                  <p className="mt-0.5 truncate text-sm font-bold text-white">
                    {activeTrip?.reachedCollege
                      ? 'College Main Gate'
                      : nextStopEta?.stopName ?? assignedRoute.stops[0]?.name ?? 'Origin Stop'}
                  </p>
                </div>
                <div className="rounded-2xl bg-white/5 px-3.5 py-2.5">
                  <p className="text-[11px] font-semibold text-slate-400">Progress</p>
                  <p className="mt-0.5 text-sm font-bold text-emerald-300 tabular-eta">
                    {passedCount} / {totalStopsCount} stops · {assignedRoute.totalDistanceKm.toFixed(1)} km
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Live QR Student Boarding Attendance on This Bus */}
          {assignedRoute && (
            <section
              aria-label="Live onboard student attendance"
              className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
            >
              {(() => {
                const routeAttendance = (state.attendance ?? []).filter(
                  (a) =>
                    a.routeId === assignedRoute.id ||
                    (assignedBus &&
                      a.busCode.toUpperCase() === assignedBus.code.toUpperCase())
                );
                const onboardNow = routeAttendance.filter(
                  (a) => a.status === 'in_bus'
                );
                const alightedToday = routeAttendance.filter(
                  (a) => a.status === 'left_bus'
                );
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
                          <Users className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div>
                          <h2 className="text-base font-extrabold text-slate-950">
                            Live Student QR Attendance
                          </h2>
                          <p className="text-xs text-slate-500">
                            Students scan the door QR when boarding and leaving
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-extrabold">
                        <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-800">
                          {onboardNow.length} In Bus
                        </span>
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">
                          {alightedToday.length} Left Bus
                        </span>
                      </div>
                    </div>

                    {routeAttendance.length > 0 && (
                      <div className="mt-4 grid gap-2 sm:grid-cols-2">
                        {routeAttendance.slice(0, 8).map((rec) => {
                          const inBus = rec.status === 'in_bus';
                          return (
                            <div
                              key={rec.id}
                              className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs ${
                                inBus
                                  ? 'border-emerald-200 bg-emerald-50/70'
                                  : 'border-slate-200 bg-[#f5f8f7]'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="truncate font-extrabold text-slate-950">
                                  {rec.studentName}
                                </p>
                                <p className="truncate text-[11px] text-slate-500">
                                  {rec.stopName ?? assignedRoute.code} · {rec.shift}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                                  inBus
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {inBus ? 'In Bus' : 'Left Bus'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                );
              })()}
            </section>
          )}

          {/* Active Delay Banner */}
          {activeTrip && activeTrip.activeDelayMinutes > 0 && (
            <div className="space-y-3">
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
              <button
                type="button"
                data-testid="driver-clear-delay"
                onClick={handleClearDelay}
                className="flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-2xl bg-white px-5 text-sm font-bold text-slate-900 shadow-sm ring-1 ring-slate-200 transition-colors hover:bg-slate-50"
              >
                <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                Clear Delay (Back On Time)
              </button>
            </div>
          )}

          {/* Static In-Bus QR Scanner Card (Main Privacy & Location Sharing Control) */}
          <section
            aria-label="In-bus static QR scanner for secure GPS sharing"
            className="rounded-[28px] border border-[#6c1d45]/20 bg-white p-5 shadow-sm sm:p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex min-w-0 flex-1 items-start gap-3.5">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#6c1d45] text-[#f2c966] shadow-md shadow-[#6c1d45]/20">
                  <QrCode className="h-6 w-6" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#6c1d45]">
                    In-Bus Verification · Web-Only GPS
                  </p>
                  <h2 className="mt-0.5 text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                    Scan Bus QR to {isGpsSharingLive ? 'Disable' : 'Share'} Live GPS
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-slate-600">
                    Scan the static QR sticker inside{' '}
                    <strong>{assignedBus?.code ?? 'your bus'}</strong> to share location securely to this website only. Scan again anytime to stop immediately. GPS automatically disables at the final stop and never runs before the first stop.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                data-testid="driver-open-qr-scanner"
                onClick={() => setQrScannerOpen(true)}
                className={
                  isGpsSharingLive
                    ? 'flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-2xl bg-rose-600 px-5 text-sm font-extrabold text-white shadow-lg shadow-rose-700/20 transition-colors hover:bg-rose-700'
                    : 'flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-2xl bg-[#6c1d45] px-5 text-sm font-extrabold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637]'
                }
              >
                <ScanLine className="h-5 w-5 text-[#f2c966]" aria-hidden="true" />
                <span>
                  {isGpsSharingLive
                    ? 'Scan Bus QR Again — Stop GPS'
                    : 'Scan In-Bus QR — Start GPS'}
                </span>
              </button>

              {assignedBus && (
                <button
                  type="button"
                  onClick={() => setBusQrModalOpen(true)}
                  className="flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-[#f5f8f7] px-5 text-sm font-bold text-slate-900 transition-colors hover:bg-slate-100"
                >
                  <QrCode className="h-4 w-4 text-[#6c1d45]" aria-hidden="true" />
                  <span>View Bus {assignedBus.code} Static QR</span>
                </button>
              )}
            </div>

            <div className="mt-3.5 flex items-center gap-2 rounded-2xl bg-emerald-50 px-3.5 py-2.5 text-[11px] font-semibold text-emerald-900">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>
                Zero tracking before initial stop · Auto-disables at{' '}
                {assignedRoute?.stops[assignedRoute.stops.length - 1]?.name ?? 'final stop'}
              </span>
            </div>
          </section>

          {/* Assigned Shift & Route Selector Card */}
          <section className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">
                  Shift Assignment
                </p>
                <h2 className="mt-1 text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                  Assigned Shift &amp; Route
                </h2>
              </div>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#6c1d45]/10 text-[#6c1d45]">
                <Bus className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>

            <div className="mt-4">
              <label
                htmlFor="driver-assignment-select"
                className="mb-1.5 block text-xs font-bold uppercase tracking-[0.12em] text-slate-500"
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
                className="min-h-[54px] w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base font-bold text-slate-950 outline-none transition-colors focus:border-emerald-600 focus:bg-white"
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

            {assignedRoute && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-[#f5f8f7] px-4 py-3">
                <div className="flex items-center gap-2.5 text-xs">
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl ${
                      assignedRoute.direction === 'from_college'
                        ? 'bg-[#6c1d45] text-[#f2c966]'
                        : 'bg-slate-950 text-[#f2c966]'
                    }`}
                  >
                    {assignedRoute.direction === 'from_college' ? (
                      <Moon className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Sun className="h-4 w-4" aria-hidden="true" />
                    )}
                  </span>
                  <div>
                    <p className="font-extrabold text-slate-950">
                      {assignedRoute.direction === 'from_college'
                        ? 'Evening Return Shift (Auto-Reversed)'
                        : 'Morning Pickup Shift (To PSG iTech)'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {assignedRoute.stops[0]?.name ?? 'Start'} →{' '}
                      {assignedRoute.stops[assignedRoute.stops.length - 1]?.name ?? 'End'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleReverseRouteShift}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold text-[#6c1d45] ring-1 ring-slate-200 transition-colors hover:bg-[#6c1d45] hover:text-white"
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  {assignedRoute.direction === 'from_college'
                    ? 'Switch to Morning'
                    : 'Reverse for Evening Return'}
                </button>
              </div>
            )}
          </section>

          {/* Live Bus Route Map for Driver / Conductor */}
          {assignedRoute && (
            <section className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">
                    Real-Time Bus Location
                  </p>
                  <h2 className="mt-0.5 text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                    {assignedBus?.code ?? assignedRoute.code} Live Route Map
                  </h2>
                </div>
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                  {assignedRoute.direction === 'from_college'
                    ? 'Evening ← Return'
                    : 'Morning → Campus'}
                </span>
              </div>
              <BusLiveMap
                stops={driverMapStops}
                routePath={driverMapPath}
                bus={driverBusMarker}
                center={
                  driverBusMarker
                    ? { lat: driverBusMarker.lat, lng: driverBusMarker.lng }
                    : assignedRoute.stops[0]?.location ?? PSGITECH_CAMPUS
                }
                followBus={Boolean(driverBusMarker)}
                routeColor="#6c1d45"
                heightClassName="h-[320px]"
                ariaLabel={`Live map for ${assignedRoute.name}`}
              />
            </section>
          )}

          {/* Oversized Primary Driver Trip Controls */}
          <section className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">
                Primary Controls
              </p>
              <h2 className="mt-1 text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                Trip Controls
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Oversized high-contrast buttons designed for safe stopped operation
              </p>
            </div>

            <div className="space-y-3.5">
              {/* Oversized Start Trip Button (>= 76px, zero "End Trip" text inside) */}
              <motion.button
                ref={engineScope}
                type="button"
                data-testid="driver-start-trip"
                aria-pressed={isGpsSharingLive}
                onClick={handleStartTrip}
                whileTap={prefersReduced ? undefined : { scale: 0.985 }}
                className={
                  isGpsSharingLive
                    ? 'relative flex min-h-[80px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl bg-slate-950 px-6 py-4 text-center text-white shadow-xl ring-2 ring-emerald-500/40 transition-colors hover:bg-slate-900 select-none'
                    : 'relative flex min-h-[80px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl bg-emerald-600 px-6 py-4 text-center text-white shadow-lg shadow-emerald-700/25 transition-colors hover:bg-emerald-700 select-none'
                }
              >
                <div className="flex items-center justify-center gap-3.5">
                  <span
                    className={
                      isGpsSharingLive
                        ? 'grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-500 text-slate-950'
                        : 'grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/15 text-white'
                    }
                    aria-hidden="true"
                  >
                    {isGpsSharingLive ? (
                      <Radio className="h-5 w-5" />
                    ) : (
                      <Play className="h-5 w-5 fill-current translate-x-0.5" />
                    )}
                  </span>
                  <div className="text-left">
                    <span className="block text-xl font-extrabold leading-tight tracking-[-0.02em]">
                      {isGpsSharingLive
                        ? 'Trip Running — Live GPS Active'
                        : isTripPaused
                          ? 'Resume Trip'
                          : 'Start Trip'}
                    </span>
                    <span className="mt-0.5 block text-xs font-medium text-white/80">
                      {isGpsSharingLive
                        ? 'Broadcasting live route position to students and parents'
                        : 'Tap once when safely stopped to begin live GPS broadcast'}
                    </span>
                  </div>
                </div>

                {isGpsSharingLive && (
                  <div
                    aria-hidden="true"
                    className="mt-3 h-2 w-full max-w-[260px] overflow-hidden rounded-full bg-white/10"
                  >
                    <motion.div
                      className="flex h-full items-center gap-3 px-1"
                      animate={prefersReduced ? undefined : { x: [0, -28] }}
                      transition={
                        prefersReduced
                          ? undefined
                          : { duration: 0.65, ease: 'linear', repeat: Infinity }
                      }
                    >
                      {Array.from({ length: 14 }).map((_, i) => (
                        <span
                          key={i}
                          className="block h-[2px] w-4 shrink-0 rounded-full bg-[#f2c966]"
                        />
                      ))}
                    </motion.div>
                  </div>
                )}
              </motion.button>

              {/* Pause / Resume & Report Delay */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  data-testid="driver-pause-trip"
                  disabled={!hasOpenTrip}
                  onClick={handlePauseOrResumeTrip}
                  className={
                    isTripPaused
                      ? 'flex min-h-[68px] w-full items-center justify-center gap-2.5 rounded-2xl bg-emerald-600 px-5 text-base font-bold text-white shadow-lg shadow-emerald-700/20 transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45'
                      : 'flex min-h-[68px] w-full items-center justify-center gap-2.5 rounded-2xl bg-slate-100 px-5 text-base font-bold text-slate-900 transition-colors hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-45'
                  }
                >
                  {isTripPaused ? (
                    <Play className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Pause className="h-5 w-5" aria-hidden="true" />
                  )}
                  {isTripPaused ? 'Resume Trip' : 'Pause Trip'}
                </button>

                <button
                  type="button"
                  data-testid="driver-report-delay"
                  disabled={!hasOpenTrip}
                  aria-expanded={delayPanelOpen}
                  aria-controls="driver-delay-panel"
                  onClick={() => setDelayPanelOpen((open: boolean) => !open)}
                  className="flex min-h-[68px] w-full items-center justify-center gap-2.5 rounded-2xl bg-[#6c1d45] px-5 text-base font-bold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <AlertTriangle className="h-5 w-5 text-[#f2c966]" aria-hidden="true" />
                  Report Delay
                </button>
              </div>

              {/* Delay Presets Panel */}
              {delayPanelOpen && hasOpenTrip && (
                <section
                  id="driver-delay-panel"
                  aria-label="Report route delay"
                  className="space-y-4 rounded-[24px] border border-[#6c1d45]/25 bg-[#f5f8f7] p-5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-extrabold text-slate-950">
                        Select Delay Reason
                      </h3>
                      <p className="text-xs text-slate-500">
                        Sends an instant alert to students &amp; parents without phone calls.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDelayPanelOpen(false)}
                      className="rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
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
                              ? 'flex min-h-[76px] flex-col items-start justify-center rounded-2xl bg-[#6c1d45] px-4 py-3 text-left text-white shadow-md shadow-[#6c1d45]/20 transition-colors'
                              : 'flex min-h-[76px] flex-col items-start justify-center rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left text-slate-900 transition-colors hover:border-[#6c1d45]/50'
                          }
                        >
                          <span className="flex items-center gap-2 text-base font-extrabold">
                            <Icon
                              className={
                                isSelected
                                  ? 'h-5 w-5 shrink-0 text-[#f2c966]'
                                  : 'h-5 w-5 shrink-0 text-[#6c1d45]'
                              }
                            />
                            {preset.label}
                          </span>
                          <span
                            className={
                              isSelected
                                ? 'mt-0.5 text-xs font-medium text-white/80'
                                : 'mt-0.5 text-xs text-slate-500'
                            }
                          >
                            {preset.description}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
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
                                ? 'min-h-[54px] rounded-2xl bg-slate-950 text-base font-extrabold tabular-eta text-[#f2c966] shadow-sm'
                                : 'min-h-[54px] rounded-2xl border border-slate-200 bg-white text-base font-extrabold tabular-eta text-slate-800 hover:border-slate-400'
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
                      className="mb-1.5 block text-xs font-bold uppercase tracking-[0.14em] text-slate-500"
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
                      className="min-h-[48px] w-full rounded-2xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 outline-none focus:border-emerald-600"
                    />
                  </div>

                  <button
                    type="button"
                    data-testid="driver-confirm-delay"
                    onClick={handleConfirmDelay}
                    className="flex min-h-[64px] w-full items-center justify-center gap-2.5 rounded-2xl bg-[#6c1d45] px-5 text-base font-bold text-white shadow-lg shadow-[#6c1d45]/25 transition-colors hover:bg-[#581637]"
                  >
                    <AlertTriangle className="h-5 w-5 text-[#f2c966]" aria-hidden="true" />
                    Send Delay Alert (+{selectedDelayMinutes} Min)
                  </button>
                </section>
              )}

              {/* Advance Bus 1 Step (GPS Simulator) */}
              <button
                type="button"
                data-testid="driver-advance-gps"
                disabled={!isGpsSharingLive || Boolean(activeTrip?.reachedCollege)}
                onClick={handleAdvanceStep}
                className="flex min-h-[64px] w-full items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-5 text-base font-bold text-slate-900 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Navigation className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                Advance Bus 1 Step (GPS Simulator)
              </button>

              {/* Oversized End Trip Control (>= 68px) */}
              <button
                type="button"
                data-testid="driver-end-trip"
                disabled={!canEndTrip}
                onClick={handleEndTrip}
                className="flex min-h-[68px] w-full items-center justify-center gap-2.5 rounded-2xl bg-rose-600 px-5 text-base font-extrabold text-white shadow-lg shadow-rose-700/20 transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Square className="h-5 w-5 fill-current" aria-hidden="true" />
                End Trip &amp; Stop GPS
              </button>
            </div>
          </section>

          {/* Live Route Telemetry OR Parked State */}
          {hasOpenTrip || activeTrip?.status === 'arrived' ? (
            <section className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">
                    Telemetry Feed
                  </p>
                  <h2 className="mt-1 text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                    Live Bus Telemetry
                  </h2>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600 tabular-eta">
                  Updated {formatClockTime(activeTrip?.updatedAt)}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-200/80 bg-[#f5f8f7] p-4">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
                    <Clock className="h-3.5 w-3.5 text-[#6c1d45]" aria-hidden="true" />
                    Next Stop
                  </p>
                  <p className="mt-1.5 text-base font-extrabold text-slate-950">
                    {activeTrip?.reachedCollege
                      ? assignedRoute?.stops[assignedRoute.stops.length - 1]?.name ??
                        'PSG iTech Campus'
                      : nextStopEta?.stopName ?? 'Origin Stop'}
                  </p>
                  <p className="mt-0.5 text-xs font-semibold tabular-eta text-emerald-700">
                    {activeTrip?.reachedCollege
                      ? 'Arrived at Main Gate'
                      : nextStopEta
                        ? `ETA ${nextStopEta.etaMinutes} min · ${nextStopEta.distanceRemainingKm.toFixed(1)} km`
                        : 'Awaiting first fix'}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-[#f5f8f7] p-4">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
                    <Gauge className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    Live Speed
                  </p>
                  <p className="mt-1.5 text-2xl font-extrabold tabular-eta text-slate-950">
                    {activeTrip?.currentLocation
                      ? `${Math.round(activeTrip.currentLocation.speedKmh)} km/h`
                      : '0 km/h'}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {passedCount} of {totalStopsCount} stops passed
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-[#f5f8f7] p-4">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
                    <Radio className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    GPS Accuracy
                  </p>
                  <p className="mt-1.5 text-2xl font-extrabold tabular-eta text-slate-950">
                    ±
                    {lastGpsAccuracyM ??
                      Math.round(activeTrip?.currentLocation?.accuracyM ?? 8)}{' '}
                    m
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Auto-pulse every {Math.round(AUTO_GPS_PULSE_MS / 1000)} s
                  </p>
                </div>
              </div>
            </section>
          ) : (
            <div className="rounded-[28px] border border-slate-200 bg-white p-2 shadow-sm">
              <EmptyGateState
                title="Bus parked — GPS sharing is OFF"
                description={
                  activeTrip?.status === 'ended'
                    ? `${assignedBus?.code ?? 'BUS-01'} completed its shift on ${assignedRoute?.name ?? 'this route'}. Location tracking stopped immediately.`
                    : `${assignedBus?.code ?? 'BUS-01'} is scheduled for ${assignedRoute?.startTime ?? '07:10'} on ${assignedRoute?.name ?? 'this route'}. Tap Start Trip when ready.`
                }
              />
            </div>
          )}

          {/* Offline Queue & Battery Saver Card */}
          <section className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
                  <BatteryCharging className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                    Offline Queue &amp; Battery Saver
                  </h2>
                  <p className="text-xs text-slate-500">
                    IndexedDB retry buffer and stationary auto-pause
                  </p>
                </div>
              </div>

              <span
                className={
                  isEffectivelyOffline
                    ? 'inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 ring-1 ring-amber-200'
                    : 'inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200'
                }
              >
                {isEffectivelyOffline ? (
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {isEffectivelyOffline ? 'Offline Queueing' : 'Online'}
              </span>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-200/80 bg-[#f5f8f7] p-3.5">
                  <p className="text-xs font-bold text-slate-500">GPS Throttle Interval</p>
                  <p className="mt-1 text-xl font-extrabold tabular-eta text-slate-950">
                    {Math.round(DRIVER_GPS_THROTTLE_MS / 1000)} s
                  </p>
                  <p className="text-[11px] text-slate-500">Battery &amp; data optimized</p>
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-[#f5f8f7] p-3.5">
                  <p className="text-xs font-bold text-slate-500">Stationary Auto-Pause</p>
                  <p className="mt-1 text-xl font-extrabold text-slate-950">
                    {stationaryPaused ? 'Auto-paused' : 'Active'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {stationaryPaused
                      ? `Stopped ${stationaryDurationSec} s (< ${STATIONARY_SPEED_THRESHOLD_KMH} km/h)`
                      : `Pauses if < ${STATIONARY_SPEED_THRESHOLD_KMH} km/h for 45 s`}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-[#f5f8f7] p-3.5">
                  <p className="text-xs font-bold text-slate-500">Queued Offline Points</p>
                  <p
                    data-testid="driver-offline-queue-count"
                    className="mt-1 text-xl font-extrabold tabular-eta text-slate-950"
                  >
                    {queueSnapshot.count}
                  </p>
                  <p className="text-[11px] text-slate-500">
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
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e7b343]/50 bg-[#FEF6E1] px-4 py-3 text-xs font-semibold text-slate-900">
                  <span>
                    {queueSnapshot.count} GPS fix
                    {queueSnapshot.count === 1 ? '' : 'es'} queued locally.
                    {isEffectivelyOffline
                      ? ' Turn off Offline Mode to flush automatically.'
                      : ' Ready to upload with exponential backoff.'}
                  </span>
                  {!isEffectivelyOffline && (
                    <button
                      type="button"
                      onClick={handleManualFlush}
                      disabled={queueSnapshot.flushing}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${queueSnapshot.flushing ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      Sync Now
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Quick Driver / Conductor Issue & Grievance Report */}
          <section
            aria-label="Report bus issue or grievance"
            className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm"
          >
            <div className="mb-4 flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#6c1d45]/10 text-[#6c1d45]">
                <MessageSquare className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-base font-extrabold text-slate-950">
                  Report Bus Issue / Grievance
                </h2>
                <p className="text-xs text-slate-500">
                  Send maintenance, roadblock, or passenger issues directly to Admin &amp; Management
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!grievanceSubject.trim() || !grievanceDescription.trim()) return;
                const ticket = store.submitGrievance({
                  submittedByEmail: selectedDriver?.email ?? 'driver@psgitech.ac.in',
                  submittedByName: selectedDriver?.name ?? 'Bus Crew',
                  submittedByRole: 'driver',
                  routeId: assignedRoute?.id ?? null,
                  busCode: assignedBus?.code ?? null,
                  category: grievanceCategory,
                  priority: grievancePriority,
                  subject: grievanceSubject.trim(),
                  description: grievanceDescription.trim(),
                });
                setGrievanceSubject('');
                setGrievanceDescription('');
                pushToast({
                  title: `Issue ${ticket.ticketNo} logged`,
                  body: 'Transport Admin and Management have been notified.',
                  severity: 'info',
                });
              }}
              className="space-y-3"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  aria-label="Issue category"
                  value={grievanceCategory}
                  onChange={(e) =>
                    setGrievanceCategory(e.target.value as GrievanceCategory)
                  }
                  className="h-10 rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-bold text-slate-900 outline-none focus:border-emerald-600 focus:bg-white"
                >
                  <option value="bus_condition">Bus Condition / Maintenance</option>
                  <option value="route_stop">Route / Stop Blockage</option>
                  <option value="delay">Traffic / Schedule Delay</option>
                  <option value="safety">Safety Concern</option>
                  <option value="other">Other</option>
                </select>
                <select
                  aria-label="Issue priority"
                  value={grievancePriority}
                  onChange={(e) =>
                    setGrievancePriority(e.target.value as GrievancePriority)
                  }
                  className="h-10 rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-bold text-slate-900 outline-none focus:border-emerald-600 focus:bg-white"
                >
                  <option value="low">Low Priority</option>
                  <option value="medium">Medium Priority</option>
                  <option value="high">High Priority</option>
                  <option value="urgent">Urgent (Escalates to Management)</option>
                </select>
              </div>
              <input
                type="text"
                required
                value={grievanceSubject}
                onChange={(e) => setGrievanceSubject(e.target.value)}
                placeholder="Brief issue summary..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
              />
              <textarea
                rows={2}
                required
                value={grievanceDescription}
                onChange={(e) => setGrievanceDescription(e.target.value)}
                placeholder="Details for Transport Admin & Management..."
                className="w-full rounded-xl border border-slate-200 bg-[#f5f8f7] p-3 text-xs font-medium text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
              />
              <button
                type="submit"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#6c1d45] px-4 text-xs font-bold text-white hover:bg-[#581637]"
              >
                <Send className="h-3.5 w-3.5 text-[#f2c966]" aria-hidden="true" />
                Submit Issue
              </button>
            </form>
          </section>

          <PrivacyNoteBanner variant="compact" privacyHref="/privacy" />
        </PageTransition>
        )}
      </main>

      <BusQrScannerModal
        open={qrScannerOpen}
        assignedBusCode={assignedBus?.code ?? assignedRoute?.code ?? null}
        isCurrentlySharing={isGpsSharingLive}
        onVerifiedScan={handleVerifiedBusQrToggle}
        onClose={() => setQrScannerOpen(false)}
      />

      <BusQrModal
        open={busQrModalOpen}
        busCode={assignedBus?.code ?? assignedRoute?.code ?? 'R1'}
        registrationNumber={assignedBus?.registrationNumber}
        routeLabel={assignedRoute?.name}
        onClose={() => setBusQrModalOpen(false)}
      />

      <AppFooter
        collegeName={COLLEGE_NAME}
        privacyHref="/privacy"
        transportContact={`${TRANSPORT_EMAIL} · ${TRANSPORT_PHONE}`}
      />
    </div>
  );
}

export default DriverPortal;
