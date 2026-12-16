import type { Firestore } from 'firebase-admin/firestore';
import type { Messaging } from 'firebase-admin/messaging';
import type { AlertType, Notice, NotificationLogEntry, NotificationPreferences, Trip, UserRole } from '@bus-track/shared';
export declare const FCM_MULTICAST_LIMIT = 500;
export declare const DELAY_ALERT_THRESHOLD_MINUTES = 10;
export interface AlertRecipient {
    uid: string;
    role: UserRole;
    routeId: string | null;
    stopId: string | null;
    fcmTokens: string[];
    notifications?: Partial<NotificationPreferences> | null;
}
export interface AlertDispatchPayload {
    type: AlertType;
    routeId: string;
    tripId?: string | null;
    stopId?: string | null;
    noticeId?: string | null;
    title: string;
    body: string;
    idempotencyKey?: string;
    nowMs?: number;
}
export interface PushMessage {
    title: string;
    body: string;
    data: Record<string, string>;
}
export interface PushSendResult {
    successCount: number;
    failureCount: number;
}
export interface PushSender {
    sendMulticast(tokens: string[], message: PushMessage): Promise<PushSendResult>;
}
export interface AlertStore {
    /**
     * Atomically claims an idempotency key in `notificationsLog/{key}`.
     * Returns true if newly created, false if a log entry for this key already exists.
     */
    claimNotificationLog(idempotencyKey: string, entry: NotificationLogEntry): Promise<boolean>;
    /**
     * Lists students & parents subscribed to `routeId` (or all riders when `routeId` is `'all'`).
     */
    listSubscribedRecipients(routeId: string): Promise<AlertRecipient[]>;
}
export interface AlertDispatchDeps {
    store: AlertStore;
    pushSender: PushSender;
}
export interface DispatchAlertResult {
    dispatched: boolean;
    deduplicated: boolean;
    idempotencyKey: string;
    recipientCount: number;
    tokenCount: number;
    sentCount: number;
    failedCount: number;
    logEntry: NotificationLogEntry;
}
/**
 * Generates a deterministic, Firestore-safe idempotency key for `notificationsLog/{key}`.
 */
export declare function buildAlertIdempotencyKey(payload: {
    type: AlertType;
    routeId: string;
    tripId?: string | null;
    stopId?: string | null;
    noticeId?: string | null;
}): string;
/**
 * Evaluates whether a recipient should receive an alert based on role, stop, and preferences.
 */
export declare function shouldNotifyRecipient(recipient: AlertRecipient, type: AlertType, stopId?: string | null): boolean;
/**
 * Pure, testable idempotent alert dispatcher supporting all 5 alert types.
 * Atomically records `notificationsLog/{idempotencyKey}` before sending FCM push notifications.
 */
export declare function dispatchAlertIfNew(payload: AlertDispatchPayload, deps: AlertDispatchDeps): Promise<DispatchAlertResult>;
/**
 * Evaluates a trip state transition and dispatches idempotent alerts for:
 * - trip_started
 * - delay_over_10m
 * - reached_college
 */
export declare function handleTripUpdateForAlerts(tripId: string, before: Partial<Trip> | null, after: Partial<Trip> | null, deps: AlertDispatchDeps, nowMs?: number): Promise<DispatchAlertResult[]>;
/**
 * Handles a newly created transport office notice and fans out a `route_change` alert.
 */
export declare function handleNoticeCreatedForAlerts(noticeId: string, notice: Partial<Notice> & {
    body?: string;
}, deps: AlertDispatchDeps, nowMs?: number): Promise<DispatchAlertResult | null>;
/**
 * Production Firestore-backed AlertStore adapter.
 */
export declare function createFirestoreAlertStore(db: Firestore): AlertStore;
/**
 * Production FCM PushSender adapter.
 */
export declare function createFcmPushSender(messaging: Messaging): PushSender;
export declare function createDefaultAlertDeps(): AlertDispatchDeps;
/**
 * Firestore trigger: dispatches trip lifecycle & delay alerts on `trips/{tripId}` updates.
 */
export declare const onTripUpdated: import("firebase-functions/core").CloudFunction<import("firebase-functions/v2/firestore").FirestoreEvent<import("firebase-functions/v2/firestore").Change<import("firebase-functions/v2/firestore").QueryDocumentSnapshot> | undefined, {
    tripId: string;
}>>;
/**
 * Firestore trigger: dispatches `route_change` alerts when admins post `notices/{noticeId}`.
 */
export declare const onNoticeCreated: import("firebase-functions/core").CloudFunction<import("firebase-functions/v2/firestore").FirestoreEvent<import("firebase-functions/v2/firestore").QueryDocumentSnapshot | undefined, {
    noticeId: string;
}>>;
