import { onSchedule } from 'firebase-functions/v2/scheduler';
import { Timestamp } from 'firebase-admin/firestore';
import { SEVEN_DAYS_MS } from '@bus-track/shared';
import { getDb } from './firebase.js';
export const CLEANUP_BATCH_SIZE = 450;
export const MAX_CLEANUP_BATCHES_PER_RUN = 100;
/**
 * Pure, testable 7-day GPS location retention cleanup handler.
 * Deletes `locations` documents where `expireAt <= nowMs` or `ts <= nowMs - 7 days`
 * in batches of at most 450 documents.
 */
export async function cleanupExpiredLocationsHandler(store, nowMs = Date.now(), batchSize = CLEANUP_BATCH_SIZE) {
    const effectiveBatchSize = Math.max(1, Math.min(batchSize, CLEANUP_BATCH_SIZE));
    const cutoffMs = nowMs - SEVEN_DAYS_MS;
    let deletedCount = 0;
    let batchesCommitted = 0;
    for (let i = 0; i < MAX_CLEANUP_BATCHES_PER_RUN; i += 1) {
        const expiredIds = await store.findExpiredLocationIds(nowMs, cutoffMs, effectiveBatchSize);
        if (expiredIds.length === 0) {
            break;
        }
        const chunk = expiredIds.slice(0, effectiveBatchSize);
        const removed = await store.deleteLocationBatch(chunk);
        deletedCount += removed;
        batchesCommitted += 1;
        if (chunk.length < effectiveBatchSize || removed === 0) {
            break;
        }
    }
    return {
        deletedCount,
        batchesCommitted,
        cutoffMs,
        executedAt: nowMs,
    };
}
/**
 * Production Firestore-backed CleanupStore adapter.
 * Supports both numeric epoch-ms and Firestore Timestamp fields for `expireAt` and `ts`.
 */
export function createFirestoreCleanupStore(db) {
    return {
        async findExpiredLocationIds(nowMs, cutoffMs, limit) {
            const collection = db.collection('locations');
            const nowTimestamp = Timestamp.fromMillis(nowMs);
            const cutoffTimestamp = Timestamp.fromMillis(cutoffMs);
            const [byExpireMs, byExpireTs, byTsMs, byTsTimestamp,] = await Promise.all([
                collection.where('expireAt', '<=', nowMs).limit(limit).get(),
                collection.where('expireAt', '<=', nowTimestamp).limit(limit).get(),
                collection.where('ts', '<=', cutoffMs).limit(limit).get(),
                collection.where('ts', '<=', cutoffTimestamp).limit(limit).get(),
            ]);
            const uniqueIds = new Set();
            for (const snap of [byExpireMs, byExpireTs, byTsMs, byTsTimestamp]) {
                for (const doc of snap.docs) {
                    uniqueIds.add(doc.id);
                    if (uniqueIds.size >= limit) {
                        return Array.from(uniqueIds);
                    }
                }
            }
            return Array.from(uniqueIds);
        },
        async deleteLocationBatch(docIds) {
            if (docIds.length === 0) {
                return 0;
            }
            const batch = db.batch();
            const collection = db.collection('locations');
            for (const id of docIds) {
                batch.delete(collection.doc(id));
            }
            await batch.commit();
            return docIds.length;
        },
    };
}
/**
 * Scheduled Cloud Function: runs nightly at 02:00 IST to enforce the
 * 7-day privacy retention window on GPS location history.
 */
export const cleanupExpiredLocations = onSchedule({
    schedule: '0 2 * * *',
    timeZone: 'Asia/Kolkata',
}, async () => {
    const store = createFirestoreCleanupStore(getDb());
    await cleanupExpiredLocationsHandler(store, Date.now(), CLEANUP_BATCH_SIZE);
});
//# sourceMappingURL=cleanup.js.map