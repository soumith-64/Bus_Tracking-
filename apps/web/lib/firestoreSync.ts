'use client';

import {
  deleteDoc,
  doc,
  setDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import type {
  Bus,
  BusChangeRequest,
  BusRoute,
  DelayReportInput,
  DemoStore,
  DriverProfile,
  Grievance,
  GrievanceCategory,
  GrievancePriority,
  GrievanceStatus,
  Notice,
  NoticeCreateInput,
  ParentLink,
  PushLocationInput,
  StudentBusAllocation,
  StudentPreferencesInput,
  Trip,
  UserProfile,
  UserRole,
} from '@bus-track/shared';

/**
 * Recursively strips `undefined` values because Cloud Firestore rejects undefined fields.
 */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function allocationDocId(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '_');
}

export interface SyncAuthContext {
  uid: string | null;
  email: string | null;
  role: UserRole | null;
}

export interface SyncCallbacks {
  onError?: (action: string, error: unknown) => void;
}

/**
 * Wraps the local reactive DemoStore with real Cloud Firestore persistence.
 * Every mutation updates local state optimistically for 60fps UX and writes
 * directly to Cloud Firestore so all devices stay in live sync.
 */
export function createFirestoreSyncedStore(
  base: DemoStore,
  db: Firestore,
  getAuthCtx: () => SyncAuthContext,
  callbacks: SyncCallbacks = {}
): DemoStore {
  const safeWrite = (action: string, task: Promise<unknown>) => {
    task.catch((err) => {
      if (callbacks.onError) {
        callbacks.onError(action, err);
      }
    });
  };

  const syncTripDoc = (trip: Trip | null) => {
    if (!trip) return;
    const authCtx = getAuthCtx();
    const docData = stripUndefined({
      ...trip,
      driverId: authCtx.uid ?? trip.driverId,
      updatedAt: Date.now(),
    });
    safeWrite('save trip', setDoc(doc(db, 'trips', trip.id), docData, { merge: true }));
  };

  return {
    getState: () => base.getState(),
    subscribe: (listener) => base.subscribe(listener),
    hydrateFromRemote: (partial) => base.hydrateFromRemote(partial),
    resetDemoData: () => base.resetDemoData(),
    seedPsgitechFleet: () => base.seedPsgitechFleet(),
    recordStudentLocationSample: (input) =>
      base.recordStudentLocationSample(input),
    saveRouteProposal: (proposal) => base.saveRouteProposal(proposal),
    applyRouteProposal: (proposalId) => base.applyRouteProposal(proposalId),
    toggleStudentBusAttendance: (input) =>
      base.toggleStudentBusAttendance(input),
    reverseRouteDirection: (routeId) => {
      const reversed = base.reverseRouteDirection(routeId);
      if (reversed) {
        safeWrite(
          'reverse route',
          setDoc(doc(db, 'routes', reversed.id), stripUndefined(reversed), { merge: true })
        );
      }
      return reversed;
    },
    getStudentAllocation: (email) => base.getStudentAllocation(email),
    verifyParentCode: (rawCode) => base.verifyParentCode(rawCode),
    markNotificationRead: (id) => base.markNotificationRead(id),
    destroy: () => base.destroy(),

    startTrip(routeId: string, driverId: string): Trip | null {
      const authCtx = getAuthCtx();
      const effectiveDriverId = authCtx.uid ?? driverId;
      const trip = base.startTrip(routeId, effectiveDriverId);
      syncTripDoc(trip);
      if (trip?.currentLocation) {
        const locId = trip.currentLocation.id ?? `fix-${Date.now()}`;
        safeWrite(
          'log location',
          setDoc(
            doc(db, 'locations', locId),
            stripUndefined({
              ...trip.currentLocation,
              id: locId,
              driverId: effectiveDriverId,
            })
          )
        );
      }
      return trip;
    },

    pauseTrip(tripId: string): Trip | null {
      const trip = base.pauseTrip(tripId);
      syncTripDoc(trip);
      return trip;
    },

    resumeTrip(tripId: string): Trip | null {
      const trip = base.resumeTrip(tripId);
      syncTripDoc(trip);
      return trip;
    },

    endTrip(tripId: string): Trip | null {
      const trip = base.endTrip(tripId);
      syncTripDoc(trip);
      return trip;
    },

    pushLocationFix(tripId: string, fix: PushLocationInput): Trip | null {
      const trip = base.pushLocationFix(tripId, fix);
      syncTripDoc(trip);
      if (trip?.currentLocation) {
        const authCtx = getAuthCtx();
        const locId = trip.currentLocation.id ?? `fix-${Date.now()}`;
        safeWrite(
          'log location fix',
          setDoc(
            doc(db, 'locations', locId),
            stripUndefined({
              ...trip.currentLocation,
              id: locId,
              driverId: authCtx.uid ?? trip.driverId,
            })
          )
        );
      }
      return trip;
    },

    advanceDemoBus(tripId: string, stepMeters?: number): Trip | null {
      const trip = base.advanceDemoBus(tripId, stepMeters);
      syncTripDoc(trip);
      return trip;
    },

    reportDelay(input: DelayReportInput, reportedBy: string): Trip | null {
      const trip = base.reportDelay(input, reportedBy);
      syncTripDoc(trip);
      return trip;
    },

    clearDelay(tripId: string): Trip | null {
      const trip = base.clearDelay(tripId);
      syncTripDoc(trip);
      return trip;
    },

    createNotice(
      input: NoticeCreateInput,
      author: { uid: string; name: string }
    ): Notice {
      const notice = base.createNotice(input, author);
      safeWrite(
        'create notice',
        setDoc(
          doc(db, 'notices', notice.id),
          stripUndefined({ ...notice, isDemo: false, updatedAt: Date.now() }),
          { merge: true }
        )
      );
      return notice;
    },

    deleteNotice(noticeId: string): void {
      base.deleteNotice(noticeId);
      safeWrite('delete notice', deleteDoc(doc(db, 'notices', noticeId)));
    },

    upsertRoute(route: BusRoute): BusRoute {
      const saved = base.upsertRoute(route);
      safeWrite(
        'save route',
        setDoc(
          doc(db, 'routes', saved.id),
          stripUndefined({ ...saved, isDemo: false, updatedAt: Date.now() }),
          { merge: true }
        )
      );
      return saved;
    },

    deleteRoute(routeId: string): void {
      base.deleteRoute(routeId);
      safeWrite('delete route', deleteDoc(doc(db, 'routes', routeId)));
    },

    upsertBus(bus: Bus): Bus {
      const saved = base.upsertBus(bus);
      safeWrite(
        'save bus',
        setDoc(
          doc(db, 'buses', saved.id),
          stripUndefined({ ...saved, isDemo: false, updatedAt: Date.now() }),
          { merge: true }
        )
      );
      return saved;
    },

    deleteBus(busId: string): void {
      base.deleteBus(busId);
      safeWrite('delete bus', deleteDoc(doc(db, 'buses', busId)));
    },

    upsertDriver(driver: DriverProfile): DriverProfile {
      const saved = base.upsertDriver(driver);
      safeWrite(
        'save driver',
        setDoc(
          doc(db, 'drivers', saved.id),
          stripUndefined({ ...saved, isDemo: false, updatedAt: Date.now() }),
          { merge: true }
        )
      );
      return saved;
    },

    deleteDriver(driverId: string): void {
      base.deleteDriver(driverId);
      safeWrite('delete driver', deleteDoc(doc(db, 'drivers', driverId)));
    },

    assignBusAndDriver(
      routeId: string,
      busId: string | null,
      driverId: string | null
    ): void {
      base.assignBusAndDriver(routeId, busId, driverId);
      const next = base.getState();
      const batch = writeBatch(db);
      const now = Date.now();
      for (const r of next.routes) {
        if (r.id === routeId || r.assignedBusId === busId || r.assignedDriverId === driverId) {
          batch.set(
            doc(db, 'routes', r.id),
            stripUndefined({ ...r, isDemo: false, updatedAt: now }),
            { merge: true }
          );
        }
      }
      for (const b of next.buses) {
        if (b.id === busId || b.assignedRouteId === routeId) {
          batch.set(
            doc(db, 'buses', b.id),
            stripUndefined({ ...b, isDemo: false, updatedAt: now }),
            { merge: true }
          );
        }
      }
      for (const d of next.drivers) {
        if (d.id === driverId || d.assignedRouteId === routeId) {
          batch.set(
            doc(db, 'drivers', d.id),
            stripUndefined({ ...d, isDemo: false, updatedAt: now }),
            { merge: true }
          );
        }
      }
      safeWrite('assign bus and driver', batch.commit());
    },

    allocateBusToStudent(
      input: Omit<StudentBusAllocation, 'allocatedAt'>
    ): StudentBusAllocation {
      const saved = base.allocateBusToStudent(input);
      safeWrite(
        'allocate student',
        setDoc(
          doc(db, 'allocations', allocationDocId(saved.email)),
          stripUndefined({ ...saved, updatedAt: Date.now() }),
          { merge: true }
        )
      );
      return saved;
    },

    bulkAllocateStudents(
      entries: Array<Omit<StudentBusAllocation, 'allocatedAt'>>
    ): StudentBusAllocation[] {
      const savedList = base.bulkAllocateStudents(entries);
      const batch = writeBatch(db);
      const now = Date.now();
      for (const saved of savedList) {
        batch.set(
          doc(db, 'allocations', allocationDocId(saved.email)),
          stripUndefined({ ...saved, updatedAt: now }),
          { merge: true }
        );
      }
      safeWrite('bulk allocate students', batch.commit());
      return savedList;
    },

    removeStudentAllocation(email: string): void {
      base.removeStudentAllocation(email);
      safeWrite(
        'remove student allocation',
        deleteDoc(doc(db, 'allocations', allocationDocId(email)))
      );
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
      const authCtx = getAuthCtx();
      const targetUid = authCtx.uid ?? saved.uid;
      safeWrite(
        'update student profile',
        setDoc(
          doc(db, 'users', targetUid),
          stripUndefined({
            ...patch,
            updatedAt: Date.now(),
          }),
          { merge: true }
        )
      );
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
      const req = base.submitBusChangeRequest(input);
      safeWrite(
        'submit bus change request',
        setDoc(
          doc(db, 'busChangeRequests', req.id),
          stripUndefined({ ...req, updatedAt: Date.now() }),
          { merge: true }
        )
      );
      return req;
    },

    reviewBusChangeRequest(
      requestId: string,
      decision: 'approved' | 'rejected',
      reviewedBy: string,
      adminNote?: string
    ): BusChangeRequest | null {
      const updated = base.reviewBusChangeRequest(
        requestId,
        decision,
        reviewedBy,
        adminNote
      );
      if (updated) {
        safeWrite(
          'review bus change request',
          setDoc(
            doc(db, 'busChangeRequests', updated.id),
            stripUndefined({ ...updated, updatedAt: Date.now() }),
            { merge: true }
          )
        );
        if (decision === 'approved') {
          const alloc = base.getStudentAllocation(updated.studentEmail);
          if (alloc) {
            safeWrite(
              'apply approved allocation',
              setDoc(
                doc(db, 'allocations', allocationDocId(alloc.email)),
                stripUndefined({ ...alloc, updatedAt: Date.now() }),
                { merge: true }
              )
            );
          }
        }
      }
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
      const grv = base.submitGrievance(input);
      safeWrite(
        'submit grievance',
        setDoc(doc(db, 'grievances', grv.id), stripUndefined(grv))
      );
      return grv;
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
      const updated = base.updateGrievance(grievanceId, patch);
      if (updated) {
        safeWrite(
          'update grievance',
          setDoc(doc(db, 'grievances', updated.id), stripUndefined(updated), {
            merge: true,
          })
        );
      }
      return updated;
    },

    addGrievanceComment(
      grievanceId: string,
      comment: { authorName: string; authorRole: UserRole; text: string }
    ): Grievance | null {
      const updated = base.addGrievanceComment(grievanceId, comment);
      if (updated) {
        safeWrite(
          'comment on grievance',
          setDoc(
            doc(db, 'grievances', updated.id),
            stripUndefined({
              comments: updated.comments,
              updatedAt: updated.updatedAt,
            }),
            { merge: true }
          )
        );
      }
      return updated;
    },

    generateParentCode(
      studentUid: string,
      routeId: string,
      stopId: string
    ): ParentLink {
      const authCtx = getAuthCtx();
      const effectiveUid = authCtx.uid ?? studentUid;
      const link = base.generateParentCode(effectiveUid, routeId, stopId);
      safeWrite(
        'generate parent link',
        setDoc(
          doc(db, 'parentLinks', link.code),
          stripUndefined({ ...link, isDemo: false, updatedAt: Date.now() }),
          { merge: true }
        )
      );
      return link;
    },

    updateStudentPreferences(
      uid: string,
      prefs: StudentPreferencesInput
    ): UserProfile | null {
      const updated = base.updateStudentPreferences(uid, prefs);
      const authCtx = getAuthCtx();
      const targetUid = authCtx.uid ?? uid;
      safeWrite(
        'update student preferences',
        setDoc(
          doc(db, 'users', targetUid),
          stripUndefined({
            stopId: prefs.stopId,
            locale: prefs.locale,
            notifications: prefs.notifications,
            updatedAt: Date.now(),
          }),
          { merge: true }
        )
      );
      return updated;
    },

    clearAllData() {
      return base.clearAllData();
    },
  };
}
