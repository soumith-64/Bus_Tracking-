import type { Firestore } from 'firebase-admin/firestore';
import { type BusRoute, type ComputeStopEtasResult, type LocationFix, type SnapToRouteResult, type StopEta, type Trip, type TripStatus } from '@bus-track/shared';
import { type AlertDispatchDeps, type DispatchAlertResult } from './alerts.js';
export interface TripEtaPatch {
    currentLocation: LocationFix;
    lastPassedStopIndex: number;
    nextStopIndex: number;
    nextStopId: string | null;
    stopEtas: StopEta[];
    status: TripStatus;
    reachedCollege: boolean;
    offRoute: boolean;
    lastLocationAt: number;
    updatedAt: number;
}
export interface EtaStore {
    getTrip(tripId: string): Promise<Trip | null>;
    getRoute(routeId: string): Promise<BusRoute | null>;
    updateTrip(tripId: string, patch: TripEtaPatch): Promise<void>;
}
export interface EtaHandlerDeps {
    etaStore: EtaStore;
    alerts: AlertDispatchDeps;
}
export interface ProcessLocationResult {
    updated: boolean;
    reason?: string;
    tripId: string;
    routeId?: string;
    status?: TripStatus;
    snap?: SnapToRouteResult;
    etaResult?: ComputeStopEtasResult;
    dispatchedAlerts: DispatchAlertResult[];
}
/**
 * Pure, testable handler for location updates on `locations/{locationId}`.
 * Snaps GPS coordinates to the route polyline, recomputes per-stop ETAs via
 * `@bus-track/shared`, updates `trips/{tripId}`, and triggers idempotent alerts.
 */
export declare function processLocationUpdate(location: LocationFix, deps: EtaHandlerDeps, nowMs?: number): Promise<ProcessLocationResult>;
/**
 * Production Firestore-backed EtaStore adapter.
 */
export declare function createFirestoreEtaStore(db: Firestore): EtaStore;
/**
 * Firestore trigger: recalculates live stop ETAs and dispatches proximity/arrival alerts
 * whenever a driver logs a GPS fix to `locations/{locationId}`.
 */
export declare const onLocationCreated: import("firebase-functions/core").CloudFunction<import("firebase-functions/v2/firestore").FirestoreEvent<import("firebase-functions/v2/firestore").QueryDocumentSnapshot | undefined, {
    locationId: string;
}>>;
