import {
  computeBearingDeg,
  computePolylineDistanceKm,
  computeStopEtas,
  isApproachingStop,
  samplePointAlongPolyline,
  snapToRoute,
} from '../eta/index.js';
import {
  delayReportInputSchema,
  normalizeInviteCode,
  noticeCreateSchema,
  parentInviteCodeSchema,
  SEVEN_DAYS_MS,
  studentPreferencesSchema,
  type DelayReportInput,
  type NoticeCreateInput,
  type StudentPreferencesInput,
} from '../schemas/index.js';
import type {
  Bus,
  BusAttendanceRecord,
  BusChangeRequest,
  BusRoute,
  DelayReport,
  DriverProfile,
  GeoPoint,
  Grievance,
  GrievanceCategory,
  GrievancePriority,
  GrievanceStatus,
  LocationFix,
  Notice,
  NotificationLogEntry,
  OptimizedRouteProposal,
  ParentLink,
  RouteAnalytics,
  StudentBusAllocation,
  StudentLocationSample,
  Trip,
  UserProfile,
  UserRole,
} from '../types/index.js';
import {
  createSeedAnalytics,
  createSeedNotices,
  createSeedNotifications,
  createSeedParentLinks,
  createSeedTrips,
  createSeedUsers,
  DEMO_BUSES,
  DEMO_DRIVERS,
  DEMO_ROUTES,
} from './seedData.js';
import {
  createPsgitechInitialState,
  reverseRouteForReturn,
} from './psgitechFleet.js';

export const DEMO_STORAGE_KEY = 'psgitech-bus-state-v2';
export const DEMO_BROADCAST_CHANNEL = 'psgitech-bus-sync-v2';

export interface DemoStoreState {
  version: number;
  updatedAt: number;
  routes: BusRoute[];
  buses: Bus[];
  drivers: DriverProfile[];
  trips: Trip[];
  notices: Notice[];
  parentLinks: ParentLink[];
  notifications: NotificationLogEntry[];
  users: UserProfile[];
  analytics: RouteAnalytics[];
  allocations: StudentBusAllocation[];
  busChangeRequests: BusChangeRequest[];
  grievances: Grievance[];
  studentLocationSamples?: StudentLocationSample[];
  routeProposals?: OptimizedRouteProposal[];
  attendance?: BusAttendanceRecord[];
}

export type DemoStoreListener = (state: DemoStoreState) => void;

export interface PushLocationInput {
  lat: number;
  lng: number;
  speedKmh: number;
  headingDeg?: number;
  accuracyM?: number;
  stationary?: boolean;
  ts?: number;
}

export interface DemoStore {
  getState(): DemoStoreState;
  subscribe(listener: DemoStoreListener): () => void;
  hydrateFromRemote(partial: Partial<DemoStoreState>): void;
  resetDemoData(): DemoStoreState;
  startTrip(routeId: string, driverId: string): Trip | null;
  pauseTrip(tripId: string): Trip | null;
  resumeTrip(tripId: string): Trip | null;
  endTrip(tripId: string): Trip | null;
  pushLocationFix(tripId: string, fix: PushLocationInput): Trip | null;
  advanceDemoBus(tripId: string, stepMeters?: number): Trip | null;
  reportDelay(input: DelayReportInput, reportedBy: string): Trip | null;
  clearDelay(tripId: string): Trip | null;
  createNotice(
    input: NoticeCreateInput,
    author: { uid: string; name: string }
  ): Notice;
  deleteNotice(noticeId: string): void;
  upsertRoute(route: BusRoute): BusRoute;
  reverseRouteDirection(routeId: string): BusRoute | null;
  deleteRoute(routeId: string): void;
  upsertBus(bus: Bus): Bus;
  deleteBus(busId: string): void;
  upsertDriver(driver: DriverProfile): DriverProfile;
  deleteDriver(driverId: string): void;
  assignBusAndDriver(
    routeId: string,
    busId: string | null,
    driverId: string | null
  ): void;
  allocateBusToStudent(
    input: Omit<StudentBusAllocation, 'allocatedAt'>
  ): StudentBusAllocation;
  bulkAllocateStudents(
    entries: Array<Omit<StudentBusAllocation, 'allocatedAt'>>
  ): StudentBusAllocation[];
  removeStudentAllocation(email: string): void;
  getStudentAllocation(email: string): StudentBusAllocation | null;
  upsertStudentProfile(
    email: string,
    patch: Partial<
      Pick<
        UserProfile,
        | 'name'
        | 'phone'
        | 'rollNumber'
        | 'department'
        | 'guardianName'
        | 'guardianPhone'
        | 'bloodGroup'
        | 'address'
      >
    >
  ): UserProfile;
  submitGrievance(input: {
    submittedByEmail: string;
    submittedByName: string;
    submittedByRole: UserRole;
    routeId: string | null;
    busCode: string | null;
    category: GrievanceCategory;
    priority: GrievancePriority;
    subject: string;
    description: string;
  }): Grievance;
  updateGrievance(
    grievanceId: string,
    patch: {
      status?: GrievanceStatus;
      priority?: GrievancePriority;
      escalated?: boolean;
      resolutionNote?: string;
      reviewedBy?: string;
    }
  ): Grievance | null;
  addGrievanceComment(
    grievanceId: string,
    comment: { authorName: string; authorRole: UserRole; text: string }
  ): Grievance | null;
  submitBusChangeRequest(input: {
    studentEmail: string;
    studentName: string;
    fromRouteId: string | null;
    requestedRouteId: string;
    requestedBusId: string | null;
    travelDate: string;
    reason: string;
  }): BusChangeRequest;
  reviewBusChangeRequest(
    requestId: string,
    decision: 'approved' | 'rejected',
    reviewedBy: string,
    adminNote?: string
  ): BusChangeRequest | null;
  clearAllData(): DemoStoreState;
  seedPsgitechFleet(): DemoStoreState;
  verifyParentCode(rawCode: string): ParentLink | null;
  generateParentCode(
    studentUid: string,
    routeId: string,
    stopId: string
  ): ParentLink;
  updateStudentPreferences(
    uid: string,
    prefs: StudentPreferencesInput
  ): UserProfile | null;
  recordStudentLocationSample(input: {
    studentEmail: string;
    routeId: string;
    stopId: string | null;
    lat: number;
    lng: number;
    accuracyM?: number;
  }): StudentLocationSample;
  saveRouteProposal(proposal: OptimizedRouteProposal): OptimizedRouteProposal;
  applyRouteProposal(proposalId: string): BusRoute | null;
  toggleStudentBusAttendance(input: {
    studentEmail: string;
    studentUid?: string;
    studentName: string;
    busCode: string;
    routeId: string;
    stopName?: string | null;
    shift?: 'morning' | 'evening';
  }): BusAttendanceRecord;
  markNotificationRead(notificationId: string): void;
  destroy(): void;
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createEmptyAppState(nowTs = Date.now()): DemoStoreState {
  return {
    version: 2,
    updatedAt: nowTs,
    routes: [],
    buses: [],
    drivers: [],
    trips: [],
    notices: [],
    parentLinks: [],
    notifications: [],
    users: [],
    analytics: [],
    allocations: [],
    busChangeRequests: [],
    grievances: [],
    studentLocationSamples: [],
    routeProposals: [],
    attendance: [],
  };
}

export function createInitialDemoState(nowTs = Date.now()): DemoStoreState {
  return {
    version: 2,
    updatedAt: nowTs,
    routes: deepClone(DEMO_ROUTES),
    buses: deepClone(DEMO_BUSES),
    drivers: deepClone(DEMO_DRIVERS),
    trips: createSeedTrips(nowTs),
    notices: createSeedNotices(nowTs),
    parentLinks: createSeedParentLinks(nowTs),
    notifications: createSeedNotifications(nowTs),
    users: createSeedUsers(nowTs),
    analytics: createSeedAnalytics(nowTs),
    allocations: [],
    busChangeRequests: [],
    grievances: [],
    studentLocationSamples: [],
    routeProposals: [],
    attendance: [],
  };
}

function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

function createRandomInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    const idx = Math.floor(Math.random() * alphabet.length);
    code += alphabet[idx] ?? 'A';
  }
  return code;
}

function hasBrowserStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function readPersistedState(storageKey: string): DemoStoreState | null {
  if (!hasBrowserStorage()) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DemoStoreState>;
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      parsed.version === 2 &&
      Array.isArray(parsed.routes) &&
      Array.isArray(parsed.trips)
    ) {
      return {
        ...createEmptyAppState(),
        ...parsed,
        allocations: Array.isArray(parsed.allocations) ? parsed.allocations : [],
        busChangeRequests: Array.isArray(parsed.busChangeRequests) ? parsed.busChangeRequests : [],
        grievances: Array.isArray(parsed.grievances) ? parsed.grievances : [],
      } as DemoStoreState;
    }
    return null;
  } catch {
    return null;
  }
}

export interface CreateDemoStoreOptions {
  storageKey?: string;
  channelName?: string;
  persist?: boolean;
  startEmpty?: boolean;
}

/**
 * Creates a realtime store backed by memory + localStorage + BroadcastChannel
 * so Driver and Admin updates propagate to Student and Parent tabs in under 1 second.
 */
export function createDemoStore(
  options: CreateDemoStoreOptions = {}
): DemoStore {
  const storageKey = options.storageKey ?? DEMO_STORAGE_KEY;
  const channelName = options.channelName ?? DEMO_BROADCAST_CHANNEL;
  const shouldPersist = options.persist ?? true;
  const startEmpty = options.startEmpty ?? false;
  const instanceId = createId('tab');

  let state: DemoStoreState =
    (shouldPersist ? readPersistedState(storageKey) : null) ??
    (startEmpty ? createEmptyAppState() : createInitialDemoState());

  const listeners = new Set<DemoStoreListener>();
  let channel: BroadcastChannel | null = null;

  const emitLocal = (): void => {
    const snapshot = state;
    listeners.forEach((listener) => {
      listener(snapshot);
    });
  };

  const commit = (nextState: DemoStoreState): void => {
    state = {
      ...nextState,
      updatedAt: Date.now(),
    };

    if (shouldPersist && hasBrowserStorage()) {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(state));
      } catch {
        // Ignore storage quota errors in restricted browsing modes.
      }
    }

    if (channel) {
      try {
        channel.postMessage({
          source: instanceId,
          state,
        });
      } catch {
        // Ignore BroadcastChannel serialization errors.
      }
    }

    emitLocal();
  };

  const handleStorageEvent = (event: StorageEvent): void => {
    if (event.key !== storageKey || !event.newValue) {
      return;
    }
    try {
      const incoming = JSON.parse(event.newValue) as DemoStoreState;
      if (incoming.updatedAt > state.updatedAt) {
        state = incoming;
        emitLocal();
      }
    } catch {
      // Ignore malformed external writes.
    }
  };

  if (shouldPersist && typeof window !== 'undefined') {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(channelName);
      channel.onmessage = (event: MessageEvent) => {
        const payload = event.data as
          | { source?: string; state?: DemoStoreState }
          | undefined;
        if (
          payload &&
          payload.source !== instanceId &&
          payload.state &&
          payload.state.updatedAt >= state.updatedAt
        ) {
          state = payload.state;
          emitLocal();
        }
      };
    }
    window.addEventListener('storage', handleStorageEvent);
  }

  return {
    getState(): DemoStoreState {
      return state;
    },

    subscribe(listener: DemoStoreListener): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    hydrateFromRemote(partial: Partial<DemoStoreState>): void {
      state = {
        ...state,
        ...partial,
        updatedAt: Date.now(),
      };
      emitLocal();
    },

    resetDemoData(): DemoStoreState {
      const fresh = createInitialDemoState();
      commit(fresh);
      return state;
    },

    startTrip(routeId: string, driverId: string): Trip | null {
      const route = state.routes.find((r) => r.id === routeId);
      if (!route) return null;

      const nowTs = Date.now();
      const originStop = route.stops[0];
      const secondPoint = route.polyline[1] ?? route.stops[1]?.location;
      const originPoint: GeoPoint = originStop?.location ?? {
        lat: 12.901,
        lng: 80.2279,
      };
      const busId = route.assignedBusId ?? 'bus-01';
      const busCode =
        state.buses.find((b) => b.id === busId)?.code ?? busId.toUpperCase();

      const existingTrip = state.trips.find((t) => t.routeId === routeId);
      const tripId = existingTrip ? existingTrip.id : createId('trip');

      const initialFix: LocationFix = {
        id: createId('fix'),
        tripId,
        busId,
        routeId,
        driverId,
        lat: originPoint.lat,
        lng: originPoint.lng,
        speedKmh: 18,
        headingDeg: secondPoint
          ? computeBearingDeg(originPoint, secondPoint)
          : 0,
        accuracyM: 10,
        stationary: false,
        ts: nowTs,
        expireAt: nowTs + SEVEN_DAYS_MS,
      };

      const etaCalc = computeStopEtas({
        route,
        currentLocation: initialFix,
        activeDelayMinutes: 0,
        nowTs,
      });

      const startedTrip: Trip = {
        id: tripId,
        routeId,
        busId,
        driverId,
        status: 'active',
        startedAt: nowTs,
        endedAt: null,
        updatedAt: nowTs,
        currentLocation: initialFix,
        lastPassedStopIndex: etaCalc.lastPassedStopIndex,
        nextStopIndex: etaCalc.nextStopIndex,
        stopEtas: etaCalc.stopEtas,
        activeDelayMinutes: 0,
        activeDelayReason: null,
        activeDelayNote: null,
        delayReports: [],
        sharingLocation: true,
        reachedCollege: etaCalc.reachedCollege,
        offRoute: etaCalc.snap.offRoute,
        isDemo: true,
      };

      const nextTrips = existingTrip
        ? state.trips.map((t) => (t.id === tripId ? startedTrip : t))
        : [...state.trips, startedTrip];

      const notif: NotificationLogEntry = {
        id: createId('notif'),
        type: 'trip_started',
        tripId,
        routeId,
        title: `${busCode} started ${route.code}`,
        body: `${route.name} departed ${originStop?.name ?? 'origin'} and live GPS sharing is active.`,
        sentAt: nowTs,
        read: false,
      };

      commit({
        ...state,
        trips: nextTrips,
        notifications: [notif, ...state.notifications].slice(0, 50),
      });

      return startedTrip;
    },

    pauseTrip(tripId: string): Trip | null {
      const existing = state.trips.find((t) => t.id === tripId);
      if (!existing) return null;

      const updated: Trip = {
        ...existing,
        status: 'paused',
        updatedAt: Date.now(),
      };

      commit({
        ...state,
        trips: state.trips.map((t) => (t.id === tripId ? updated : t)),
      });
      return updated;
    },

    resumeTrip(tripId: string): Trip | null {
      const existing = state.trips.find((t) => t.id === tripId);
      if (!existing) return null;

      const nextStatus = existing.activeDelayMinutes > 0 ? 'delayed' : 'active';
      const updated: Trip = {
        ...existing,
        status: nextStatus,
        sharingLocation: true,
        updatedAt: Date.now(),
      };

      commit({
        ...state,
        trips: state.trips.map((t) => (t.id === tripId ? updated : t)),
      });
      return updated;
    },

    endTrip(tripId: string): Trip | null {
      const existing = state.trips.find((t) => t.id === tripId);
      if (!existing) return null;

      const nowTs = Date.now();
      const updated: Trip = {
        ...existing,
        status: 'ended',
        endedAt: nowTs,
        updatedAt: nowTs,
        sharingLocation: false,
      };

      commit({
        ...state,
        trips: state.trips.map((t) => (t.id === tripId ? updated : t)),
      });
      return updated;
    },

    pushLocationFix(tripId: string, fixInput: PushLocationInput): Trip | null {
      const existing = state.trips.find((t) => t.id === tripId);
      if (!existing || !existing.sharingLocation) return null;

      const route = state.routes.find((r) => r.id === existing.routeId);
      if (!route) return null;

      const nowTs = fixInput.ts ?? Date.now();
      const prevPoint = existing.currentLocation
        ? { lat: existing.currentLocation.lat, lng: existing.currentLocation.lng }
        : null;
      const computedHeading =
        fixInput.headingDeg ??
        (prevPoint
          ? computeBearingDeg(prevPoint, {
              lat: fixInput.lat,
              lng: fixInput.lng,
            })
          : 0);

      const nextFix: LocationFix = {
        id: createId('fix'),
        tripId: existing.id,
        busId: existing.busId,
        routeId: existing.routeId,
        driverId: existing.driverId,
        lat: fixInput.lat,
        lng: fixInput.lng,
        speedKmh: Math.max(0, fixInput.speedKmh),
        headingDeg: computedHeading,
        accuracyM: fixInput.accuracyM ?? 10,
        stationary: fixInput.stationary ?? fixInput.speedKmh < 2,
        ts: nowTs,
        expireAt: nowTs + SEVEN_DAYS_MS,
      };

      const calc = computeStopEtas({
        route,
        currentLocation: nextFix,
        activeDelayMinutes: existing.activeDelayMinutes,
        nowTs,
      });

      const nextStatus = calc.reachedCollege
        ? 'arrived'
        : existing.status === 'paused'
          ? 'paused'
          : existing.activeDelayMinutes > 0
            ? 'delayed'
            : 'active';

      const updated: Trip = {
        ...existing,
        status: nextStatus,
        endedAt: calc.reachedCollege ? nowTs : existing.endedAt,
        updatedAt: nowTs,
        currentLocation: nextFix,
        lastPassedStopIndex: calc.lastPassedStopIndex,
        nextStopIndex: calc.nextStopIndex,
        stopEtas: calc.stopEtas,
        // Main Privacy Rule: automatically disable GPS sharing the moment the final stop is reached
        sharingLocation: calc.reachedCollege ? false : existing.sharingLocation,
        reachedCollege: calc.reachedCollege,
        offRoute: calc.snap.offRoute,
      };

      const newNotifs: NotificationLogEntry[] = [];
      const busCode =
        state.buses.find((b) => b.id === existing.busId)?.code ??
        existing.busId.toUpperCase();
      const finalStopName =
        route.stops[route.stops.length - 1]?.name ?? 'PSG iTech Campus';

      if (!existing.reachedCollege && calc.reachedCollege) {
        newNotifs.push({
          id: createId('notif'),
          type: 'reached_college',
          tripId: existing.id,
          routeId: existing.routeId,
          title: `${busCode} reached ${finalStopName}`,
          body: `${route.name} arrived at ${finalStopName}. Live GPS sharing disabled automatically.`,
          sentAt: nowTs,
          read: false,
        });
      }

      // Check approaching 10-min notification transition for next stop
      const nextStopEta = calc.stopEtas[calc.nextStopIndex];
      const prevNextStopEta = existing.stopEtas.find(
        (s) => s.stopId === nextStopEta?.stopId
      );
      if (
        nextStopEta &&
        isApproachingStop(nextStopEta, 10) &&
        !isApproachingStop(prevNextStopEta, 10)
      ) {
        newNotifs.push({
          id: createId('notif'),
          type: 'approaching_10m',
          tripId: existing.id,
          routeId: existing.routeId,
          stopId: nextStopEta.stopId,
          title: `${busCode} is ${nextStopEta.etaMinutes} min from ${nextStopEta.stopName}`,
          body: `Prepare to board at ${nextStopEta.stopName}.`,
          sentAt: nowTs,
          read: false,
        });
      }

      commit({
        ...state,
        trips: state.trips.map((t) => (t.id === tripId ? updated : t)),
        notifications: [...newNotifs, ...state.notifications].slice(0, 50),
      });

      return updated;
    },

    advanceDemoBus(tripId: string, stepMeters = 450): Trip | null {
      const existing = state.trips.find((t) => t.id === tripId);
      if (!existing || !existing.currentLocation || !existing.sharingLocation) {
        return null;
      }
      const route = state.routes.find((r) => r.id === existing.routeId);
      if (!route || route.polyline.length < 2) return null;

      const currentSnap = snapToRoute(
        { lat: existing.currentLocation.lat, lng: existing.currentLocation.lng },
        route.polyline
      );
      const nextDistKm = currentSnap.distanceFromStartKm + stepMeters / 1000;
      const sampled = samplePointAlongPolyline(route.polyline, nextDistKm);

      return this.pushLocationFix(tripId, {
        lat: sampled.point.lat,
        lng: sampled.point.lng,
        speedKmh: existing.activeDelayMinutes > 0 ? 16 : 30,
        headingDeg: sampled.bearingDeg,
        accuracyM: 7,
        stationary: false,
      });
    },

    reportDelay(input: DelayReportInput, reportedBy: string): Trip | null {
      const parsed = delayReportInputSchema.parse(input);
      const existing = state.trips.find((t) => t.id === parsed.tripId);
      if (!existing) return null;

      const route = state.routes.find((r) => r.id === existing.routeId);
      const nowTs = Date.now();

      const report: DelayReport = {
        id: createId('delay'),
        tripId: parsed.tripId,
        routeId: parsed.routeId,
        busId: parsed.busId,
        reportedBy,
        reason: parsed.reason,
        delayMinutes: parsed.delayMinutes,
        note: parsed.note,
        createdAt: nowTs,
        resolvedAt: null,
      };

      const recomputed =
        route && existing.currentLocation
          ? computeStopEtas({
              route,
              currentLocation: existing.currentLocation,
              activeDelayMinutes: parsed.delayMinutes,
              nowTs,
            })
          : null;

      const updated: Trip = {
        ...existing,
        status: existing.reachedCollege ? 'arrived' : 'delayed',
        activeDelayMinutes: parsed.delayMinutes,
        activeDelayReason: parsed.reason,
        activeDelayNote: parsed.note ?? null,
        delayReports: [report, ...existing.delayReports],
        stopEtas: recomputed ? recomputed.stopEtas : existing.stopEtas,
        updatedAt: nowTs,
      };

      const newNotifs: NotificationLogEntry[] = [];
      if (parsed.delayMinutes >= 10) {
        const busCode =
          state.buses.find((b) => b.id === existing.busId)?.code ??
          existing.busId.toUpperCase();
        newNotifs.push({
          id: createId('notif'),
          type: 'delay_over_10m',
          tripId: existing.id,
          routeId: existing.routeId,
          title: `${busCode} delayed by ${parsed.delayMinutes} min`,
          body:
            parsed.note && parsed.note.length > 0
              ? parsed.note
              : `Driver reported a ${parsed.delayMinutes}-minute ${parsed.reason} delay.`,
          sentAt: nowTs,
          read: false,
        });
      }

      commit({
        ...state,
        trips: state.trips.map((t) => (t.id === parsed.tripId ? updated : t)),
        notifications: [...newNotifs, ...state.notifications].slice(0, 50),
      });

      return updated;
    },

    clearDelay(tripId: string): Trip | null {
      const existing = state.trips.find((t) => t.id === tripId);
      if (!existing) return null;

      const route = state.routes.find((r) => r.id === existing.routeId);
      const nowTs = Date.now();
      const recomputed =
        route && existing.currentLocation
          ? computeStopEtas({
              route,
              currentLocation: existing.currentLocation,
              activeDelayMinutes: 0,
              nowTs,
            })
          : null;

      const updated: Trip = {
        ...existing,
        status:
          existing.status === 'delayed'
            ? existing.reachedCollege
              ? 'arrived'
              : 'active'
            : existing.status,
        activeDelayMinutes: 0,
        activeDelayReason: null,
        activeDelayNote: null,
        stopEtas: recomputed ? recomputed.stopEtas : existing.stopEtas,
        updatedAt: nowTs,
      };

      commit({
        ...state,
        trips: state.trips.map((t) => (t.id === tripId ? updated : t)),
      });
      return updated;
    },

    createNotice(
      input: NoticeCreateInput,
      author: { uid: string; name: string }
    ): Notice {
      const parsed = noticeCreateSchema.parse(input);
      const nowTs = Date.now();
      const notice: Notice = {
        id: createId('notice'),
        title: parsed.title,
        message: parsed.message,
        severity: parsed.severity,
        routeId: parsed.routeId,
        createdBy: author.uid,
        createdByName: author.name,
        createdAt: nowTs,
        expiresAt: parsed.expiresAt ?? nowTs + 24 * 60 * 60 * 1000,
        isDemo: true,
      };

      const notif: NotificationLogEntry = {
        id: createId('notif'),
        type: 'route_change',
        tripId: null,
        routeId: parsed.routeId ?? 'all',
        title: parsed.title,
        body: parsed.message,
        sentAt: nowTs,
        read: false,
      };

      commit({
        ...state,
        notices: [notice, ...state.notices],
        notifications: [notif, ...state.notifications].slice(0, 50),
      });
      return notice;
    },

    deleteNotice(noticeId: string): void {
      commit({
        ...state,
        notices: state.notices.filter((n) => n.id !== noticeId),
      });
    },

    upsertRoute(route: BusRoute): BusRoute {
      const normalized: BusRoute = {
        ...route,
        totalDistanceKm:
          route.totalDistanceKm > 0
            ? route.totalDistanceKm
            : computePolylineDistanceKm(route.polyline),
      };
      const exists = state.routes.some((r) => r.id === normalized.id);
      const nextRoutes = exists
        ? state.routes.map((r) => (r.id === normalized.id ? normalized : r))
        : [...state.routes, normalized];

      commit({
        ...state,
        routes: nextRoutes,
      });
      return normalized;
    },

    deleteRoute(routeId: string): void {
      commit({
        ...state,
        routes: state.routes.filter((r) => r.id !== routeId),
      });
    },

    upsertBus(bus: Bus): Bus {
      const exists = state.buses.some((b) => b.id === bus.id);
      const nextBuses = exists
        ? state.buses.map((b) => (b.id === bus.id ? bus : b))
        : [...state.buses, bus];

      commit({
        ...state,
        buses: nextBuses,
      });
      return bus;
    },

    assignBusAndDriver(
      routeId: string,
      busId: string | null,
      driverId: string | null
    ): void {
      const nextRoutes = state.routes.map((r) =>
        r.id === routeId
          ? { ...r, assignedBusId: busId, assignedDriverId: driverId }
          : r
      );
      const nextBuses = state.buses.map((b) => {
        if (b.id === busId) {
          return {
            ...b,
            assignedRouteId: routeId,
            assignedDriverId: driverId,
          };
        }
        return b;
      });
      const nextDrivers = state.drivers.map((d) => {
        if (d.id === driverId) {
          return {
            ...d,
            assignedRouteId: routeId,
            assignedBusId: busId,
          };
        }
        return d;
      });

      commit({
        ...state,
        routes: nextRoutes,
        buses: nextBuses,
        drivers: nextDrivers,
      });
    },

    verifyParentCode(rawCode: string): ParentLink | null {
      const normalized = normalizeInviteCode(rawCode);
      const result = parentInviteCodeSchema.safeParse(normalized);
      if (!result.success) {
        return null;
      }
      const nowTs = Date.now();
      return (
        state.parentLinks.find(
          (link) =>
            link.code === result.data &&
            link.active &&
            link.expiresAt > nowTs
        ) ?? null
      );
    },

    generateParentCode(
      studentUid: string,
      routeId: string,
      stopId: string
    ): ParentLink {
      const student = state.users.find((u) => u.uid === studentUid);
      const nowTs = Date.now();
      const existingCodes = new Set(state.parentLinks.map((l) => l.code));
      let code = createRandomInviteCode();
      while (existingCodes.has(code)) {
        code = createRandomInviteCode();
      }

      const newLink: ParentLink = {
        code,
        studentUid,
        studentName: student?.name ?? 'Student',
        routeId,
        stopId,
        parentUid: null,
        createdAt: nowTs,
        expiresAt: nowTs + 90 * 24 * 60 * 60 * 1000,
        active: true,
        isDemo: true,
      };

      const nextLinks = [
        newLink,
        ...state.parentLinks.map((l) =>
          l.studentUid === studentUid ? { ...l, active: false } : l
        ),
      ];
      const nextUsers = state.users.map((u) =>
        u.uid === studentUid ? { ...u, parentInviteCode: code } : u
      );

      commit({
        ...state,
        parentLinks: nextLinks,
        users: nextUsers,
      });
      return newLink;
    },

    updateStudentPreferences(
      uid: string,
      prefs: StudentPreferencesInput
    ): UserProfile | null {
      const parsed = studentPreferencesSchema.parse(prefs);
      const existing = state.users.find((u) => u.uid === uid);
      if (!existing) return null;

      const updated: UserProfile = {
        ...existing,
        routeId: parsed.routeId,
        stopId: parsed.stopId,
        notifications: parsed.notifications,
        locale: parsed.locale,
      };

      // Keep active parent links in sync with student's route and stop
      const nextLinks = state.parentLinks.map((link) =>
        link.studentUid === uid && link.active
          ? { ...link, routeId: parsed.routeId, stopId: parsed.stopId }
          : link
      );

      commit({
        ...state,
        users: state.users.map((u) => (u.uid === uid ? updated : u)),
        parentLinks: nextLinks,
      });
      return updated;
    },

    markNotificationRead(notificationId: string): void {
      commit({
        ...state,
        notifications: state.notifications.map((n) =>
          n.id === notificationId ? { ...n, read: true } : n
        ),
      });
    },

    deleteBus(busId: string): void {
      commit({
        ...state,
        buses: state.buses.filter((b) => b.id !== busId),
        routes: state.routes.map((r) =>
          r.assignedBusId === busId ? { ...r, assignedBusId: null } : r
        ),
        drivers: state.drivers.map((d) =>
          d.assignedBusId === busId ? { ...d, assignedBusId: null } : d
        ),
      });
    },

    upsertDriver(driver: DriverProfile): DriverProfile {
      const exists = state.drivers.some((d) => d.id === driver.id);
      const nextDrivers = exists
        ? state.drivers.map((d) => (d.id === driver.id ? driver : d))
        : [...state.drivers, driver];
      commit({
        ...state,
        drivers: nextDrivers,
      });
      return driver;
    },

    deleteDriver(driverId: string): void {
      commit({
        ...state,
        drivers: state.drivers.filter((d) => d.id !== driverId),
        routes: state.routes.map((r) =>
          r.assignedDriverId === driverId ? { ...r, assignedDriverId: null } : r
        ),
        buses: state.buses.map((b) =>
          b.assignedDriverId === driverId ? { ...b, assignedDriverId: null } : b
        ),
      });
    },

    allocateBusToStudent(
      input: Omit<StudentBusAllocation, 'allocatedAt'>
    ): StudentBusAllocation {
      const normalizedEmail = input.email.trim().toLowerCase();
      const record: StudentBusAllocation = {
        ...input,
        email: normalizedEmail,
        allocatedAt: Date.now(),
      };
      const exists = state.allocations.some(
        (a) => a.email.toLowerCase() === normalizedEmail
      );
      const nextAllocations = exists
        ? state.allocations.map((a) =>
            a.email.toLowerCase() === normalizedEmail ? record : a
          )
        : [record, ...state.allocations];
      commit({
        ...state,
        allocations: nextAllocations,
      });
      return record;
    },

    bulkAllocateStudents(
      entries: Array<Omit<StudentBusAllocation, 'allocatedAt'>>
    ): StudentBusAllocation[] {
      const nowTs = Date.now();
      const byEmail = new Map<string, StudentBusAllocation>();
      for (const existing of state.allocations) {
        byEmail.set(existing.email.toLowerCase(), existing);
      }
      const added: StudentBusAllocation[] = [];
      for (const input of entries) {
        const normalizedEmail = input.email.trim().toLowerCase();
        const record: StudentBusAllocation = {
          ...input,
          email: normalizedEmail,
          allocatedAt: nowTs,
        };
        byEmail.set(normalizedEmail, record);
        added.push(record);
      }
      commit({
        ...state,
        allocations: Array.from(byEmail.values()),
      });
      return added;
    },

    upsertStudentProfile(
      email: string,
      patch: Partial<
        Pick<
          UserProfile,
          | 'name'
          | 'phone'
          | 'rollNumber'
          | 'department'
          | 'guardianName'
          | 'guardianPhone'
          | 'bloodGroup'
          | 'address'
        >
      >
    ): UserProfile {
      const normalizedEmail = email.trim().toLowerCase();
      const existing = state.users.find(
        (u) => u.email?.toLowerCase() === normalizedEmail
      );
      const alloc = state.allocations.find(
        (a) => a.email.toLowerCase() === normalizedEmail
      );
      const updated: UserProfile = existing
        ? {
            ...existing,
            ...patch,
          }
        : {
            uid: `uid-${normalizedEmail.replace(/[^a-z0-9]/g, '-')}`,
            role: 'student',
            name: patch.name || alloc?.studentName || normalizedEmail.split('@')[0] || 'Student',
            email: normalizedEmail,
            phone: patch.phone,
            rollNumber: patch.rollNumber,
            department: patch.department,
            guardianName: patch.guardianName,
            guardianPhone: patch.guardianPhone,
            bloodGroup: patch.bloodGroup,
            address: patch.address,
            routeId: alloc?.routeId ?? null,
            stopId: alloc?.stopId ?? null,
            notifications: {
              enabled: true,
              tripStarted: true,
              approaching10m: true,
              delayOver10m: true,
              routeChange: true,
              reachedCollege: true,
              leadMinutes: 10,
            },
            locale: 'en',
            createdAt: Date.now(),
          };
      const nextUsers = existing
        ? state.users.map((u) =>
            u.email?.toLowerCase() === normalizedEmail ? updated : u
          )
        : [...state.users, updated];
      commit({
        ...state,
        users: nextUsers,
      });
      return updated;
    },

    submitGrievance(input: {
      submittedByEmail: string;
      submittedByName: string;
      submittedByRole: UserRole;
      routeId: string | null;
      busCode: string | null;
      category: GrievanceCategory;
      priority: GrievancePriority;
      subject: string;
      description: string;
    }): Grievance {
      const nowTs = Date.now();
      const seq = state.grievances.length + 1;
      const year = new Date(nowTs).getFullYear();
      const record: Grievance = {
        id: createId('grv'),
        ticketNo: `GRV-${year}-${String(seq).padStart(3, '0')}`,
        submittedByEmail: input.submittedByEmail.trim().toLowerCase(),
        submittedByName: input.submittedByName.trim(),
        submittedByRole: input.submittedByRole,
        routeId: input.routeId,
        busCode: input.busCode,
        category: input.category,
        priority: input.priority,
        status: 'open',
        subject: input.subject.trim(),
        description: input.description.trim(),
        escalated: input.priority === 'urgent',
        resolutionNote: '',
        reviewedBy: null,
        comments: [],
        createdAt: nowTs,
        updatedAt: nowTs,
      };
      commit({
        ...state,
        grievances: [record, ...state.grievances],
      });
      return record;
    },

    updateGrievance(
      grievanceId: string,
      patch: {
        status?: GrievanceStatus;
        priority?: GrievancePriority;
        escalated?: boolean;
        resolutionNote?: string;
        reviewedBy?: string;
      }
    ): Grievance | null {
      const target = state.grievances.find((g) => g.id === grievanceId);
      if (!target) return null;
      const updated: Grievance = {
        ...target,
        ...(patch.status ? { status: patch.status } : {}),
        ...(patch.priority ? { priority: patch.priority } : {}),
        ...(typeof patch.escalated === 'boolean' ? { escalated: patch.escalated } : {}),
        ...(patch.resolutionNote !== undefined ? { resolutionNote: patch.resolutionNote } : {}),
        ...(patch.reviewedBy !== undefined ? { reviewedBy: patch.reviewedBy } : {}),
        updatedAt: Date.now(),
      };
      commit({
        ...state,
        grievances: state.grievances.map((g) =>
          g.id === grievanceId ? updated : g
        ),
      });
      return updated;
    },

    addGrievanceComment(
      grievanceId: string,
      comment: { authorName: string; authorRole: UserRole; text: string }
    ): Grievance | null {
      const target = state.grievances.find((g) => g.id === grievanceId);
      if (!target) return null;
      const nowTs = Date.now();
      const updated: Grievance = {
        ...target,
        comments: [
          ...target.comments,
          {
            id: createId('cmt'),
            authorName: comment.authorName,
            authorRole: comment.authorRole,
            text: comment.text.trim(),
            createdAt: nowTs,
          },
        ],
        updatedAt: nowTs,
      };
      commit({
        ...state,
        grievances: state.grievances.map((g) =>
          g.id === grievanceId ? updated : g
        ),
      });
      return updated;
    },

    removeStudentAllocation(email: string): void {
      const normalizedEmail = email.trim().toLowerCase();
      commit({
        ...state,
        allocations: state.allocations.filter(
          (a) => a.email.toLowerCase() !== normalizedEmail
        ),
      });
    },

    getStudentAllocation(email: string): StudentBusAllocation | null {
      const normalizedEmail = email.trim().toLowerCase();
      return (
        state.allocations.find((a) => a.email.toLowerCase() === normalizedEmail) ??
        null
      );
    },

    submitBusChangeRequest(input: {
      studentEmail: string;
      studentName: string;
      fromRouteId: string | null;
      requestedRouteId: string;
      requestedBusId: string | null;
      travelDate: string;
      reason: string;
    }): BusChangeRequest {
      const req: BusChangeRequest = {
        id: createId('req'),
        studentEmail: input.studentEmail.trim().toLowerCase(),
        studentName: input.studentName,
        fromRouteId: input.fromRouteId,
        requestedRouteId: input.requestedRouteId,
        requestedBusId: input.requestedBusId,
        travelDate: input.travelDate,
        reason: input.reason.trim(),
        status: 'pending',
        createdAt: Date.now(),
        reviewedAt: null,
        reviewedBy: null,
        adminNote: null,
      };
      commit({
        ...state,
        busChangeRequests: [req, ...state.busChangeRequests],
      });
      return req;
    },

    reviewBusChangeRequest(
      requestId: string,
      decision: 'approved' | 'rejected',
      reviewedBy: string,
      adminNote?: string
    ): BusChangeRequest | null {
      const target = state.busChangeRequests.find((r) => r.id === requestId);
      if (!target) return null;
      const updated: BusChangeRequest = {
        ...target,
        status: decision,
        reviewedAt: Date.now(),
        reviewedBy,
        adminNote: adminNote ?? null,
      };

      let nextAllocations = state.allocations;
      if (decision === 'approved') {
        const requestedRoute = state.routes.find((r) => r.id === target.requestedRouteId);
        const busId =
          target.requestedBusId ?? requestedRoute?.assignedBusId ?? '';
        const newAlloc: StudentBusAllocation = {
          email: target.studentEmail,
          studentName: target.studentName,
          busId,
          routeId: target.requestedRouteId,
          stopId: requestedRoute?.stops[0]?.stopId ?? null,
          allocatedAt: Date.now(),
          allocatedBy: reviewedBy,
        };
        const exists = nextAllocations.some(
          (a) => a.email.toLowerCase() === target.studentEmail.toLowerCase()
        );
        nextAllocations = exists
          ? nextAllocations.map((a) =>
              a.email.toLowerCase() === target.studentEmail.toLowerCase()
                ? newAlloc
                : a
            )
          : [newAlloc, ...nextAllocations];
      }

      commit({
        ...state,
        allocations: nextAllocations,
        busChangeRequests: state.busChangeRequests.map((r) =>
          r.id === requestId ? updated : r
        ),
      });
      return updated;
    },

    clearAllData(): DemoStoreState {
      const fresh = createEmptyAppState();
      commit(fresh);
      return state;
    },

    recordStudentLocationSample(input: {
      studentEmail: string;
      routeId: string;
      stopId: string | null;
      lat: number;
      lng: number;
      accuracyM?: number;
    }): StudentLocationSample {
      const nowTs = Date.now();
      const sample: StudentLocationSample = {
        id: createId('ping'),
        studentEmail: input.studentEmail.trim().toLowerCase(),
        routeId: input.routeId,
        stopId: input.stopId,
        lat: Number(input.lat.toFixed(6)),
        lng: Number(input.lng.toFixed(6)),
        accuracyM: Math.max(5, Math.round(input.accuracyM ?? 15)),
        ts: nowTs,
        expireAt: nowTs + SEVEN_DAYS_MS,
      };
      const existing = (state.studentLocationSamples ?? []).filter(
        (s) => s.expireAt > nowTs
      );
      commit({
        ...state,
        studentLocationSamples: [sample, ...existing].slice(0, 400),
      });
      return sample;
    },

    saveRouteProposal(
      proposal: OptimizedRouteProposal
    ): OptimizedRouteProposal {
      const others = (state.routeProposals ?? []).filter(
        (p) => p.routeId !== proposal.routeId
      );
      commit({
        ...state,
        routeProposals: [proposal, ...others].slice(0, 30),
      });
      return proposal;
    },

    applyRouteProposal(proposalId: string): BusRoute | null {
      const proposals = state.routeProposals ?? [];
      const proposal = proposals.find((p) => p.id === proposalId);
      if (!proposal) return null;
      const targetRoute = state.routes.find((r) => r.id === proposal.routeId);
      if (!targetRoute) return null;

      const nowTs = Date.now();
      const updatedRoute: BusRoute = {
        ...targetRoute,
        stops: proposal.optimizedStops,
        polyline: proposal.optimizedPolyline,
        totalDistanceKm: proposal.optimizedDistanceKm,
      };

      const nextRoutes = state.routes.map((r) =>
        r.id === updatedRoute.id ? updatedRoute : r
      );

      const nextTrips = state.trips.map((t) => {
        if (t.routeId !== updatedRoute.id || !t.currentLocation) return t;
        const eta = computeStopEtas({
          route: updatedRoute,
          currentLocation: t.currentLocation,
          activeDelayMinutes: t.activeDelayMinutes,
          nowTs,
        });
        return {
          ...t,
          lastPassedStopIndex: eta.lastPassedStopIndex,
          nextStopIndex: eta.nextStopIndex,
          stopEtas: eta.stopEtas,
          reachedCollege: eta.reachedCollege,
          offRoute: eta.snap.offRoute,
          updatedAt: nowTs,
        };
      });

      const nextProposals = proposals.map((p) =>
        p.id === proposalId
          ? { ...p, applied: true, appliedAt: nowTs }
          : p
      );

      commit({
        ...state,
        routes: nextRoutes,
        trips: nextTrips,
        routeProposals: nextProposals,
      });
      return updatedRoute;
    },

    toggleStudentBusAttendance(input: {
      studentEmail: string;
      studentUid?: string;
      studentName: string;
      busCode: string;
      routeId: string;
      stopName?: string | null;
      shift?: 'morning' | 'evening';
    }): BusAttendanceRecord {
      const nowTs = Date.now();
      const nowDate = new Date(nowTs);
      const dateIso = `${nowDate.getFullYear()}-${String(
        nowDate.getMonth() + 1
      ).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;
      const inferredShift: 'morning' | 'evening' =
        input.shift ?? (nowDate.getHours() >= 13 ? 'evening' : 'morning');
      const emailLower = input.studentEmail.trim().toLowerCase();
      const studentUid =
        input.studentUid ||
        `uid-${emailLower.replace(/[^a-z0-9]/g, '-')}`;

      const list = state.attendance ?? [];
      const openIdx = list.findIndex(
        (rec) =>
          rec.studentEmail.toLowerCase() === emailLower &&
          rec.dateIso === dateIso &&
          rec.status === 'in_bus'
      );

      if (openIdx >= 0) {
        const current = list[openIdx]!;
        const updated: BusAttendanceRecord = {
          ...current,
          status: 'left_bus',
          leftAt: nowTs,
          updatedAt: nowTs,
        };
        const nextList = list.map((rec, idx) =>
          idx === openIdx ? updated : rec
        );
        commit({
          ...state,
          attendance: nextList,
        });
        return updated;
      }

      const created: BusAttendanceRecord = {
        id: createId('att'),
        studentEmail: emailLower,
        studentUid,
        studentName: input.studentName.trim() || emailLower,
        busCode: input.busCode.trim().toUpperCase(),
        routeId: input.routeId,
        stopName: input.stopName ?? null,
        shift: inferredShift,
        dateIso,
        status: 'in_bus',
        boardedAt: nowTs,
        leftAt: null,
        updatedAt: nowTs,
      };

      commit({
        ...state,
        attendance: [created, ...list].slice(0, 500),
      });
      return created;
    },

    seedPsgitechFleet(): DemoStoreState {
      const fresh = createPsgitechInitialState();
      commit(fresh);
      return state;
    },

    reverseRouteDirection(routeId: string): BusRoute | null {
      const target = state.routes.find((r) => r.id === routeId);
      if (!target) return null;
      const reversed = reverseRouteForReturn(target);
      const nextRoutes = state.routes.map((r) =>
        r.id === routeId ? reversed : r
      );
      const nowTs = Date.now();
      const nextTrips = state.trips.map((t) => {
        if (t.routeId !== routeId || !t.currentLocation) return t;
        const eta = computeStopEtas({
          route: reversed,
          currentLocation: t.currentLocation,
          activeDelayMinutes: t.activeDelayMinutes,
          nowTs,
        });
        return {
          ...t,
          lastPassedStopIndex: eta.lastPassedStopIndex,
          nextStopIndex: eta.nextStopIndex,
          stopEtas: eta.stopEtas,
          reachedCollege: eta.reachedCollege,
          offRoute: eta.snap.offRoute,
          updatedAt: nowTs,
        };
      });
      commit({
        ...state,
        routes: nextRoutes,
        trips: nextTrips,
      });
      return reversed;
    },

    destroy(): void {
      listeners.clear();
      if (channel) {
        channel.close();
        channel = null;
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorageEvent);
      }
    },
  };
}

let singletonStore: DemoStore | null = null;

/**
 * Shared singleton demo store for browser sessions.
 */
export function getDemoStore(): DemoStore {
  if (!singletonStore) {
    singletonStore = createDemoStore({ startEmpty: true });
  }
  return singletonStore;
}
