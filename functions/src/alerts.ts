import {
  onDocumentCreated,
  onDocumentUpdated,
} from 'firebase-functions/v2/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import type { Messaging } from 'firebase-admin/messaging';
import type {
  AlertType,
  Notice,
  NotificationLogEntry,
  NotificationPreferences,
  Trip,
  UserRole,
} from '@bus-track/shared';
import {
  getAdminMessaging,
  getDb,
  isAlreadyExistsError,
} from './firebase.js';

export const FCM_MULTICAST_LIMIT = 500;
export const DELAY_ALERT_THRESHOLD_MINUTES = 10;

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
  claimNotificationLog(
    idempotencyKey: string,
    entry: NotificationLogEntry
  ): Promise<boolean>;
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
export function buildAlertIdempotencyKey(payload: {
  type: AlertType;
  routeId: string;
  tripId?: string | null;
  stopId?: string | null;
  noticeId?: string | null;
}): string {
  const sanitize = (part: string): string =>
    part.replace(/[^a-zA-Z0-9_-]/g, '_');

  switch (payload.type) {
    case 'trip_started':
      return `trip_started__${sanitize(payload.tripId ?? payload.routeId)}`;
    case 'approaching_10m':
      return `approaching_10m__${sanitize(payload.tripId ?? payload.routeId)}__${sanitize(payload.stopId ?? 'any')}`;
    case 'delay_over_10m':
      return `delay_over_10m__${sanitize(payload.tripId ?? payload.routeId)}`;
    case 'route_change':
      return `route_change__${sanitize(payload.noticeId ?? payload.tripId ?? payload.routeId)}`;
    case 'reached_college':
      return `reached_college__${sanitize(payload.tripId ?? payload.routeId)}`;
  }
}

/**
 * Evaluates whether a recipient should receive an alert based on role, stop, and preferences.
 */
export function shouldNotifyRecipient(
  recipient: AlertRecipient,
  type: AlertType,
  stopId?: string | null
): boolean {
  if (recipient.role !== 'student' && recipient.role !== 'parent') {
    return false;
  }

  const prefs = recipient.notifications;
  if (prefs && prefs.enabled === false) {
    return false;
  }

  if (type === 'approaching_10m' && stopId) {
    if (recipient.stopId && recipient.stopId !== stopId) {
      return false;
    }
  }

  if (!prefs) {
    return true;
  }

  switch (type) {
    case 'trip_started':
      return prefs.tripStarted !== false;
    case 'approaching_10m':
      return prefs.approaching10m !== false;
    case 'delay_over_10m':
      return prefs.delayOver10m !== false;
    case 'route_change':
      return prefs.routeChange !== false;
    case 'reached_college':
      return prefs.reachedCollege !== false;
  }
}

/**
 * Pure, testable idempotent alert dispatcher supporting all 5 alert types.
 * Atomically records `notificationsLog/{idempotencyKey}` before sending FCM push notifications.
 */
export async function dispatchAlertIfNew(
  payload: AlertDispatchPayload,
  deps: AlertDispatchDeps
): Promise<DispatchAlertResult> {
  const nowMs = payload.nowMs ?? Date.now();
  const idempotencyKey =
    payload.idempotencyKey ??
    buildAlertIdempotencyKey({
      type: payload.type,
      routeId: payload.routeId,
      tripId: payload.tripId,
      stopId: payload.stopId,
      noticeId: payload.noticeId,
    });

  const logEntry: NotificationLogEntry = {
    id: idempotencyKey,
    type: payload.type,
    tripId: payload.tripId ?? null,
    routeId: payload.routeId,
    stopId: payload.stopId ?? null,
    recipientUid: null,
    title: payload.title,
    body: payload.body,
    sentAt: nowMs,
    read: false,
  };

  const claimed = await deps.store.claimNotificationLog(idempotencyKey, logEntry);
  if (!claimed) {
    return {
      dispatched: false,
      deduplicated: true,
      idempotencyKey,
      recipientCount: 0,
      tokenCount: 0,
      sentCount: 0,
      failedCount: 0,
      logEntry,
    };
  }

  const candidates = await deps.store.listSubscribedRecipients(payload.routeId);
  const eligible = candidates.filter((recipient) =>
    shouldNotifyRecipient(recipient, payload.type, payload.stopId)
  );

  const uniqueTokens = Array.from(
    new Set(
      eligible.flatMap((recipient) =>
        recipient.fcmTokens.filter(
          (token) => typeof token === 'string' && token.trim().length > 0
        )
      )
    )
  );

  let sentCount = 0;
  let failedCount = 0;

  if (uniqueTokens.length > 0) {
    const message: PushMessage = {
      title: payload.title,
      body: payload.body,
      data: {
        idempotencyKey,
        type: payload.type,
        routeId: payload.routeId,
        tripId: payload.tripId ?? '',
        stopId: payload.stopId ?? '',
      },
    };

    for (let i = 0; i < uniqueTokens.length; i += FCM_MULTICAST_LIMIT) {
      const chunk = uniqueTokens.slice(i, i + FCM_MULTICAST_LIMIT);
      const result = await deps.pushSender.sendMulticast(chunk, message);
      sentCount += result.successCount;
      failedCount += result.failureCount;
    }
  }

  return {
    dispatched: true,
    deduplicated: false,
    idempotencyKey,
    recipientCount: eligible.length,
    tokenCount: uniqueTokens.length,
    sentCount,
    failedCount,
    logEntry,
  };
}

/**
 * Evaluates a trip state transition and dispatches idempotent alerts for:
 * - trip_started
 * - delay_over_10m
 * - reached_college
 */
export async function handleTripUpdateForAlerts(
  tripId: string,
  before: Partial<Trip> | null,
  after: Partial<Trip> | null,
  deps: AlertDispatchDeps,
  nowMs = Date.now()
): Promise<DispatchAlertResult[]> {
  if (!after || !after.routeId) {
    return [];
  }

  const results: DispatchAlertResult[] = [];
  const routeId = after.routeId;

  // 1. Trip started transition
  const wasStarted =
    before?.status === 'active' ||
    before?.status === 'delayed' ||
    before?.status === 'paused' ||
    before?.status === 'arrived' ||
    before?.status === 'ended';

  if (!wasStarted && after.status === 'active') {
    results.push(
      await dispatchAlertIfNew(
        {
          type: 'trip_started',
          routeId,
          tripId,
          title: 'Bus trip started',
          body: `Your bus on route ${routeId} is now on the road.`,
          nowMs,
        },
        deps
      )
    );
  }

  // 2. Delay > 10 minutes (or >= 10 minutes) transition
  const prevDelay = before?.activeDelayMinutes ?? 0;
  const nextDelay = after.activeDelayMinutes ?? 0;
  if (nextDelay >= DELAY_ALERT_THRESHOLD_MINUTES && prevDelay < DELAY_ALERT_THRESHOLD_MINUTES) {
    const reasonText = after.activeDelayReason
      ? ` due to ${after.activeDelayReason}`
      : '';
    results.push(
      await dispatchAlertIfNew(
        {
          type: 'delay_over_10m',
          routeId,
          tripId,
          title: `Bus delayed by ${nextDelay} min`,
          body: `Route ${routeId} is delayed by ${nextDelay} minutes${reasonText}.`,
          nowMs,
        },
        deps
      )
    );
  }

  // 3. Reached college transition
  const wasArrived = before?.status === 'arrived' || before?.reachedCollege === true;
  const isArrived = after.status === 'arrived' || after.reachedCollege === true;
  if (!wasArrived && isArrived) {
    results.push(
      await dispatchAlertIfNew(
        {
          type: 'reached_college',
          routeId,
          tripId,
          title: 'Bus reached college',
          body: `Your bus on route ${routeId} has arrived safely at campus.`,
          nowMs,
        },
        deps
      )
    );
  }

  return results;
}

/**
 * Handles a newly created transport office notice and fans out a `route_change` alert.
 */
export async function handleNoticeCreatedForAlerts(
  noticeId: string,
  notice: Partial<Notice> & { body?: string },
  deps: AlertDispatchDeps,
  nowMs = Date.now()
): Promise<DispatchAlertResult | null> {
  const title = notice.title?.trim();
  const body = (notice.message ?? notice.body ?? '').trim();
  if (!title || !body) {
    return null;
  }

  const routeId = notice.routeId && notice.routeId.trim().length > 0
    ? notice.routeId
    : 'all';

  return dispatchAlertIfNew(
    {
      type: 'route_change',
      routeId,
      noticeId,
      title,
      body,
      nowMs,
    },
    deps
  );
}

/**
 * Production Firestore-backed AlertStore adapter.
 */
export function createFirestoreAlertStore(db: Firestore): AlertStore {
  return {
    async claimNotificationLog(
      idempotencyKey: string,
      entry: NotificationLogEntry
    ): Promise<boolean> {
      const ref = db.collection('notificationsLog').doc(idempotencyKey);
      try {
        await ref.create(entry);
        return true;
      } catch (error: unknown) {
        if (isAlreadyExistsError(error)) {
          return false;
        }
        throw error;
      }
    },

    async listSubscribedRecipients(routeId: string): Promise<AlertRecipient[]> {
      const usersRef = db.collection('users');
      const query =
        routeId === 'all'
          ? usersRef.where('role', 'in', ['student', 'parent'])
          : usersRef.where('routeId', '==', routeId);

      const snapshot = await query.get();
      const recipients: AlertRecipient[] = [];

      for (const doc of snapshot.docs) {
        const data = doc.data();
        const role = data.role;
        if (role !== 'student' && role !== 'parent') {
          continue;
        }

        const rawTokens = Array.isArray(data.fcmTokens) ? data.fcmTokens : [];
        const fcmTokens = rawTokens.filter(
          (item): item is string => typeof item === 'string' && item.length > 0
        );

        const rawNotifications =
          typeof data.notifications === 'object' && data.notifications !== null
            ? (data.notifications as Partial<NotificationPreferences>)
            : typeof data.alertPrefs === 'object' && data.alertPrefs !== null
              ? (data.alertPrefs as Partial<NotificationPreferences>)
              : null;

        recipients.push({
          uid: doc.id,
          role,
          routeId: typeof data.routeId === 'string' ? data.routeId : null,
          stopId: typeof data.stopId === 'string' ? data.stopId : null,
          fcmTokens,
          notifications: rawNotifications,
        });
      }

      return recipients;
    },
  };
}

/**
 * Production FCM PushSender adapter.
 */
export function createFcmPushSender(messaging: Messaging): PushSender {
  return {
    async sendMulticast(
      tokens: string[],
      message: PushMessage
    ): Promise<PushSendResult> {
      if (tokens.length === 0) {
        return { successCount: 0, failureCount: 0 };
      }

      const response = await messaging.sendEachForMulticast({
        tokens,
        notification: {
          title: message.title,
          body: message.body,
        },
        data: message.data,
        webpush: {
          notification: {
            title: message.title,
            body: message.body,
          },
        },
      });

      return {
        successCount: response.successCount,
        failureCount: response.failureCount,
      };
    },
  };
}

export function createDefaultAlertDeps(): AlertDispatchDeps {
  return {
    store: createFirestoreAlertStore(getDb()),
    pushSender: createFcmPushSender(getAdminMessaging()),
  };
}

/**
 * Firestore trigger: dispatches trip lifecycle & delay alerts on `trips/{tripId}` updates.
 */
export const onTripUpdated = onDocumentUpdated('trips/{tripId}', async (event) => {
  const tripId = event.params.tripId;
  const before = (event.data?.before.data() as Partial<Trip> | undefined) ?? null;
  const after = (event.data?.after.data() as Partial<Trip> | undefined) ?? null;
  await handleTripUpdateForAlerts(tripId, before, after, createDefaultAlertDeps());
});

/**
 * Firestore trigger: dispatches `route_change` alerts when admins post `notices/{noticeId}`.
 */
export const onNoticeCreated = onDocumentCreated('notices/{noticeId}', async (event) => {
  const noticeId = event.params.noticeId;
  const notice = event.data?.data() as (Partial<Notice> & { body?: string }) | undefined;
  if (!notice) {
    return;
  }
  await handleNoticeCreatedForAlerts(noticeId, notice, createDefaultAlertDeps());
});
