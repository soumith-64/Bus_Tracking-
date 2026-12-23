'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRightLeft,
  Bell,
  BellRing,
  Bus,
  BusFront,
  Check,
  Clock,
  Copy,
  Cpu,
  Gauge,
  KeyRound,
  LogOut,
  Mail,
  Map as MapIcon,
  MapPin,
  MessageSquare,
  Moon,
  QrCode,
  Route,
  ScanLine,
  Send,
  Share2,
  ShieldCheck,
  Sun,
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
  StatusRoadProgress,
  StopTimeline,
  TurnSignalToggle,
  type MapStopPoint,
} from '@bus-track/ui';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  PSGITECH_CAMPUS,
  deriveStudentStatus,
  fetchRoadRoute,
  haversineDistanceKm,
  reverseRouteForReturn,
  type BusChangeRequestStatus,
  type GeoPoint,
  type GrievanceCategory,
  type GrievancePriority,
  type NotificationPreferences,
} from '@bus-track/shared';
import { useBusData } from '@/lib/busDataContext';
import { getFirebaseClient } from '@/lib/firebase';
import { parseAndVerifyBusQr } from '@/lib/busQr';
import { NotificationsBellPopover } from '@/components/NotificationsBellPopover';
import { StudentAttendanceQrModal } from './StudentAttendanceQrModal';
import { StudentProfileAndGrievances } from './StudentProfileAndGrievances';
import { StudentProfileDrawer } from './StudentProfileDrawer';
import {
  buildBusMarker,
  buildMapStops,
  buildTimelineStops,
  formatClockTime,
  formatShortTime,
  getHeadlineStatusText,
  getRouteDisplayName,
  getRouteOptionLabel,
  mapTripToBadge,
  resolveActiveBanner,
  resolveDisplayEta,
} from './routeFormatting';

type StudentSectionId =
  | 'status'
  | 'stops'
  | 'grievances'
  | 'alerts'
  | 'share'
  | 'request'
  | 'profile';
type WorkspaceTabId = 'overview' | 'grievances' | 'profile';
type PortalLocale = 'en' | 'ta';

const CAMPUS_NAME = 'PSG iTech, Coimbatore';
const CAMPUS_SHORT = 'PSG iTech';
const TRANSPORT_OFFICE_CONTACT = 'Transport Office · transport@psgitech.ac.in';

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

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

function getRequestStatusPill(status: BusChangeRequestStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'approved':
      return {
        label: 'Approved',
        className: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80',
      };
    case 'rejected':
      return {
        label: 'Rejected',
        className: 'bg-rose-50 text-rose-700 border border-rose-200/80',
      };
    default:
      return {
        label: 'Pending',
        className: 'bg-amber-50 text-amber-700 border border-amber-200/80',
      };
  }
}

export function StudentPortal() {
  const router = useRouter();
  const {
    state,
    store,
    ready,
    session,
    currentUser,
    userLocation,
    refreshUserLocation,
    signOut,
    pushToast,
    requestNotificationPermission,
  } = useBusData();

  const [activeTab, setActiveTab] = useState<StudentSectionId>('status');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTabId>('overview');
  const [profileDrawerOpen, setProfileDrawerOpen] = useState(false);
  const [attendanceQrOpen, setAttendanceQrOpen] = useState(false);
  const [followBus, setFollowBus] = useState(false);
  const [locale, setLocale] = useState<PortalLocale>('en');
  const [tripShiftOverride, setTripShiftOverride] = useState<
    'auto' | 'morning' | 'evening'
  >('auto');
  const [boardedOverride, setBoardedOverride] = useState<boolean | null>(null);
  const [roadPolylineByKey, setRoadPolylineByKey] = useState<
    Record<string, GeoPoint[]>
  >({});
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [pushPermission, setPushPermission] = useState<
    NotificationPermission | 'unsupported'
  >('default');
  const [selectedStopOverride, setSelectedStopOverride] = useState<string | null>(
    null,
  );
  const [localNotifications, setLocalNotifications] =
    useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);

  // Bus change / new bus request form state
  const [showPendingRequestForm, setShowPendingRequestForm] = useState(false);
  const [requestedRouteId, setRequestedRouteId] = useState('');
  const [travelDate, setTravelDate] = useState<string>(() => getTodayIsoDate());
  const [requestReason, setRequestReason] = useState('');

  const prevDelayMinutesRef = useRef<number | null>(null);
  const prevReachedCollegeRef = useRef<boolean | null>(null);
  const handledUrlAttendanceQrRef = useRef(false);

  // Redirect unauthenticated visitors back to login
  useEffect(() => {
    if (ready && !session) {
      router.replace('/');
    }
  }, [ready, session, router]);

  // Track connectivity & browser notification permission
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

  // Strict admin-only allocation lookup for the signed-in student
  const allocation = useMemo(() => {
    if (!session) return null;
    void state.allocations;
    return store.getStudentAllocation(session.email);
  }, [session, state.allocations, store]);

  const allocatedRoute = useMemo(() => {
    if (!allocation) return null;
    return state.routes.find((r) => r.id === allocation.routeId) ?? null;
  }, [allocation, state.routes]);

  // Single-route auto-reversal: Morning → PSG iTech / Evening ← Return (reversed)
  const effectiveDirection = useMemo<'to_college' | 'from_college'>(() => {
    if (tripShiftOverride === 'morning') return 'to_college';
    if (tripShiftOverride === 'evening') return 'from_college';
    return allocatedRoute?.direction ?? 'to_college';
  }, [allocatedRoute?.direction, tripShiftOverride]);

  const effectiveRoute = useMemo(() => {
    if (!allocatedRoute) return null;
    const base =
      allocatedRoute.direction === effectiveDirection
        ? allocatedRoute
        : reverseRouteForReturn(allocatedRoute);
    const cacheKey = `${base.id}:${base.direction}:${base.stops.length}`;
    const snapped = roadPolylineByKey[cacheKey];
    if (snapped && snapped.length >= 2) {
      return { ...base, polyline: snapped };
    }
    return base;
  }, [allocatedRoute, effectiveDirection, roadPolylineByKey]);

  // Automatically snap single-route stops to real Coimbatore roads via OSRM
  useEffect(() => {
    if (!allocatedRoute || allocatedRoute.stops.length < 2) return;
    const base =
      allocatedRoute.direction === effectiveDirection
        ? allocatedRoute
        : reverseRouteForReturn(allocatedRoute);
    const cacheKey = `${base.id}:${base.direction}:${base.stops.length}`;
    if (roadPolylineByKey[cacheKey]) return;
    if (base.polyline.length > base.stops.length + 2) return;

    let cancelled = false;
    void fetchRoadRoute(base.stops.map((s) => s.location)).then((res) => {
      if (cancelled || !res.snappedToRoads || res.polyline.length < 2) return;
      setRoadPolylineByKey((prev) => ({ ...prev, [cacheKey]: res.polyline }));
    });
    return () => {
      cancelled = true;
    };
  }, [allocatedRoute, effectiveDirection, roadPolylineByKey]);

  const allocatedBus = useMemo(() => {
    if (!allocation) return null;
    const busId = allocation.busId || allocatedRoute?.assignedBusId || '';
    if (!busId) return null;
    return state.buses.find((b) => b.id === busId) ?? null;
  }, [allocation, allocatedRoute?.assignedBusId, state.buses]);

  const activeTrip = useMemo(() => {
    if (!allocatedRoute) return null;
    return state.trips.find((t) => t.routeId === allocatedRoute.id) ?? null;
  }, [allocatedRoute, state.trips]);

  const assignedDriver = useMemo(() => {
    if (!allocatedRoute) return null;
    const driverId = activeTrip?.driverId ?? allocatedRoute.assignedDriverId;
    if (!driverId) return null;
    return state.drivers.find((d) => d.id === driverId) ?? null;
  }, [allocatedRoute, activeTrip?.driverId, state.drivers]);

  const selectedStopId = useMemo(() => {
    if (!allocatedRoute || allocatedRoute.stops.length === 0) return '';
    if (
      selectedStopOverride &&
      allocatedRoute.stops.some((s) => s.stopId === selectedStopOverride)
    ) {
      return selectedStopOverride;
    }
    if (
      allocation?.stopId &&
      allocatedRoute.stops.some((s) => s.stopId === allocation.stopId)
    ) {
      return allocation.stopId;
    }
    if (
      currentUser?.stopId &&
      allocatedRoute.stops.some((s) => s.stopId === currentUser.stopId)
    ) {
      return currentUser.stopId;
    }
    return allocatedRoute.stops[0]?.stopId ?? '';
  }, [allocatedRoute, selectedStopOverride, allocation?.stopId, currentUser?.stopId]);

  const selectedStop = useMemo(
    () =>
      allocatedRoute?.stops.find((s) => s.stopId === selectedStopId) ?? null,
    [allocatedRoute, selectedStopId],
  );

  // Sync saved notifications if student exists in store
  useEffect(() => {
    if (!currentUser?.notifications) return;
    setLocalNotifications((prev) => ({
      ...prev,
      enabled: currentUser.notifications.enabled ?? prev.enabled,
      tripStarted: currentUser.notifications.tripStarted ?? prev.tripStarted,
      approaching10m:
        currentUser.notifications.approaching10m ?? prev.approaching10m,
      delayOver10m:
        currentUser.notifications.delayOver10m ?? prev.delayOver10m,
      routeChange: currentUser.notifications.routeChange ?? prev.routeChange,
      reachedCollege:
        currentUser.notifications.reachedCollege ?? prev.reachedCollege,
      emailAlerts: currentUser.notifications.emailAlerts ?? prev.emailAlerts,
      smsAlerts: currentUser.notifications.smsAlerts ?? prev.smsAlerts,
      routeOptimizationConsent:
        currentUser.notifications.routeOptimizationConsent ??
        prev.routeOptimizationConsent,
      leadMinutes: currentUser.notifications.leadMinutes ?? prev.leadMinutes,
    }));
  }, [currentUser?.notifications]);

  // Routes selectable for bus change / new bus request
  const requestableRoutes = useMemo(() => {
    if (!allocatedRoute) return state.routes;
    const others = state.routes.filter((r) => r.id !== allocatedRoute.id);
    return others.length > 0 ? others : state.routes;
  }, [state.routes, allocatedRoute]);

  useEffect(() => {
    if (
      requestableRoutes.length > 0 &&
      !requestableRoutes.some((r) => r.id === requestedRouteId)
    ) {
      setRequestedRouteId(requestableRoutes[0]!.id);
    }
  }, [requestableRoutes, requestedRouteId]);

  const myRequests = useMemo(() => {
    if (!session) return [];
    const emailLower = session.email.toLowerCase();
    return state.busChangeRequests.filter(
      (r) => r.studentEmail.toLowerCase() === emailLower,
    );
  }, [session, state.busChangeRequests]);

  const routeNotices = useMemo(() => {
    if (!allocatedRoute) return [];
    const now = Date.now();
    return state.notices.filter(
      (n) =>
        (n.routeId === null || n.routeId === allocatedRoute.id) &&
        (n.expiresAt == null || n.expiresAt > now),
    );
  }, [allocatedRoute, state.notices]);

  const routeNotifications = useMemo(() => {
    if (!allocatedRoute) return [];
    return state.notifications
      .filter((n) => n.routeId === allocatedRoute.id || n.routeId === 'all')
      .slice(0, 5);
  }, [allocatedRoute, state.notifications]);

  const studentUid =
    currentUser?.uid ??
    (session
      ? `uid-${session.email.toLowerCase().replace(/[^a-z0-9]/g, '-')}`
      : '');

  const activeParentLink = useMemo(() => {
    if (!studentUid) return null;
    return (
      state.parentLinks.find(
        (l) => l.studentUid === studentUid && l.active,
      ) ?? null
    );
  }, [state.parentLinks, studentUid]);

  const displayedInviteCode = activeParentLink?.code ?? null;

  // Live QR Bus Attendance lookup for today
  const todayAttendanceRecords = useMemo(() => {
    if (!session) return [];
    const today = getTodayIsoDate();
    const emailLower = session.email.toLowerCase();
    return (state.attendance ?? []).filter(
      (a) => a.studentEmail.toLowerCase() === emailLower && a.dateIso === today,
    );
  }, [session, state.attendance]);

  const latestTodayAttendance = todayAttendanceRecords[0] ?? null;
  const isCheckedInBus = latestTodayAttendance?.status === 'in_bus';

  const handleAttendanceQrVerified = useCallback(
    (scannedBusCode: string) => {
      setAttendanceQrOpen(false);
      if (!session || !allocatedRoute) return;
      const shift: 'morning' | 'evening' =
        effectiveDirection === 'from_college' ? 'evening' : 'morning';
      const rec = store.toggleStudentBusAttendance({
        studentEmail: session.email,
        studentUid,
        studentName: allocation?.studentName || session.name,
        busCode: scannedBusCode,
        routeId: allocatedRoute.id,
        stopName: selectedStop?.name ?? null,
        shift,
      });

      if (rec.status === 'in_bus') {
        setBoardedOverride(true);
        pushToast({
          title: `Attendance Recorded — In Bus ${rec.busCode}`,
          body: `Checked into Bus ${rec.busCode} (${shift} shift). Scan again when you step off.`,
          severity: 'info',
        });
      } else {
        setBoardedOverride(false);
        pushToast({
          title: `Attendance Updated — Left Bus ${rec.busCode}`,
          body: `Marked as left Bus ${rec.busCode} safely.`,
          severity: 'info',
        });
      }
    },
    [
      allocatedRoute,
      allocation?.studentName,
      effectiveDirection,
      pushToast,
      selectedStop?.name,
      session,
      store,
      studentUid,
    ],
  );

  // Support scanning the static door QR directly with phone camera (/student?qrBus=R1&sig=...)
  useEffect(() => {
    if (
      !ready ||
      !session ||
      !allocatedRoute ||
      handledUrlAttendanceQrRef.current ||
      typeof window === 'undefined'
    ) {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    if (!params.has('qrBus') || !params.has('sig')) return;

    handledUrlAttendanceQrRef.current = true;
    const verified = parseAndVerifyBusQr(window.location.href);
    window.history.replaceState({}, '', window.location.pathname);
    if (!verified.valid) {
      pushToast({
        title: 'Invalid Bus QR',
        body: verified.reason,
        severity: 'alert',
      });
      return;
    }
    handleAttendanceQrVerified(verified.busCode);
  }, [
    allocatedRoute,
    handleAttendanceQrVerified,
    pushToast,
    ready,
    session,
  ]);

  // Trigger in-app toast when driver reports a delay or reaches college
  useEffect(() => {
    if (!activeTrip || !allocatedRoute) return;
    const currentDelay = activeTrip.activeDelayMinutes;
    const currentReached = activeTrip.reachedCollege;

    if (
      prevDelayMinutesRef.current !== null &&
      currentDelay >= 10 &&
      prevDelayMinutesRef.current < 10 &&
      localNotifications.delayOver10m
    ) {
      pushToast({
        title: `${getRouteDisplayName(allocatedRoute)} delayed by ${currentDelay} min`,
        body:
          activeTrip.activeDelayNote ||
          `Delay reported (${activeTrip.activeDelayReason ?? 'route'}).`,
        severity:
          activeTrip.activeDelayReason === 'breakdown' ? 'alert' : 'delay',
      });
    }

    if (
      prevReachedCollegeRef.current !== null &&
      currentReached &&
      !prevReachedCollegeRef.current &&
      localNotifications.reachedCollege
    ) {
      pushToast({
        title: `${allocatedBus?.code ?? 'Bus'} reached ${CAMPUS_SHORT}`,
        body: `${getRouteDisplayName(allocatedRoute)} arrived at campus.`,
        severity: 'info',
      });
    }

    prevDelayMinutesRef.current = currentDelay;
    prevReachedCollegeRef.current = currentReached;
  }, [
    activeTrip,
    allocatedRoute,
    allocatedBus?.code,
    localNotifications.delayOver10m,
    localNotifications.reachedCollege,
    pushToast,
  ]);

  const handleSignOut = useCallback(() => {
    signOut();
    router.replace('/');
  }, [signOut, router]);

  const persistPreferences = useCallback(
    (next: {
      stopId?: string;
      notifications?: NotificationPreferences;
      locale?: PortalLocale;
    }) => {
      if (!allocatedRoute || !studentUid) return;
      const validStop =
        next.stopId &&
          allocatedRoute.stops.some((s) => s.stopId === next.stopId)
          ? next.stopId
          : selectedStopId || allocatedRoute.stops[0]?.stopId || '';
      if (!validStop) return;

      store.updateStudentPreferences(studentUid, {
        routeId: allocatedRoute.id,
        stopId: validStop,
        notifications: next.notifications ?? localNotifications,
        locale: next.locale ?? locale,
      });
    },
    [
      allocatedRoute,
      studentUid,
      selectedStopId,
      localNotifications,
      locale,
      store,
    ],
  );

  const handleToggleLocale = useCallback(() => {
    const nextLocale: PortalLocale = locale === 'en' ? 'ta' : 'en';
    setLocale(nextLocale);
    persistPreferences({ locale: nextLocale });
  }, [locale, persistPreferences]);

  const handleStopChange = useCallback(
    (nextStopId: string) => {
      setSelectedStopOverride(nextStopId);
      persistPreferences({ stopId: nextStopId });
    },
    [persistPreferences],
  );

  const handleMapStopClick = useCallback(
    (stop: MapStopPoint) => {
      handleStopChange(stop.id);
      pushToast({
        title: 'Boarding stop updated',
        body: stop.name,
        severity: 'info',
      });
    },
    [handleStopChange, pushToast],
  );

  const handleToggleAlert = useCallback(
    (
      key: keyof Pick<
        NotificationPreferences,
        | 'tripStarted'
        | 'approaching10m'
        | 'delayOver10m'
        | 'routeChange'
        | 'emailAlerts'
        | 'smsAlerts'
        | 'routeOptimizationConsent'
      >,
      value: boolean,
    ) => {
      const nextPrefs: NotificationPreferences = {
        ...localNotifications,
        [key]: value,
      };
      setLocalNotifications(nextPrefs);
      persistPreferences({ notifications: nextPrefs });
    },
    [localNotifications, persistPreferences],
  );

  // Trigger background LLM route analysis after collecting a consented location sample
  const triggerBackgroundRouteAgent = useCallback(async (targetRouteId: string) => {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      const fb = getFirebaseClient();
      const token = await fb?.auth.currentUser?.getIdToken().catch(() => null);
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      await fetch('/api/agent/analyze-route', {
        method: 'POST',
        headers,
        body: JSON.stringify({ routeId: targetRouteId, autoFinalize: false }),
      });
    } catch {
      // Non-blocking background analysis
    }
  }, []);

  const handleToggleRouteConsent = useCallback(
    (accepted: boolean) => {
      handleToggleAlert('routeOptimizationConsent', accepted);
      if (!accepted) {
        pushToast({
          title: 'Route analysis sharing turned off',
          body: 'Your boarding location will no longer be sampled for route optimization.',
          severity: 'info',
        });
        return;
      }

      refreshUserLocation();
      if (session && allocatedRoute) {
        const fallbackPoint = userLocation ?? selectedStop?.location ?? null;
        if (fallbackPoint) {
          store.recordStudentLocationSample({
            studentEmail: session.email,
            routeId: allocatedRoute.id,
            stopId: selectedStopId || null,
            lat: fallbackPoint.lat,
            lng: fallbackPoint.lng,
            accuracyM: userLocation ? 12 : 30,
          });
          void triggerBackgroundRouteAgent(allocatedRoute.id);
        }
      }

      pushToast({
        title: 'Thank you — Route Optimization Active',
        body: 'Your consented boarding location helps the Route Agent refine this corridor.',
        severity: 'info',
      });
    },
    [
      allocatedRoute,
      handleToggleAlert,
      pushToast,
      refreshUserLocation,
      selectedStop?.location,
      selectedStopId,
      session,
      store,
      triggerBackgroundRouteAgent,
      userLocation,
    ],
  );

  // Regularly collect consented student location data (every 60s while opted in) & re-analyze route
  useEffect(() => {
    if (
      !localNotifications.routeOptimizationConsent ||
      !session ||
      !allocatedRoute
    ) {
      return;
    }

    const collectSample = () => {
      const point = userLocation ?? selectedStop?.location;
      if (!point) return;
      store.recordStudentLocationSample({
        studentEmail: session.email,
        routeId: allocatedRoute.id,
        stopId: selectedStopId || null,
        lat: point.lat,
        lng: point.lng,
        accuracyM: userLocation ? 12 : 35,
      });
      void triggerBackgroundRouteAgent(allocatedRoute.id);
    };

    const timer = setInterval(collectSample, 60_000);
    return () => clearInterval(timer);
  }, [
    allocatedRoute,
    localNotifications.routeOptimizationConsent,
    selectedStop?.location,
    selectedStopId,
    session,
    store,
    triggerBackgroundRouteAgent,
    userLocation,
  ]);

  const handleSendTestWebAlert = useCallback(() => {
    const busLabel = allocatedBus?.code ?? allocatedRoute?.code ?? 'Bus';
    const stopLabel = selectedStop?.name ?? 'your boarding stop';
    const title = `${busLabel} Live Alert Active`;
    const body = `You will get live updates as ${busLabel} approaches ${stopLabel}.`;
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      window.Notification.permission === 'granted'
    ) {
      try {
        new window.Notification(title, { body });
      } catch {
        // Fallback to in-app toast
      }
    }
    pushToast({ title, body, severity: 'info' });
  }, [allocatedBus?.code, allocatedRoute?.code, selectedStop?.name, pushToast]);

  const handleEnablePush = useCallback(async () => {
    const result = await requestNotificationPermission();
    setPushPermission(result);
    if (result === 'granted') {
      pushToast({
        title: 'Push alerts enabled',
        body: 'You will receive live bus notifications.',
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
        body: 'Live alerts will appear inside this portal.',
        severity: 'info',
      });
    }
  }, [requestNotificationPermission, pushToast]);

  const handleGenerateParentCode = useCallback(() => {
    if (!studentUid || !allocatedRoute || !selectedStopId) return;
    const link = store.generateParentCode(
      studentUid,
      allocatedRoute.id,
      selectedStopId,
    );
    setCopiedCode(false);
    setCopiedLink(false);
    pushToast({
      title: 'Parent invite code generated',
      body: `Code ${link.code} is ready to share.`,
      severity: 'info',
    });
  }, [studentUid, allocatedRoute, selectedStopId, store, pushToast]);

  const handleCopyCode = useCallback(async () => {
    if (!displayedInviteCode) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(displayedInviteCode);
      }
      setCopiedCode(true);
      pushToast({
        title: 'Invite code copied',
        body: displayedInviteCode,
        severity: 'info',
      });
      setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      pushToast({
        title: `Code: ${displayedInviteCode}`,
        body: 'Copy the 6-character code above.',
        severity: 'info',
      });
    }
  }, [displayedInviteCode, pushToast]);

  const handleCopyShareLink = useCallback(async () => {
    if (!displayedInviteCode) return;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : '';
    const url = `${origin}/parent?code=${encodeURIComponent(displayedInviteCode)}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
      }
      setCopiedLink(true);
      pushToast({
        title: 'Parent link copied',
        body: `Direct link for ${displayedInviteCode} copied.`,
        severity: 'info',
      });
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      pushToast({
        title: 'Share link',
        body: url,
        severity: 'info',
      });
    }
  }, [displayedInviteCode, pushToast]);

  const handleSubmitBusRequest = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!session || !requestedRouteId) return;
      const targetRoute = state.routes.find((r) => r.id === requestedRouteId);
      if (!targetRoute) return;

      const trimmedReason = requestReason.trim();
      if (!trimmedReason) {
        pushToast({
          title: 'Reason required',
          body: 'Enter a short reason for your bus request.',
          severity: 'delay',
        });
        return;
      }

      store.submitBusChangeRequest({
        studentEmail: session.email,
        studentName: allocation?.studentName || session.name,
        fromRouteId: allocatedRoute?.id ?? null,
        requestedRouteId: targetRoute.id,
        requestedBusId: targetRoute.assignedBusId,
        travelDate: travelDate || getTodayIsoDate(),
        reason: trimmedReason,
      });

      setRequestReason('');
      setShowPendingRequestForm(false);
      pushToast({
        title: 'Request sent to Transport Admin',
        body: `Requested ${getRouteDisplayName(targetRoute)} for ${travelDate}.`,
        severity: 'info',
      });
    },
    [
      session,
      requestedRouteId,
      state.routes,
      requestReason,
      travelDate,
      allocation?.studentName,
      allocatedRoute?.id,
      store,
      pushToast,
    ],
  );

  const scrollToSection = useCallback((sectionId: StudentSectionId) => {
    setActiveTab(sectionId);
    if (sectionId === 'grievances') {
      setWorkspaceTab('grievances');
      if (typeof window !== 'undefined') {
        requestAnimationFrame(() => {
          document
            .getElementById('student-workspace-tabs')
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
      return;
    }
    if (sectionId === 'profile') {
      setWorkspaceTab('profile');
      if (typeof window !== 'undefined') {
        requestAnimationFrame(() => {
          document
            .getElementById('student-workspace-tabs')
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
      return;
    }

    setWorkspaceTab('overview');
    if (typeof document === 'undefined') return;
    requestAnimationFrame(() => {
      if (sectionId === 'status') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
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
    });
  }, []);

  if (!ready || !session) {
    return (
      <BusRoadLoader
        size="fullscreen"
        label="Loading student portal..."
      />
    );
  }

  const studentFullName = allocation?.studentName || session.name;
  const studentFirstName = studentFullName.split(/\s+/)[0] || 'Student';
  const studentInitials = getInitials(studentFullName);
  const isTamil = locale === 'ta';
  const activeDelayAlert = resolveActiveBanner(activeTrip, []);
  const myGrievanceCount = state.grievances.filter(
    (g) => g.submittedByEmail.toLowerCase() === session.email.toLowerCase(),
  ).length;
  const openGrievanceCount = state.grievances.filter(
    (g) =>
      g.submittedByEmail.toLowerCase() === session.email.toLowerCase() &&
      g.status !== 'resolved' &&
      g.status !== 'closed',
  ).length;

  const renderFloatingHeader = (hasAlertsSection: boolean) => (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 px-3 pt-3 sm:px-5 sm:pt-4 md:px-7 md:pt-6">
      <Link
        href="/"
        className="pointer-events-auto flex min-w-0 items-center gap-2 rounded-xl bg-white/95 px-2.5 py-1.5 shadow-md shadow-slate-900/10 backdrop-blur-xl transition-transform hover:-translate-y-0.5 md:px-3 md:py-2"
      >
        <span className="flex items-center gap-1.5 md:hidden">
          <Brand compact />
          <span className="truncate text-xs font-extrabold tracking-[-0.03em] text-[#6c1d45]">
            PSGiTech
          </span>
        </span>
        <span className="hidden md:inline-flex">
          <Brand />
        </span>
      </Link>

      {hasAlertsSection && (
        <div
          role="tablist"
          aria-label="Student portal quick tabs"
          className="pointer-events-auto hidden items-center gap-1 rounded-2xl bg-white/95 p-1 shadow-md shadow-slate-900/10 backdrop-blur-xl md:inline-flex"
        >
          <button
            type="button"
            role="tab"
            aria-selected={workspaceTab === 'overview'}
            onClick={() => scrollToSection('status')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition-colors ${
              workspaceTab === 'overview'
                ? 'bg-[#6c1d45] text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <MapIcon size={14} aria-hidden="true" />
            <span>Live Map &amp; Route</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={workspaceTab === 'grievances'}
            onClick={() => scrollToSection('grievances')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition-colors ${
              workspaceTab === 'grievances'
                ? 'bg-[#6c1d45] text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <MessageSquare size={14} aria-hidden="true" />
            <span>Grievance</span>
            {myGrievanceCount > 0 && (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                {myGrievanceCount}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={workspaceTab === 'profile'}
            onClick={() => scrollToSection('profile')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition-colors ${
              workspaceTab === 'profile'
                ? 'bg-[#6c1d45] text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <User size={14} aria-hidden="true" />
            <span>Profile</span>
          </button>
        </div>
      )}

      <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
        {!isOnline && (
          <span
            role="status"
            className="hidden items-center gap-1 rounded-full bg-amber-50/95 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 shadow-md sm:inline-flex"
          >
            <WifiOff size={13} aria-hidden="true" />
            <span>Offline</span>
          </span>
        )}

        <NotificationsBellPopover
          notices={routeNotices}
          notifications={routeNotifications}
          activeDelay={activeDelayAlert}
          onOpenSettings={
            hasAlertsSection ? () => scrollToSection('alerts') : undefined
          }
        />

        <button
          type="button"
          data-testid="logout-btn"
          onClick={handleSignOut}
          aria-label="Sign out"
          title={isTamil ? 'வெளியேறு' : 'Sign out'}
          className="grid h-9 w-9 place-items-center rounded-xl bg-white/95 text-slate-900 shadow-md shadow-slate-900/10 backdrop-blur-xl transition-colors hover:bg-white hover:text-rose-700"
        >
          <LogOut size={16} aria-hidden="true" />
        </button>

        <button
          type="button"
          data-testid="student-profile-avatar"
          onClick={() => setProfileDrawerOpen(true)}
          aria-label={`Open profile for ${studentFullName}`}
          title={`My Profile (${session.email})`}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#6c1d45] text-[11px] font-extrabold text-[#f2c966] shadow-md shadow-[#6c1d45]/25 ring-2 ring-white transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-emerald-500"
        >
          {studentInitials}
        </button>
      </div>
    </header>
  );

  const profileDrawerElement = (
    <StudentProfileDrawer
      open={profileDrawerOpen}
      onClose={() => setProfileDrawerOpen(false)}
      studentEmail={session.email}
      studentName={studentFullName}
      studentInitials={studentInitials}
      profile={currentUser}
      allocatedBus={allocatedBus}
      allocatedRoute={allocatedRoute}
      selectedStop={selectedStop}
      assignedDriver={assignedDriver}
      locale={locale}
      followBus={followBus}
      onToggleLocale={handleToggleLocale}
      onToggleFollowBus={() => setFollowBus((prev) => !prev)}
      onSaveProfile={(patch) => {
        store.upsertStudentProfile(session.email, patch);
        pushToast({
          title: 'Profile updated',
          body: 'Your student profile details have been saved.',
          severity: 'info',
        });
      }}
      onJumpToSection={(section) => {
        scrollToSection(section);
      }}
      onSignOut={handleSignOut}
    />
  );

  // =========================================================================
  // 1. PENDING ALLOCATION STATE (No bus allotted by Admin yet)
  // =========================================================================
  if (!allocation || !allocatedRoute) {
    return (
      <div className="flex min-h-[100svh] flex-col bg-[#eef3f1] text-slate-950">
        <main className="relative flex-1 overflow-x-hidden bg-[#eef3f1] text-slate-950">
          <section
            aria-label="Campus map and allocation status"
            className="relative w-full md:h-[100svh] md:min-h-[720px]"
          >
            <div className="relative h-[54svh] min-h-[380px] w-full md:h-full">
              <div
                id="student-map"
                data-testid="live-map"
                role="region"
                aria-label="Live campus map"
                className="h-full w-full"
              >
                <BusLiveMap
                  borderless
                  stops={[]}
                  userLocation={userLocation}
                  center={userLocation ?? PSGITECH_CAMPUS}
                  zoom={14}
                  controlsPosition="top-right"
                  heightClassName="h-full"
                  ariaLabel="Interactive campus map"
                />
              </div>

              <div
                aria-hidden="true"
                className="map-shade pointer-events-none absolute inset-x-0 top-0 z-10 h-24"
              />

              {renderFloatingHeader(false)}
            </div>

            {/* Floating Frosted Bottom-Left Pending Card */}
            <div
              id="student-status"
              className="relative z-20 -mt-5 mx-3 pb-6 sm:mx-5 md:absolute md:bottom-6 md:left-7 md:m-0 md:max-h-[calc(100svh-112px)] md:w-[432px] md:overflow-y-auto md:pb-0"
            >
              <div className="rounded-[28px] border border-white/75 bg-white/96 p-5 shadow-[0_18px_60px_rgba(15,23,42,0.14)] backdrop-blur-2xl">
                <p className="truncate text-xs font-bold uppercase tracking-[0.16em] text-[#6c1d45]">
                  {isTamil
                    ? `காலை வணக்கம், ${studentFirstName}`
                    : `Good morning, ${studentFirstName}`}
                </p>

                <div className="mt-3 rounded-[22px] bg-slate-950 p-5 text-white">
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#6c1d45] text-[#f2c966]">
                      <BusFront size={20} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h1 className="text-lg font-extrabold tracking-[-0.03em] text-white">
                        {isTamil
                          ? 'பேருந்து ஒதுக்கீடு நிலுவையில் உள்ளது'
                          : 'Bus allocation pending'}
                      </h1>
                    </div>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-slate-300">
                    Transport admin has not allotted a bus to {session.email} yet.
                  </p>
                </div>

                {state.routes.length > 0 && (
                  <div
                    data-testid="bus-change-request-card"
                    className="mt-4"
                  >
                    {!showPendingRequestForm ? (
                      <button
                        type="button"
                        onClick={() => setShowPendingRequestForm(true)}
                        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-4 text-xs font-extrabold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637]"
                      >
                        <Send size={15} aria-hidden="true" />
                        <span>{isTamil ? 'பேருந்து கோரிக்கை' : 'Request a bus'}</span>
                      </button>
                    ) : (
                      <form
                        onSubmit={handleSubmitBusRequest}
                        className="space-y-3 rounded-2xl border border-slate-200/80 bg-[#f5f8f7] p-4"
                      >
                        <div className="flex items-center justify-between">
                          <h2 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#6c1d45]">
                            {isTamil ? 'பேருந்து கோரிக்கை' : 'Request a bus'}
                          </h2>
                          <button
                            type="button"
                            onClick={() => setShowPendingRequestForm(false)}
                            className="text-xs font-bold text-slate-500 hover:text-slate-900"
                          >
                            Cancel
                          </button>
                        </div>

                        <div>
                          <label
                            htmlFor="pending-req-route"
                            className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"
                          >
                            Route
                          </label>
                          <select
                            id="pending-req-route"
                            value={requestedRouteId}
                            onChange={(e) => setRequestedRouteId(e.target.value)}
                            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-900 focus:border-[#6c1d45] focus:outline-none"
                          >
                            {state.routes.map((route) => {
                              const bus = state.buses.find(
                                (b) => b.id === route.assignedBusId,
                              );
                              return (
                                <option key={route.id} value={route.id}>
                                  {getRouteOptionLabel(route)}
                                  {bus ? ` · ${bus.code}` : ''}
                                </option>
                              );
                            })}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="pending-req-date"
                            className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"
                          >
                            Travel Date
                          </label>
                          <input
                            id="pending-req-date"
                            type="date"
                            value={travelDate}
                            onChange={(e) => setTravelDate(e.target.value)}
                            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-900 focus:border-[#6c1d45] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="pending-req-reason"
                            className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"
                          >
                            Reason
                          </label>
                          <input
                            id="pending-req-reason"
                            type="text"
                            maxLength={140}
                            value={requestReason}
                            onChange={(e) => setRequestReason(e.target.value)}
                            placeholder="New semester boarding stop"
                            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-[#6c1d45] focus:outline-none"
                          />
                        </div>

                        <button
                          type="submit"
                          className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#6c1d45] px-4 text-xs font-extrabold text-white transition-colors hover:bg-[#581637]"
                        >
                          <Send size={14} aria-hidden="true" />
                          <span>Submit Request</span>
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {myRequests.length > 0 && (
                  <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                      Your Requests
                    </p>
                    {myRequests.map((req) => {
                      const targetRoute = state.routes.find(
                        (r) => r.id === req.requestedRouteId,
                      );
                      const pill = getRequestStatusPill(req.status);
                      return (
                        <div
                          key={req.id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-[#f5f8f7] px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-bold text-slate-900">
                              {targetRoute
                                ? getRouteDisplayName(targetRoute)
                                : req.requestedRouteId}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              {req.travelDate} · {req.reason}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${pill.className}`}
                          >
                            {pill.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>
        </main>

        <AppFooter
          collegeName={CAMPUS_NAME}
          privacyHref="/privacy"
          transportContact={TRANSPORT_OFFICE_CONTACT}
        />

        {profileDrawerElement}
      </div>
    );
  }

  // =========================================================================
  // 2. ALLOCATED STUDENT LIVE VIEW
  // =========================================================================
  const displayRoute = effectiveRoute ?? allocatedRoute;
  const statusSummary = deriveStudentStatus({
    trip: activeTrip,
    route: displayRoute,
    stopId: selectedStopId,
  });

  const badge = mapTripToBadge(activeTrip, statusSummary);
  const headlineStatus = getHeadlineStatusText(activeTrip, statusSummary);
  const displayEta = resolveDisplayEta(
    activeTrip,
    displayRoute,
    selectedStopId,
  );
  const timelineStops = buildTimelineStops(
    displayRoute,
    activeTrip,
    selectedStopId,
  );
  const mapStops = buildMapStops(displayRoute, activeTrip, selectedStopId);
  const busMarker = buildBusMarker(activeTrip, allocatedBus?.code);

  // Auto-detect boarding if student's real GPS is within 120m of the live bus, with 1-tap manual override
  const autoBoarded = Boolean(
    userLocation &&
    busMarker &&
    haversineDistanceKm(userLocation, {
      lat: busMarker.lat,
      lng: busMarker.lng,
    }) <= 0.12,
  );
  const hasBoarded =
    boardedOverride !== null
      ? boardedOverride
      : latestTodayAttendance !== null
        ? isCheckedInBus
        : autoBoarded;

  // Student's visible location pointer (live GPS if available, else their boarding/drop stop)
  const myPointerLocation = userLocation ?? selectedStop?.location ?? null;

  // Dynamic highlight segment along the single road route:
  // - Before boarding: Amber highlight strictly between Bus -> My Location
  // - After boarding (Morning): Emerald highlight strictly between Bus -> College (end point)
  // - After boarding (Evening): Emerald highlight strictly between Bus -> My Drop Point
  const morningEndPoint =
    displayRoute.stops[displayRoute.stops.length - 1]?.location ??
    PSGITECH_CAMPUS;
  const eveningDropPoint =
    selectedStop?.location ??
    displayRoute.stops[displayRoute.stops.length - 1]?.location ??
    null;

  const highlightSegment = (() => {
    if (!busMarker) return null;
    const busPos = { lat: busMarker.lat, lng: busMarker.lng };

    if (!hasBoarded) {
      if (!myPointerLocation) return null;
      return {
        from: busPos,
        to: myPointerLocation,
        color: '#F2B01E',
        connectToEndpoint: true,
      };
    }

    const destinationPoint =
      effectiveDirection === 'from_college' ? eveningDropPoint : morningEndPoint;
    if (!destinationPoint) return null;
    return {
      from: busPos,
      to: destinationPoint,
      color: '#10B981',
      connectToEndpoint: false,
    };
  })();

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
        ? allocatedRoute.stops.length
        : Math.max(0, activeTrip.lastPassedStopIndex + 1)
      : 0;

  const nextStopName =
    isTripRunning && activeTrip && !isArrived
      ? allocatedRoute.stops[activeTrip.nextStopIndex]?.name
      : undefined;

  const lastUpdatedTs = Math.max(activeTrip?.updatedAt ?? 0, state.updatedAt);
  const routeAccentColor = getRouteAccentColor(allocatedRoute.id);
  const speedText =
    isTripRunning && activeTrip?.currentLocation
      ? `${Math.round(activeTrip.currentLocation.speedKmh)} km/h`
      : 'Parked';
  const etaNumeral =
    displayEta.minutes === null
      ? '--'
      : String(Math.max(0, Math.round(displayEta.minutes)));
  const routeProposal =
    (state.routeProposals ?? []).find((p) => p.routeId === allocatedRoute.id) ??
    null;

  return (
    <div className="flex min-h-[100svh] flex-col bg-[#eef3f1] text-slate-950">
      <main className="relative flex-1 overflow-x-hidden bg-[#eef3f1] pb-[calc(76px+env(safe-area-inset-bottom))] text-slate-950 md:pb-0">
        {/* ============================================================
            1. FULL-BLEED INTERACTIVE MAPLIBRE GL HERO STAGE
        ============================================================ */}
        <section
          aria-label="Live bus map and status"
          className="relative w-full md:h-[100svh] md:min-h-[760px]"
        >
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
                minimalEndpointsOnly
                defaultViewMode="street"
                stops={mapStops}
                routePath={displayRoute.polyline}
                highlightSegment={highlightSegment}
                bus={busMarker}
                userLocation={myPointerLocation}
                routeColor={routeAccentColor}
                userStopId={selectedStopId}
                selectedStopId={selectedStopId}
                onStopClick={handleMapStopClick}
                followBus={followBus}
                controlsPosition="top-right"
                heightClassName="h-full"
                ariaLabel="Interactive bus route map"
              />
            </div>

            <div
              aria-hidden="true"
              className="map-shade pointer-events-none absolute inset-x-0 top-0 z-10 h-24"
            />

            {renderFloatingHeader(true)}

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
                {allocatedBus?.code ?? allocatedRoute.code}
              </span>
              <span className="text-slate-500">·</span>
              <span className="tabular-eta text-slate-300">
                {formatClockTime(lastUpdatedTs)}
              </span>
            </div>
          </div>

          {/* ============================================================
              2. FLOATING FROSTED BOTTOM-LEFT SHEET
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
                    {getRouteDisplayName(allocatedRoute)}
                  </h1>
                </div>

                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold tracking-wide ${isTripRunning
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

              {/* Single-Route Auto-Reversal Shift Toggle (Morning → Campus / Evening ← Return) */}
              <div className="mt-3.5 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setTripShiftOverride('morning')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-[11px] font-extrabold transition-colors ${effectiveDirection === 'to_college'
                    ? 'bg-slate-950 text-[#f2c966] shadow-sm'
                    : 'text-slate-600 hover:text-slate-950'
                    }`}
                >
                  <Sun size={13} aria-hidden="true" />
                  <span>Morning → Campus</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTripShiftOverride('evening')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-[11px] font-extrabold transition-colors ${effectiveDirection === 'from_college'
                    ? 'bg-[#6c1d45] text-[#f2c966] shadow-sm'
                    : 'text-slate-600 hover:text-slate-950'
                    }`}
                >
                  <Moon size={13} aria-hidden="true" />
                  <span>Evening ← Return</span>
                </button>
              </div>

              {/* Boarding Status Toggle (Dynamically switches route highlight color on 3D map) */}
              <div className="mt-2.5 flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-[#f5f8f7] px-3 py-2">
                <div className="flex min-w-0 items-center gap-2 text-[11px]">
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${hasBoarded ? 'bg-emerald-500' : 'bg-[#F2B01E]'
                      }`}
                    aria-hidden="true"
                  />
                  <span className="truncate font-bold text-slate-800">
                    {hasBoarded
                      ? effectiveDirection === 'from_college'
                        ? `Boarded · Bus → ${selectedStop?.name ?? 'Drop Point'}`
                        : 'Boarded · Bus → PSG iTech'
                      : 'Not boarded · Bus → My Location'}
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="toggle-boarded-btn"
                  onClick={() => setBoardedOverride(!hasBoarded)}
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition-colors ${hasBoarded
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-slate-950 text-[#f2c966] hover:bg-slate-800'
                    }`}
                >
                  {hasBoarded ? 'Boarded ✓' : 'I Boarded'}
                </button>
              </div>

              {/* QR Bus Attendance Bar (1st Scan = In Bus, 2nd Scan = Left Bus) */}
              <div
                data-testid="student-attendance-card"
                className={`mt-2.5 flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 ${
                  isCheckedInBus
                    ? 'border-emerald-300 bg-emerald-50/90'
                    : 'border-[#6c1d45]/20 bg-[#6c1d45]/5'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl text-white ${
                      isCheckedInBus ? 'bg-emerald-600' : 'bg-[#6c1d45]'
                    }`}
                  >
                    <QrCode size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold text-slate-950">
                      {isCheckedInBus
                        ? `In Bus ${latestTodayAttendance.busCode} · Attendance Active`
                        : latestTodayAttendance?.status === 'left_bus'
                          ? `Left Bus ${latestTodayAttendance.busCode} · ${formatShortTime(latestTodayAttendance.leftAt ?? latestTodayAttendance.updatedAt)}`
                          : 'Bus Attendance — Not Checked In'}
                    </p>
                    <p className="truncate text-[10px] font-medium text-slate-600">
                      {isCheckedInBus
                        ? `Boarded ${formatShortTime(latestTodayAttendance.boardedAt)} · Scan again when leaving`
                        : 'Scan door QR when boarding (morning/evening)'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="open-attendance-qr-btn"
                  onClick={() => setAttendanceQrOpen(true)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-extrabold text-white shadow-sm transition-colors ${
                    isCheckedInBus
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  <ScanLine size={13} aria-hidden="true" />
                  <span>{isCheckedInBus ? 'Scan Out' : 'Scan QR'}</span>
                </button>
              </div>

              {/* Compact Boarding Stop Picker (Allocated Route Stops Only) */}
              {displayRoute.stops.length > 0 && (
                <div className="mt-3">
                  <label
                    htmlFor="student-stop-select"
                    className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"
                  >
                    {isTamil ? 'ஏறும் நிறுத்தம்' : 'Boarding Stop'}
                  </label>
                  <select
                    id="student-stop-select"
                    data-testid="stop-select"
                    value={selectedStopId}
                    onChange={(e) => handleStopChange(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-bold text-slate-900 transition-colors focus:border-[#6c1d45] focus:bg-white focus:outline-none"
                  >
                    {displayRoute.stops.map((stop) => (
                      <option key={stop.stopId} value={stop.stopId}>
                        {stop.name} ({stop.scheduledTime})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Offline Warning */}
              {!isOnline && (
                <div
                  role="status"
                  className="mt-3 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900"
                >
                  <WifiOff
                    size={15}
                    className="shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <span>Offline — showing last known bus position.</span>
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
                    {isTamil
                      ? 'உங்கள் ஒதுக்கப்பட்ட பேருந்து'
                      : 'YOUR ALLOCATED BUS'}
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

                {activeDelayAlert && (
                  <div
                    role="alert"
                    data-testid="delay-banner"
                    className="relative mt-3 rounded-xl border border-amber-400/30 bg-amber-500/15 px-3 py-2 text-xs text-amber-200"
                  >
                    <p className="font-bold text-amber-100">
                      {activeDelayAlert.title}
                    </p>
                  </div>
                )}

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

                {/* Bottom Strip: Bus + Speed + Progress */}
                <div className="relative mt-4 border-t border-white/10 pt-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#8d285b] text-white shadow-md shadow-[#6c1d45]/30">
                        <BusFront size={19} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">
                          {allocatedBus?.code ?? 'Bus'} ·{' '}
                          {getRouteDisplayName(allocatedRoute)}
                        </p>
                        <p className="truncate text-[11px] font-medium text-slate-400">
                          {allocatedBus?.registrationNumber ??
                            allocatedRoute.code}{' '}
                          · {assignedDriver?.name ?? 'Assigned Driver'}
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
                        title={
                          activeTrip?.status === 'ended'
                            ? 'Trip ended'
                            : 'No active trip'
                        }
                        description={`Departure: ${allocatedRoute.startTime}`}
                        className="px-4 py-4"
                      />
                    ) : isArrived ? (
                      <ArrivedDoorAnimation
                        arrived={true}
                        stopName={`${CAMPUS_SHORT} Main Gate`}
                        busNumber={allocatedBus?.code}
                        className="p-4"
                      />
                    ) : (
                      <StatusRoadProgress
                        progress={statusSummary.progressPercent / 100}
                        completedStops={completedStopsCount}
                        totalStops={allocatedRoute.stops.length}
                        nextStopName={nextStopName}
                        destinationName={CAMPUS_SHORT}
                        status={badge.status}
                      />
                    )}
                  </div>
                </div>
              </section>

              {/* Opt-In Consent & Live Finalized LLM Route Agent Status */}
              <div className="mt-3 rounded-2xl border border-slate-200/80 bg-[#f5f8f7] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-slate-950 text-[#f2c966]">
                      <Cpu size={14} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-extrabold text-slate-900">
                        Smart Route Optimization
                      </p>
                      <p className="truncate text-[10px] font-medium text-slate-500">
                        {localNotifications.routeOptimizationConsent
                          ? 'Sharing boarding point to refine route map'
                          : 'Share boarding location to optimize route?'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="student-route-consent-btn"
                    onClick={() =>
                      handleToggleRouteConsent(
                        !localNotifications.routeOptimizationConsent,
                      )
                    }
                    className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition-colors ${localNotifications.routeOptimizationConsent
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-[#6c1d45] text-white hover:bg-[#581637]'
                      }`}
                  >
                    {localNotifications.routeOptimizationConsent
                      ? 'Accepted ✓'
                      : 'Accept'}
                  </button>
                </div>

                {routeProposal && (
                  <p className="mt-2 border-t border-slate-200/80 pt-2 text-[10px] font-semibold leading-relaxed text-emerald-800">
                    {routeProposal.applied
                      ? `Finalized optimal route active (${routeProposal.optimizedDistanceKm.toFixed(1)} km road path · ${routeProposal.consentedStudentsCount} consented)`
                      : `Route Agent analyzed ${routeProposal.sampleCount} samples (${routeProposal.optimizedDistanceKm.toFixed(1)} km optimal path)`}
                  </p>
                )}
              </div>

              {/* Quick Jump Buttons */}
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
                  onClick={() => scrollToSection('share')}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-4 text-xs font-extrabold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637]"
                >
                  <Share2 size={15} aria-hidden="true" />
                  <span>{isTamil ? 'பெற்றோர் பகிர்வு' : 'Parent Share'}</span>
                </button>
              </div>

              {/* Privacy Note */}
              <div className="mt-3.5 flex items-center gap-2 rounded-2xl bg-emerald-50 px-3 py-2.5 text-[11px] font-medium text-emerald-900">
                <ShieldCheck
                  size={15}
                  className="shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
                <span className="truncate">
                  {isTamil
                    ? 'பயண GPS 7 நாட்களில் நீக்கப்படும்.'
                    : 'Trip-only GPS · Auto-deleted after 7 days.'}{' '}
                  <Link
                    href="/privacy"
                    className="font-bold text-emerald-700 underline underline-offset-2"
                  >
                    Privacy
                  </Link>
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* ============================================================
            3. DEDICATED SEPARATE WORKSPACE TABS (Route Overview | Grievance & Process | Profile)
        ============================================================ */}
        <section
          id="student-workspace-tabs"
          aria-label="Route stops, separate grievance tab, and student profile"
          className="scroll-mt-4 bg-[#f5f8f7] px-4 py-7 sm:px-6 md:py-10"
        >
          <div className="mx-auto max-w-6xl">
            {/* Prominent Separate Tab Switcher */}
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Student workspace sections"
                className="inline-flex w-full flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-sm sm:w-auto"
              >
                <button
                  type="button"
                  role="tab"
                  data-testid="tab-route-overview"
                  aria-selected={workspaceTab === 'overview'}
                  onClick={() => {
                    setWorkspaceTab('overview');
                    setActiveTab('stops');
                  }}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-extrabold transition-colors sm:flex-initial ${
                    workspaceTab === 'overview'
                      ? 'bg-[#6c1d45] text-white shadow-sm'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Route size={14} aria-hidden="true" />
                  <span>Route &amp; Bus</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  data-testid="tab-grievances"
                  aria-selected={workspaceTab === 'grievances'}
                  onClick={() => {
                    setWorkspaceTab('grievances');
                    setActiveTab('grievances');
                  }}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-extrabold transition-colors sm:flex-initial ${
                    workspaceTab === 'grievances'
                      ? 'bg-[#6c1d45] text-white shadow-sm'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <MessageSquare size={14} aria-hidden="true" />
                  <span>Grievance</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                      workspaceTab === 'grievances'
                        ? 'bg-white/20 text-[#f2c966]'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {myGrievanceCount > 0 ? myGrievanceCount : 'Process'}
                  </span>
                </button>

                <button
                  type="button"
                  role="tab"
                  data-testid="tab-profile"
                  aria-selected={workspaceTab === 'profile'}
                  onClick={() => {
                    setWorkspaceTab('profile');
                    setActiveTab('profile');
                  }}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-extrabold transition-colors sm:flex-initial ${
                    workspaceTab === 'profile'
                      ? 'bg-[#6c1d45] text-white shadow-sm'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <User size={14} aria-hidden="true" />
                  <span>Profile</span>
                </button>
              </div>

              {workspaceTab !== 'grievances' && (
                <button
                  type="button"
                  onClick={() => {
                    setWorkspaceTab('grievances');
                    setActiveTab('grievances');
                  }}
                  className="hidden items-center gap-1.5 rounded-xl border border-[#6c1d45]/20 bg-[#6c1d45]/5 px-3.5 py-2 text-xs font-extrabold text-[#6c1d45] transition-colors hover:bg-[#6c1d45]/10 sm:inline-flex"
                >
                  <MessageSquare size={14} aria-hidden="true" />
                  <span>Raise Grievance &amp; View 4-Step Process →</span>
                </button>
              )}
            </div>

            {workspaceTab === 'overview' && (
              <div className="grid gap-6 lg:grid-cols-12">
              {/* LEFT COLUMN: STOP TIMELINE + REQUEST ANOTHER BUS */}
              <div className="space-y-6 lg:col-span-7">
                <div
                  id="student-stops"
                  className="scroll-mt-6 rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6"
                >
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <h2 className="text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                        {isTamil ? 'வழித்தட நிறுத்தங்கள்' : 'Stop Timeline'}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {allocatedRoute.stops.length} stops ·{' '}
                        {allocatedRoute.totalDistanceKm.toFixed(1)} km
                      </p>
                    </div>
                    {selectedStop && (
                      <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
                        <MapPin size={13} aria-hidden="true" />
                        {selectedStop.name}
                      </span>
                    )}
                  </div>

                  <div data-testid="stop-timeline">
                    <StopTimeline
                      stops={timelineStops}
                      orientation="vertical"
                      onSelectStop={handleStopChange}
                    />
                  </div>

                  <div className="mt-5 grid grid-cols-3 gap-3 rounded-2xl bg-[#f5f8f7] p-3.5 text-xs">
                    <div className="flex items-center gap-2 text-slate-600">
                      <Bus
                        size={14}
                        className="shrink-0 text-[#6c1d45]"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Bus
                        </span>
                        <span className="block truncate font-bold text-slate-900">
                          {allocatedBus?.code ?? '—'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-slate-600">
                      <User
                        size={14}
                        className="shrink-0 text-[#6c1d45]"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Driver
                        </span>
                        <span className="block truncate font-bold text-slate-900">
                          {assignedDriver?.name ?? '—'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-slate-600">
                      <Clock
                        size={14}
                        className="shrink-0 text-[#6c1d45]"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Departure
                        </span>
                        <span className="block truncate font-bold tabular-eta text-slate-900">
                          {allocatedRoute.startTime}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* REQUEST ANOTHER BUS CARD */}
                <section
                  id="student-request"
                  data-testid="bus-change-request-card"
                  className="scroll-mt-6 rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6"
                >
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                        {isTamil ? 'வேறு பேருந்து கோரிக்கை' : 'Request another bus'}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {isTamil
                          ? 'நிர்வாக ஒப்புதலுடன் தற்காலிக பேருந்து மாற்றம்.'
                          : 'Submit a bus change request for Transport Admin approval.'}
                      </p>
                    </div>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#6c1d45]/10 text-[#6c1d45]">
                      <ArrowRightLeft size={18} aria-hidden="true" />
                    </span>
                  </div>

                  <form onSubmit={handleSubmitBusRequest} className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="request-route-select"
                          className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"
                        >
                          Requested Route / Bus
                        </label>
                        <select
                          id="request-route-select"
                          value={requestedRouteId}
                          onChange={(e) => setRequestedRouteId(e.target.value)}
                          className="h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-bold text-slate-900 focus:border-[#6c1d45] focus:bg-white focus:outline-none"
                        >
                          {requestableRoutes.map((route) => {
                            const bus = state.buses.find(
                              (b) => b.id === route.assignedBusId,
                            );
                            return (
                              <option key={route.id} value={route.id}>
                                {getRouteOptionLabel(route)}
                                {bus ? ` · ${bus.code}` : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="request-travel-date"
                          className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"
                        >
                          Travel Date
                        </label>
                        <input
                          id="request-travel-date"
                          type="date"
                          value={travelDate}
                          onChange={(e) => setTravelDate(e.target.value)}
                          className="h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-bold text-slate-900 focus:border-[#6c1d45] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="request-reason-input"
                        className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"
                      >
                        Reason
                      </label>
                      <input
                        id="request-reason-input"
                        type="text"
                        maxLength={140}
                        value={requestReason}
                        onChange={(e) => setRequestReason(e.target.value)}
                        placeholder="Short reason for travel on another bus"
                        className="h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-semibold text-slate-900 focus:border-[#6c1d45] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-4 text-xs font-extrabold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637]"
                    >
                      <Send size={14} aria-hidden="true" />
                      <span>Submit Bus Request</span>
                    </button>
                  </form>

                  {myRequests.length > 0 && (
                    <div className="mt-5 border-t border-slate-100 pt-4">
                      <h3 className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                        Submitted Requests
                      </h3>
                      <ul className="mt-2.5 space-y-2">
                        {myRequests.map((req) => {
                          const targetRoute = state.routes.find(
                            (r) => r.id === req.requestedRouteId,
                          );
                          const pill = getRequestStatusPill(req.status);
                          return (
                            <li
                              key={req.id}
                              className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-[#f5f8f7] px-3.5 py-2.5 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-bold text-slate-900">
                                  {targetRoute
                                    ? getRouteDisplayName(targetRoute)
                                    : req.requestedRouteId}
                                </p>
                                <p className="mt-0.5 truncate text-[11px] text-slate-500">
                                  {req.travelDate} · {req.reason}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold ${pill.className}`}
                              >
                                {pill.label}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </section>
              </div>

              {/* RIGHT COLUMN: ALERTS + PARENT SHARE */}
              <div className="space-y-6 lg:col-span-5">
                {/* BUS ALERTS CARD */}
                <section
                  id="student-alerts"
                  className="scroll-mt-6 rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6"
                >
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <h2 className="text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                      {isTamil ? 'பேருந்து அறிவிப்புகள்' : 'Bus Alerts'}
                    </h2>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#6c1d45]/10 text-[#6c1d45]">
                      <BellRing size={19} aria-hidden="true" />
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    <TurnSignalToggle
                      label="Bus started"
                      description="When your bus leaves the first stop."
                      checked={localNotifications.tripStarted}
                      onChange={(val) => handleToggleAlert('tripStarted', val)}
                    />
                    <TurnSignalToggle
                      label="10 min from my stop"
                      description={`Approaching ${selectedStop?.name ?? 'your stop'}.`}
                      checked={localNotifications.approaching10m}
                      onChange={(val) =>
                        handleToggleAlert('approaching10m', val)
                      }
                    />
                    <TurnSignalToggle
                      label="Delay > 10 min"
                      description="Traffic or weather delays."
                      checked={localNotifications.delayOver10m}
                      onChange={(val) => handleToggleAlert('delayOver10m', val)}
                    />
                    <TurnSignalToggle
                      label="Route change / breakdown"
                      description="Transport office notices."
                      checked={localNotifications.routeChange}
                      onChange={(val) => handleToggleAlert('routeChange', val)}
                    />
                    <TurnSignalToggle
                      label="Email alerts (@psgitech.ac.in)"
                      description={`Receive transport notices at ${session.email}.`}
                      checked={localNotifications.emailAlerts ?? true}
                      onChange={(val) => handleToggleAlert('emailAlerts', val)}
                    />
                    <TurnSignalToggle
                      label="SMS alerts (Mobile)"
                      description="Receive delay & breakdown SMS to your profile phone."
                      checked={localNotifications.smsAlerts ?? true}
                      onChange={(val) => handleToggleAlert('smsAlerts', val)}
                    />
                    <TurnSignalToggle
                      label="Smart route optimization consent"
                      description="Optional: Share boarding location samples so the Route Agent can optimize stop placement (7-day expiry)."
                      checked={Boolean(localNotifications.routeOptimizationConsent)}
                      onChange={handleToggleRouteConsent}
                    />
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => void handleEnablePush()}
                      className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-xs font-extrabold transition-colors ${pushPermission === 'granted'
                        ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'bg-slate-950 text-white hover:bg-slate-800'
                        }`}
                    >
                      <Bell size={15} aria-hidden="true" />
                      <span>
                        {pushPermission === 'granted'
                          ? 'Web Push Active'
                          : pushPermission === 'denied'
                            ? 'Retry Push'
                            : 'Enable Web Push'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSendTestWebAlert}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-[#f5f8f7] px-4 text-xs font-extrabold text-slate-800 transition-colors hover:bg-slate-100"
                    >
                      <Mail size={14} className="text-[#6c1d45]" aria-hidden="true" />
                      <span>Test Live Alert</span>
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-700">
                      <Bell size={11} aria-hidden="true" /> Web Push
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#6c1d45]/10 px-2.5 py-0.5 text-[#6c1d45]">
                      <Mail size={11} aria-hidden="true" /> Email
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">
                      <MessageSquare size={11} aria-hidden="true" /> SMS
                    </span>
                  </div>

                  {(routeNotices.length > 0 ||
                    routeNotifications.length > 0) && (
                      <div className="mt-5 border-t border-slate-100 pt-4">
                        <h3 className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                          Recent Updates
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
                              <p className="mt-0.5 text-slate-600">
                                {entry.body}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                </section>

                {/* PARENT SHARE CARD */}
                <section
                  id="student-share"
                  className="scroll-mt-6 rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6"
                >
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                        {isTamil ? 'பெற்றோர் பகிர்வு' : 'Parent Share'}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Read-only invite code for /parent.
                      </p>
                    </div>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                      <KeyRound size={19} aria-hidden="true" />
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#6c1d45]/15 bg-[#6c1d45]/5 px-4 py-3.5">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#6c1d45]">
                        Invite Code
                      </p>
                      <p
                        data-testid="parent-invite-code"
                        className="mt-0.5 text-2xl font-extrabold tracking-[0.22em] tabular-eta text-slate-950"
                      >
                        {displayedInviteCode ?? '------'}
                      </p>
                    </div>

                    {displayedInviteCode && (
                      <button
                        type="button"
                        onClick={() => void handleCopyCode()}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-bold text-slate-800 shadow-sm transition-colors hover:bg-slate-50"
                      >
                        {copiedCode ? (
                          <Check
                            size={14}
                            className="text-emerald-600"
                            aria-hidden="true"
                          />
                        ) : (
                          <Copy size={14} aria-hidden="true" />
                        )}
                        <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                      </button>
                    )}
                  </div>

                  <div className="mt-3.5 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      data-testid="generate-parent-code"
                      onClick={handleGenerateParentCode}
                      className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-4 text-xs font-extrabold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637]"
                    >
                      <KeyRound size={15} aria-hidden="true" />
                      <span>
                        {displayedInviteCode
                          ? 'Regenerate Code'
                          : 'Generate Parent Invite Code'}
                      </span>
                    </button>

                    {displayedInviteCode && (
                      <button
                        type="button"
                        onClick={() => void handleCopyShareLink()}
                        className="flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-slate-100 px-4 text-xs font-extrabold text-slate-700 transition-colors hover:bg-slate-200"
                      >
                        {copiedLink ? (
                          <Check
                            size={15}
                            className="text-emerald-600"
                            aria-hidden="true"
                          />
                        ) : (
                          <Share2 size={15} aria-hidden="true" />
                        )}
                        <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
                      </button>
                    )}
                  </div>
                </section>
              </div>
            </div>
            )}

            {/* SEPARATE GRIEVANCE TAB (WITH 4-STEP REDRESSAL PROCESS NEAR IT) & SEPARATE PROFILE TAB */}
            {session && workspaceTab !== 'overview' && (
              <StudentProfileAndGrievances
                mode={workspaceTab === 'grievances' ? 'grievances' : 'profile'}
                studentEmail={session.email}
                studentName={allocation.studentName || session.name}
                profile={currentUser}
                allocatedBus={allocatedBus}
                allocatedRoute={allocatedRoute}
                selectedStop={selectedStop}
                assignedDriver={assignedDriver}
                grievances={state.grievances}
                onSaveProfile={(patch) => {
                  store.upsertStudentProfile(session.email, patch);
                  pushToast({
                    title: 'Profile updated',
                    body: 'Your student profile details have been saved.',
                    severity: 'info',
                  });
                }}
                onSubmitGrievance={(input: {
                  category: GrievanceCategory;
                  priority: GrievancePriority;
                  subject: string;
                  description: string;
                }) => {
                  const ticket = store.submitGrievance({
                    submittedByEmail: session.email,
                    submittedByName: currentUser?.name ?? session.name,
                    submittedByRole: 'student',
                    routeId: allocatedRoute?.id ?? null,
                    busCode: allocatedBus?.code ?? null,
                    ...input,
                  });
                  pushToast({
                    title: `Grievance ${ticket.ticketNo} submitted`,
                    body: 'Logged in Step 1 — Transport Admin & Management notified.',
                    severity: 'info',
                  });
                }}
                onReplyGrievance={(grievanceId, text) => {
                  store.addGrievanceComment(grievanceId, {
                    authorName: currentUser?.name ?? session.name,
                    authorRole: 'student',
                    text,
                  });
                  pushToast({
                    title: 'Reply sent',
                    body: 'Your follow-up was added to the grievance.',
                    severity: 'info',
                  });
                }}
              />
            )}
          </div>
        </section>

        {/* Mobile Bottom Navigation (Includes Dedicated Separate Grievance Tab!) */}
        <nav
          aria-label="Student portal navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
        >
          <div className="grid h-[68px] grid-cols-5 px-1.5">
            {(
              [
                { id: 'status', label: 'Map', icon: MapIcon },
                { id: 'stops', label: 'Stops', icon: Route },
                {
                  id: 'grievances',
                  label: 'Grievance',
                  icon: MessageSquare,
                  badge: openGrievanceCount,
                },
                { id: 'share', label: 'Share', icon: Share2 },
                { id: 'profile', label: 'Profile', icon: User },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const isActive =
                item.id === 'grievances'
                  ? workspaceTab === 'grievances'
                  : item.id === 'profile'
                    ? workspaceTab === 'profile'
                    : workspaceTab === 'overview' && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition-colors ${isActive ? 'text-[#6c1d45]' : 'text-slate-500'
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
        collegeName={CAMPUS_NAME}
        privacyHref="/privacy"
        transportContact={TRANSPORT_OFFICE_CONTACT}
      />

      {profileDrawerElement}

      <StudentAttendanceQrModal
        open={attendanceQrOpen}
        allocatedBusCode={allocatedBus?.code ?? allocatedRoute.code}
        currentlyInBus={isCheckedInBus}
        onVerifiedScan={handleAttendanceQrVerified}
        onClose={() => setAttendanceQrOpen(false)}
      />
    </div>
  );
}

export default StudentPortal;
