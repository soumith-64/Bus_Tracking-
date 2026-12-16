import { onDocumentCreated, onDocumentUpdated, } from 'firebase-functions/v2/firestore';
import { getAdminMessaging, getDb, isAlreadyExistsError, } from './firebase.js';
export const FCM_MULTICAST_LIMIT = 500;
export const DELAY_ALERT_THRESHOLD_MINUTES = 10;
/**
 * Generates a deterministic, Firestore-safe idempotency key for `notificationsLog/{key}`.
 */
export function buildAlertIdempotencyKey(payload) {
    const sanitize = (part) => part.replace(/[^a-zA-Z0-9_-]/g, '_');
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
export function shouldNotifyRecipient(recipient, type, stopId) {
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
export async function dispatchAlertIfNew(payload, deps) {
    const nowMs = payload.nowMs ?? Date.now();
    const idempotencyKey = payload.idempotencyKey ??
        buildAlertIdempotencyKey({
            type: payload.type,
            routeId: payload.routeId,
            tripId: payload.tripId,
            stopId: payload.stopId,
            noticeId: payload.noticeId,
        });
    const logEntry = {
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
    const eligible = candidates.filter((recipient) => shouldNotifyRecipient(recipient, payload.type, payload.stopId));
    const uniqueTokens = Array.from(new Set(eligible.flatMap((recipient) => recipient.fcmTokens.filter((token) => typeof token === 'string' && token.trim().length > 0))));
    let sentCount = 0;
    let failedCount = 0;
    if (uniqueTokens.length > 0) {
        const message = {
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
export async function handleTripUpdateForAlerts(tripId, before, after, deps, nowMs = Date.now()) {
    if (!after || !after.routeId) {
        return [];
    }
    const results = [];
    const routeId = after.routeId;
    // 1. Trip started transition
    const wasStarted = before?.status === 'active' ||
        before?.status === 'delayed' ||
        before?.status === 'paused' ||
        before?.status === 'arrived' ||
        before?.status === 'ended';
    if (!wasStarted && after.status === 'active') {
        results.push(await dispatchAlertIfNew({
            type: 'trip_started',
            routeId,
            tripId,
            title: 'Bus trip started',
            body: `Your bus on route ${routeId} is now on the road.`,
            nowMs,
        }, deps));
    }
    // 2. Delay > 10 minutes (or >= 10 minutes) transition
    const prevDelay = before?.activeDelayMinutes ?? 0;
    const nextDelay = after.activeDelayMinutes ?? 0;
    if (nextDelay >= DELAY_ALERT_THRESHOLD_MINUTES && prevDelay < DELAY_ALERT_THRESHOLD_MINUTES) {
        const reasonText = after.activeDelayReason
            ? ` due to ${after.activeDelayReason}`
            : '';
        results.push(await dispatchAlertIfNew({
            type: 'delay_over_10m',
            routeId,
            tripId,
            title: `Bus delayed by ${nextDelay} min`,
            body: `Route ${routeId} is delayed by ${nextDelay} minutes${reasonText}.`,
            nowMs,
        }, deps));
    }
    // 3. Reached college transition
    const wasArrived = before?.status === 'arrived' || before?.reachedCollege === true;
    const isArrived = after.status === 'arrived' || after.reachedCollege === true;
    if (!wasArrived && isArrived) {
        results.push(await dispatchAlertIfNew({
            type: 'reached_college',
            routeId,
            tripId,
            title: 'Bus reached college',
            body: `Your bus on route ${routeId} has arrived safely at campus.`,
            nowMs,
        }, deps));
    }
    return results;
}
/**
 * Handles a newly created transport office notice and fans out a `route_change` alert.
 */
export async function handleNoticeCreatedForAlerts(noticeId, notice, deps, nowMs = Date.now()) {
    const title = notice.title?.trim();
    const body = (notice.message ?? notice.body ?? '').trim();
    if (!title || !body) {
        return null;
    }
    const routeId = notice.routeId && notice.routeId.trim().length > 0
        ? notice.routeId
        : 'all';
    return dispatchAlertIfNew({
        type: 'route_change',
        routeId,
        noticeId,
        title,
        body,
        nowMs,
    }, deps);
}
/**
 * Production Firestore-backed AlertStore adapter.
 */
export function createFirestoreAlertStore(db) {
    return {
        async claimNotificationLog(idempotencyKey, entry) {
            const ref = db.collection('notificationsLog').doc(idempotencyKey);
            try {
                await ref.create(entry);
                return true;
            }
            catch (error) {
                if (isAlreadyExistsError(error)) {
                    return false;
                }
                throw error;
            }
        },
        async listSubscribedRecipients(routeId) {
            const usersRef = db.collection('users');
            const query = routeId === 'all'
                ? usersRef.where('role', 'in', ['student', 'parent'])
                : usersRef.where('routeId', '==', routeId);
            const snapshot = await query.get();
            const recipients = [];
            for (const doc of snapshot.docs) {
                const data = doc.data();
                const role = data.role;
                if (role !== 'student' && role !== 'parent') {
                    continue;
                }
                const rawTokens = Array.isArray(data.fcmTokens) ? data.fcmTokens : [];
                const fcmTokens = rawTokens.filter((item) => typeof item === 'string' && item.length > 0);
                const rawNotifications = typeof data.notifications === 'object' && data.notifications !== null
                    ? data.notifications
                    : typeof data.alertPrefs === 'object' && data.alertPrefs !== null
                        ? data.alertPrefs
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
export function createFcmPushSender(messaging) {
    return {
        async sendMulticast(tokens, message) {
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
export function createDefaultAlertDeps() {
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
    const before = event.data?.before.data() ?? null;
    const after = event.data?.after.data() ?? null;
    await handleTripUpdateForAlerts(tripId, before, after, createDefaultAlertDeps());
});
/**
 * Firestore trigger: dispatches `route_change` alerts when admins post `notices/{noticeId}`.
 */
export const onNoticeCreated = onDocumentCreated('notices/{noticeId}', async (event) => {
    const noticeId = event.params.noticeId;
    const notice = event.data?.data();
    if (!notice) {
        return;
    }
    await handleNoticeCreatedForAlerts(noticeId, notice, createDefaultAlertDeps());
});
//# sourceMappingURL=alerts.js.map