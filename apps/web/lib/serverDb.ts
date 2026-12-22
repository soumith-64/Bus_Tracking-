import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createDemoStore,
  createEmptyAppState,
  DEFAULT_NOTIFICATION_PREFERENCES,
  isPsgCollegeEmail,
  type Bus,
  type BusRoute,
  type DelayReportInput,
  type DemoStoreState,
  type DriverProfile,
  type GrievanceCategory,
  type GrievancePriority,
  type GrievanceStatus,
  type NoticeCreateInput,
  type PushLocationInput,
  type StudentBusAllocation,
  type StudentPreferencesInput,
  type UserProfile,
  type UserRole,
} from '@bus-track/shared';

const DB_FILENAME = 'psgitech-bus-db.json';

let cachedDbPath: string | null = null;
let cachedState: DemoStoreState | null = null;
let cachedMtimeMs = -1;

/**
 * Resolves a persistent writable file path for the Hostinger server DB.
 * On Hostinger (`.../domains/<domain>/hbuilds/current/nodejs/...`), writes to
 * `.../domains/<domain>/bus-data/psgitech-bus-db.json` so data survives reloads,
 * restarts, and GitHub redeployments.
 */
export function resolveDbFilePath(): string {
  if (cachedDbPath) return cachedDbPath;

  const candidates: string[] = [];

  if (process.env.HOSTINGER_DATA_DIR) {
    candidates.push(path.join(process.env.HOSTINGER_DATA_DIR, DB_FILENAME));
  }

  const cwd = process.cwd();
  const hbuildsIdx = cwd.indexOf(`${path.sep}hbuilds${path.sep}`);
  if (hbuildsIdx > 0) {
    const domainRoot = cwd.slice(0, hbuildsIdx);
    candidates.push(path.join(domainRoot, 'bus-data', DB_FILENAME));
  }

  candidates.push(path.join(cwd, 'data', DB_FILENAME));
  candidates.push(path.join(os.tmpdir(), DB_FILENAME));

  for (const filePath of candidates) {
    try {
      const dir = path.dirname(filePath);
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      cachedDbPath = filePath;
      return filePath;
    } catch {
      // Try next candidate
    }
  }

  cachedDbPath = path.join(os.tmpdir(), DB_FILENAME);
  return cachedDbPath;
}

function normalizeLoadedState(raw: Partial<DemoStoreState> | null): DemoStoreState {
  const empty = createEmptyAppState();
  if (!raw || typeof raw !== 'object') return empty;
  return {
    ...empty,
    ...raw,
    version: 2,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    routes: Array.isArray(raw.routes) ? raw.routes : [],
    buses: Array.isArray(raw.buses) ? raw.buses : [],
    drivers: Array.isArray(raw.drivers) ? raw.drivers : [],
    trips: Array.isArray(raw.trips) ? raw.trips : [],
    notices: Array.isArray(raw.notices) ? raw.notices : [],
    parentLinks: Array.isArray(raw.parentLinks) ? raw.parentLinks : [],
    notifications: Array.isArray(raw.notifications) ? raw.notifications : [],
    users: Array.isArray(raw.users) ? raw.users : [],
    analytics: Array.isArray(raw.analytics) ? raw.analytics : [],
    allocations: Array.isArray(raw.allocations) ? raw.allocations : [],
    busChangeRequests: Array.isArray(raw.busChangeRequests)
      ? raw.busChangeRequests
      : [],
    grievances: Array.isArray(raw.grievances) ? raw.grievances : [],
  };
}

export function getServerDbState(): DemoStoreState {
  const filePath = resolveDbFilePath();

  try {
    if (fs.existsSync(filePath)) {
      const stat = fs.statSync(filePath);
      if (cachedState && stat.mtimeMs === cachedMtimeMs) {
        return cachedState;
      }
      const text = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(text) as Partial<DemoStoreState>;
      cachedState = normalizeLoadedState(parsed);
      cachedMtimeMs = stat.mtimeMs;
      return cachedState;
    }
  } catch {
    // Fall through to initialize empty DB
  }

  const initial = createEmptyAppState();
  saveServerDbState(initial);
  return initial;
}

export function saveServerDbState(nextState: DemoStoreState): DemoStoreState {
  const filePath = resolveDbFilePath();
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  const toWrite: DemoStoreState = {
    ...nextState,
    version: 2,
    updatedAt: Date.now(),
  };

  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(toWrite, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);

  try {
    cachedMtimeMs = fs.statSync(filePath).mtimeMs;
  } catch {
    cachedMtimeMs = Date.now();
  }
  cachedState = toWrite;
  return toWrite;
}

export type ServerMutationAction =
  | 'registerUser'
  | 'startTrip'
  | 'pauseTrip'
  | 'resumeTrip'
  | 'endTrip'
  | 'pushLocationFix'
  | 'advanceDemoBus'
  | 'reportDelay'
  | 'clearDelay'
  | 'createNotice'
  | 'deleteNotice'
  | 'upsertRoute'
  | 'deleteRoute'
  | 'upsertBus'
  | 'deleteBus'
  | 'upsertDriver'
  | 'deleteDriver'
  | 'assignBusAndDriver'
  | 'allocateBusToStudent'
  | 'bulkAllocateStudents'
  | 'removeStudentAllocation'
  | 'upsertStudentProfile'
  | 'submitBusChangeRequest'
  | 'reviewBusChangeRequest'
  | 'submitGrievance'
  | 'updateGrievance'
  | 'addGrievanceComment'
  | 'generateParentCode'
  | 'updateStudentPreferences'
  | 'markNotificationRead'
  | 'clearAllData';

export const ADMIN_ONLY_ACTIONS = new Set<ServerMutationAction>([
  'createNotice',
  'deleteNotice',
  'upsertRoute',
  'deleteRoute',
  'upsertBus',
  'deleteBus',
  'upsertDriver',
  'deleteDriver',
  'assignBusAndDriver',
  'allocateBusToStudent',
  'bulkAllocateStudents',
  'removeStudentAllocation',
  'reviewBusChangeRequest',
  'clearAllData',
]);

export const ADMIN_OR_MGMT_ACTIONS = new Set<ServerMutationAction>([
  'updateGrievance',
]);

export function resolveServerUserRole(email: string, state: DemoStoreState): UserRole {
  const lower = email.trim().toLowerCase();
  if (lower === 'admin@psgitech.ac.in' || lower.startsWith('transport@')) {
    return 'admin';
  }
  if (
    lower === 'management@psgitech.ac.in' ||
    lower.startsWith('principal@') ||
    lower.startsWith('hod@') ||
    lower.startsWith('mgmt')
  ) {
    return 'management';
  }
  const existingUser = state.users.find((u) => u.email?.toLowerCase() === lower);
  if (existingUser?.role) {
    return existingUser.role;
  }
  const matchedDriver = state.drivers.find((d) => d.email.toLowerCase() === lower);
  if (
    matchedDriver ||
    lower.startsWith('driver') ||
    lower.startsWith('conductor')
  ) {
    return 'driver';
  }
  return 'student';
}

export function applyServerMutation(
  action: ServerMutationAction,
  payload: Record<string, unknown>
): DemoStoreState {
  // Always read fresh state from disk before mutating so concurrent workers stay consistent
  const current = getServerDbState();
  const store = createDemoStore({ persist: false, startEmpty: true });
  store.hydrateFromRemote(current);

  switch (action) {
    case 'registerUser': {
      const email = String(payload.email ?? '').trim().toLowerCase();
      if (!isPsgCollegeEmail(email)) break;
      const uid = String(payload.uid ?? `uid-${email.replace(/[^a-z0-9]/g, '-')}`);
      const name = String(payload.name ?? email.split('@')[0] ?? 'User').trim();
      const existing = current.users.find(
        (u) => u.uid === uid || u.email?.toLowerCase() === email
      );
      const resolvedRole = resolveServerUserRole(email, current);
      if (existing) {
        const updated: UserProfile = {
          ...existing,
          uid,
          name: existing.name || name,
          role: existing.role || resolvedRole,
        };
        store.hydrateFromRemote({
          users: current.users.map((u) =>
            u.uid === existing.uid || u.email?.toLowerCase() === email ? updated : u
          ),
        });
      } else {
        const alloc = current.allocations.find(
          (a) => a.email.toLowerCase() === email
        );
        const created: UserProfile = {
          uid,
          role: resolvedRole,
          name,
          email,
          routeId: alloc?.routeId ?? null,
          stopId: alloc?.stopId ?? null,
          notifications: { ...DEFAULT_NOTIFICATION_PREFERENCES },
          locale: 'en',
          createdAt: Date.now(),
          isDemo: false,
        };
        store.hydrateFromRemote({
          users: [...current.users, created],
        });
      }
      break;
    }

    case 'startTrip':
      store.startTrip(String(payload.routeId ?? ''), String(payload.driverId ?? ''));
      break;
    case 'pauseTrip':
      store.pauseTrip(String(payload.tripId ?? ''));
      break;
    case 'resumeTrip':
      store.resumeTrip(String(payload.tripId ?? ''));
      break;
    case 'endTrip':
      store.endTrip(String(payload.tripId ?? ''));
      break;
    case 'pushLocationFix':
      store.pushLocationFix(
        String(payload.tripId ?? ''),
        payload.fix as PushLocationInput
      );
      break;
    case 'advanceDemoBus':
      store.advanceDemoBus(
        String(payload.tripId ?? ''),
        typeof payload.stepMeters === 'number' ? payload.stepMeters : undefined
      );
      break;
    case 'reportDelay':
      store.reportDelay(
        payload.input as DelayReportInput,
        String(payload.reportedBy ?? 'driver')
      );
      break;
    case 'clearDelay':
      store.clearDelay(String(payload.tripId ?? ''));
      break;
    case 'createNotice':
      store.createNotice(
        payload.input as NoticeCreateInput,
        payload.author as { uid: string; name: string }
      );
      break;
    case 'deleteNotice':
      store.deleteNotice(String(payload.noticeId ?? ''));
      break;
    case 'upsertRoute':
      store.upsertRoute(payload.route as BusRoute);
      break;
    case 'deleteRoute':
      store.deleteRoute(String(payload.routeId ?? ''));
      break;
    case 'upsertBus':
      store.upsertBus(payload.bus as Bus);
      break;
    case 'deleteBus':
      store.deleteBus(String(payload.busId ?? ''));
      break;
    case 'upsertDriver':
      store.upsertDriver(payload.driver as DriverProfile);
      break;
    case 'deleteDriver':
      store.deleteDriver(String(payload.driverId ?? ''));
      break;
    case 'assignBusAndDriver':
      store.assignBusAndDriver(
        String(payload.routeId ?? ''),
        (payload.busId as string | null) ?? null,
        (payload.driverId as string | null) ?? null
      );
      break;
    case 'allocateBusToStudent':
      store.allocateBusToStudent(
        payload.input as Omit<StudentBusAllocation, 'allocatedAt'>
      );
      break;
    case 'bulkAllocateStudents':
      store.bulkAllocateStudents(
        (payload.entries as Array<Omit<StudentBusAllocation, 'allocatedAt'>>) ?? []
      );
      break;
    case 'removeStudentAllocation':
      store.removeStudentAllocation(String(payload.email ?? ''));
      break;
    case 'upsertStudentProfile':
      store.upsertStudentProfile(
        String(payload.email ?? ''),
        (payload.patch as Partial<UserProfile>) ?? {}
      );
      break;
    case 'submitBusChangeRequest':
      store.submitBusChangeRequest(
        payload.input as {
          studentEmail: string;
          studentName: string;
          fromRouteId: string | null;
          requestedRouteId: string;
          requestedBusId: string | null;
          travelDate: string;
          reason: string;
        }
      );
      break;
    case 'reviewBusChangeRequest':
      store.reviewBusChangeRequest(
        String(payload.requestId ?? ''),
        payload.decision as 'approved' | 'rejected',
        String(payload.reviewedBy ?? 'admin@psgitech.ac.in'),
        typeof payload.adminNote === 'string' ? payload.adminNote : undefined
      );
      break;
    case 'submitGrievance':
      store.submitGrievance(
        payload.input as {
          submittedByEmail: string;
          submittedByName: string;
          submittedByRole: UserRole;
          routeId: string | null;
          busCode: string | null;
          category: GrievanceCategory;
          priority: GrievancePriority;
          subject: string;
          description: string;
        }
      );
      break;
    case 'updateGrievance':
      store.updateGrievance(
        String(payload.grievanceId ?? ''),
        (payload.patch as {
          status?: GrievanceStatus;
          priority?: GrievancePriority;
          escalated?: boolean;
          resolutionNote?: string;
          reviewedBy?: string;
        }) ?? {}
      );
      break;
    case 'addGrievanceComment':
      store.addGrievanceComment(
        String(payload.grievanceId ?? ''),
        payload.comment as { authorName: string; authorRole: UserRole; text: string }
      );
      break;
    case 'generateParentCode':
      store.generateParentCode(
        String(payload.studentUid ?? ''),
        String(payload.routeId ?? ''),
        String(payload.stopId ?? '')
      );
      break;
    case 'updateStudentPreferences':
      store.updateStudentPreferences(
        String(payload.uid ?? ''),
        payload.prefs as StudentPreferencesInput
      );
      break;
    case 'markNotificationRead':
      store.markNotificationRead(String(payload.notificationId ?? ''));
      break;
    case 'clearAllData':
      store.clearAllData();
      break;
  }

  return saveServerDbState(store.getState());
}
