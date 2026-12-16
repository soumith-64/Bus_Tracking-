import { type Firestore } from 'firebase-admin/firestore';
export declare const CLEANUP_BATCH_SIZE = 450;
export declare const MAX_CLEANUP_BATCHES_PER_RUN = 100;
export interface CleanupStore {
    /**
     * Returns up to `limit` document IDs in `locations` where
     * `expireAt <= nowMs` OR `ts <= cutoffMs`.
     */
    findExpiredLocationIds(nowMs: number, cutoffMs: number, limit: number): Promise<string[]>;
    /**
     * Deletes the given document IDs in a single Firestore batch.
     */
    deleteLocationBatch(docIds: string[]): Promise<number>;
}
export interface CleanupResult {
    deletedCount: number;
    batchesCommitted: number;
    cutoffMs: number;
    executedAt: number;
}
/**
 * Pure, testable 7-day GPS location retention cleanup handler.
 * Deletes `locations` documents where `expireAt <= nowMs` or `ts <= nowMs - 7 days`
 * in batches of at most 450 documents.
 */
export declare function cleanupExpiredLocationsHandler(store: CleanupStore, nowMs?: number, batchSize?: number): Promise<CleanupResult>;
/**
 * Production Firestore-backed CleanupStore adapter.
 * Supports both numeric epoch-ms and Firestore Timestamp fields for `expireAt` and `ts`.
 */
export declare function createFirestoreCleanupStore(db: Firestore): CleanupStore;
/**
 * Scheduled Cloud Function: runs nightly at 02:00 IST to enforce the
 * 7-day privacy retention window on GPS location history.
 */
export declare const cleanupExpiredLocations: import("firebase-functions/v2/scheduler").ScheduleFunction;
