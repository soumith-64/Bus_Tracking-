'use client';

import type {
  Bus,
  BusAttendanceRecord,
  BusChangeRequest,
  BusRoute,
  DelayReportInput,
  DemoStore,
  DemoStoreState,
  DriverProfile,
  Grievance,
  GrievanceCategory,
  GrievancePriority,
  GrievanceStatus,
  Notice,
  NoticeCreateInput,
  OptimizedRouteProposal,
  ParentLink,
  PushLocationInput,
  StudentBusAllocation,
  StudentLocationSample,
  StudentPreferencesInput,
  Trip,
  UserProfile,
  UserRole,
} from '@bus-track/shared';

export interface HostingerSyncCallbacks {
  getIdToken: () => Promise<string | null>;
  onError?: (action: string, message: string) => void;
}

export async function fetchHostingerDbState(options: {
  since?: number;
  getIdToken?: () => Promise<string | null>;
  parentCode?: string | null;
} = {}): Promise<
  { unchanged: true; updatedAt: number } | { unchanged: false; state: DemoStoreState } | null
> {
  try {
    const params = new URLSearchParams();
    if (options.since && options.since > 0) {
      params.set('since', String(options.since));
    }
    if (options.parentCode) {
      params.set('parentCode', options.parentCode);
    }
    const qs = params.toString() ? `?${params.toString()}` : '';
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.getIdToken) {
      const token = await options.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
    const resp = await fetch(`/api/db/state${qs}`, {
      method: 'GET',
      cache: 'no-store',
      headers,
    });
    if (!resp.ok) return null;
    return (await resp.json()) as
      | { unchanged: true; updatedAt: number }
      | { unchanged: false; state: DemoStoreState };
  } catch {
    return null;
  }
}

export async function sendHostingerMutation(
  action: string,
  payload: Record<string, unknown>,
  getIdToken: () => Promise<string | null>
): Promise<{ ok: true; state: DemoStoreState } | { ok: false; error: string }> {
  try {
    const token = await getIdToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const resp = await fetch('/api/db/mutate', {
      method: 'POST',
      cache: 'no-store',
      headers,
      body: JSON.stringify({ action, payload }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      state?: DemoStoreState;
      error?: string;
    };
    if (!resp.ok || !data.ok || !data.state) {
      return { ok: false, error: data.error || `Server error (${resp.status})` };
    }
    return { ok: true, state: data.state };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error saving to Hostinger DB',
    };
  }
}

/**
 * Wraps DemoStore so every mutation updates UI optimistically and persists
 * immediately to Hostinger's persistent server database (/api/db/mutate).
 */
export function createHostingerSyncedStore(
  base: DemoStore,
  callbacks: HostingerSyncCallbacks
): DemoStore {
  const pushMutation = (action: string, payload: Record<string, unknown>) => {
    void sendHostingerMutation(action, payload, callbacks.getIdToken).then((res) => {
      if (res.ok) {
        base.hydrateFromRemote(res.state);
      } else if (callbacks.onError) {
        callbacks.onError(action, res.error);
      }
    });
  };

  return {
    getState: () => base.getState(),
    subscribe: (listener) => base.subscribe(listener),
    hydrateFromRemote: (partial) => base.hydrateFromRemote(partial),
    resetDemoData: () => base.resetDemoData(),
    getStudentAllocation: (email) => base.getStudentAllocation(email),
    verifyParentCode: (rawCode) => base.verifyParentCode(rawCode),
    destroy: () => base.destroy(),

    startTrip(routeId: string, driverId: string): Trip | null {
      const trip = base.startTrip(routeId, driverId);
      pushMutation('startTrip', { routeId, driverId });
      return trip;
    },

    pauseTrip(tripId: string): Trip | null {
      const trip = base.pauseTrip(tripId);
      pushMutation('pauseTrip', { tripId });
      return trip;
    },

    resumeTrip(tripId: string): Trip | null {
      const trip = base.resumeTrip(tripId);
      pushMutation('resumeTrip', { tripId });
      return trip;
    },

    endTrip(tripId: string): Trip | null {
      const trip = base.endTrip(tripId);
      pushMutation('endTrip', { tripId });
      return trip;
    },

    pushLocationFix(tripId: string, fix: PushLocationInput): Trip | null {
      const trip = base.pushLocationFix(tripId, fix);
      pushMutation('pushLocationFix', { tripId, fix });
      return trip;
    },

    advanceDemoBus(tripId: string, stepMeters?: number): Trip | null {
      const trip = base.advanceDemoBus(tripId, stepMeters);
      pushMutation('advanceDemoBus', { tripId, stepMeters });
      return trip;
    },

    reportDelay(input: DelayReportInput, reportedBy: string): Trip | null {
      const trip = base.reportDelay(input, reportedBy);
      pushMutation('reportDelay', { input, reportedBy });
      return trip;
    },

    clearDelay(tripId: string): Trip | null {
      const trip = base.clearDelay(tripId);
      pushMutation('clearDelay', { tripId });
      return trip;
    },

    createNotice(
      input: NoticeCreateInput,
      author: { uid: string; name: string }
    ): Notice {
      const notice = base.createNotice(input, author);
      pushMutation('createNotice', { input, author });
      return notice;
    },

    deleteNotice(noticeId: string): void {
      base.deleteNotice(noticeId);
      pushMutation('deleteNotice', { noticeId });
    },

    upsertRoute(route: BusRoute): BusRoute {
      const saved = base.upsertRoute(route);
      pushMutation('upsertRoute', { route: saved });
      return saved;
    },

    reverseRouteDirection(routeId: string): BusRoute | null {
      const saved = base.reverseRouteDirection(routeId);
      pushMutation('reverseRouteDirection', { routeId });
      return saved;
    },

    deleteRoute(routeId: string): void {
      base.deleteRoute(routeId);
      pushMutation('deleteRoute', { routeId });
    },

    upsertBus(bus: Bus): Bus {
      const saved = base.upsertBus(bus);
      pushMutation('upsertBus', { bus: saved });
      return saved;
    },

    deleteBus(busId: string): void {
      base.deleteBus(busId);
      pushMutation('deleteBus', { busId });
    },

    upsertDriver(driver: DriverProfile): DriverProfile {
      const saved = base.upsertDriver(driver);
      pushMutation('upsertDriver', { driver: saved });
      return saved;
    },

    deleteDriver(driverId: string): void {
      base.deleteDriver(driverId);
      pushMutation('deleteDriver', { driverId });
    },

    assignBusAndDriver(
      routeId: string,
      busId: string | null,
      driverId: string | null
    ): void {
      base.assignBusAndDriver(routeId, busId, driverId);
      pushMutation('assignBusAndDriver', { routeId, busId, driverId });
    },

    allocateBusToStudent(
      input: Omit<StudentBusAllocation, 'allocatedAt'>
    ): StudentBusAllocation {
      const saved = base.allocateBusToStudent(input);
      pushMutation('allocateBusToStudent', { input });
      return saved;
    },

    bulkAllocateStudents(
      entries: Array<Omit<StudentBusAllocation, 'allocatedAt'>>
    ): StudentBusAllocation[] {
      const saved = base.bulkAllocateStudents(entries);
      pushMutation('bulkAllocateStudents', { entries });
      return saved;
    },

    removeStudentAllocation(email: string): void {
      base.removeStudentAllocation(email);
      pushMutation('removeStudentAllocation', { email });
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
      const saved = base.upsertStudentProfile(email, patch);
      pushMutation('upsertStudentProfile', { email, patch });
      return saved;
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
      const saved = base.submitBusChangeRequest(input);
      pushMutation('submitBusChangeRequest', { input });
      return saved;
    },

    reviewBusChangeRequest(
      requestId: string,
      decision: 'approved' | 'rejected',
      reviewedBy: string,
      adminNote?: string
    ): BusChangeRequest | null {
      const saved = base.reviewBusChangeRequest(
        requestId,
        decision,
        reviewedBy,
        adminNote
      );
      pushMutation('reviewBusChangeRequest', {
        requestId,
        decision,
        reviewedBy,
        adminNote,
      });
      return saved;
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
      const saved = base.submitGrievance(input);
      pushMutation('submitGrievance', { input });
      return saved;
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
      const saved = base.updateGrievance(grievanceId, patch);
      pushMutation('updateGrievance', { grievanceId, patch });
      return saved;
    },

    addGrievanceComment(
      grievanceId: string,
      comment: { authorName: string; authorRole: UserRole; text: string }
    ): Grievance | null {
      const saved = base.addGrievanceComment(grievanceId, comment);
      pushMutation('addGrievanceComment', { grievanceId, comment });
      return saved;
    },

    generateParentCode(
      studentUid: string,
      routeId: string,
      stopId: string
    ): ParentLink {
      const link = base.generateParentCode(studentUid, routeId, stopId);
      pushMutation('generateParentCode', { studentUid, routeId, stopId });
      return link;
    },

    updateStudentPreferences(
      uid: string,
      prefs: StudentPreferencesInput
    ): UserProfile | null {
      const saved = base.updateStudentPreferences(uid, prefs);
      pushMutation('updateStudentPreferences', { uid, prefs });
      return saved;
    },

    recordStudentLocationSample(input: {
      studentEmail: string;
      routeId: string;
      stopId: string | null;
      lat: number;
      lng: number;
      accuracyM?: number;
    }): StudentLocationSample {
      const saved = base.recordStudentLocationSample(input);
      pushMutation('recordStudentLocationSample', { input });
      return saved;
    },

    saveRouteProposal(proposal: OptimizedRouteProposal): OptimizedRouteProposal {
      const saved = base.saveRouteProposal(proposal);
      pushMutation('saveRouteProposal', { proposal: saved });
      return saved;
    },

    applyRouteProposal(proposalId: string): BusRoute | null {
      const saved = base.applyRouteProposal(proposalId);
      pushMutation('applyRouteProposal', { proposalId });
      return saved;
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
      const saved = base.toggleStudentBusAttendance(input);
      pushMutation('toggleStudentBusAttendance', { input });
      return saved;
    },

    markNotificationRead(notificationId: string): void {
      base.markNotificationRead(notificationId);
      pushMutation('markNotificationRead', { notificationId });
    },

    clearAllData() {
      const fresh = base.clearAllData();
      pushMutation('clearAllData', {});
      return fresh;
    },

    seedPsgitechFleet() {
      const fresh = base.seedPsgitechFleet();
      pushMutation('seedPsgitechFleet', {});
      return fresh;
    },
  };
}
