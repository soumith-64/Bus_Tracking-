import type { PushLocationInput } from '@bus-track/shared';

export const DRIVER_GPS_THROTTLE_MS = 6_000;
export const STATIONARY_SPEED_THRESHOLD_KMH = 1.5;
export const STATIONARY_AUTO_PAUSE_MS = 45_000;

const OFFLINE_QUEUE_DB_NAME = 'bus-track-driver-offline-db';
const OFFLINE_QUEUE_DB_VERSION = 1;
const OFFLINE_QUEUE_STORE_NAME = 'gps_fixes';
const OFFLINE_QUEUE_LS_KEY = 'bus-track-driver-offline-queue-v1';
const MAX_QUEUED_FIXES = 250;
const BACKOFF_BASE_MS = 1_000;
const BACKOFF_MAX_MS = 30_000;

export type QueueStorageBackend = 'indexeddb' | 'localstorage' | 'memory';

export interface QueuedGpsFix {
  id: string;
  tripId: string;
  fix: PushLocationInput;
  queuedAt: number;
  attempts: number;
}

export interface OfflineQueueFlushResult {
  flushedCount: number;
  remainingCount: number;
  failedCount: number;
  nextRetryDelayMs: number | null;
}

export interface OfflineQueueSnapshot {
  count: number;
  backend: QueueStorageBackend;
  flushing: boolean;
  retryAttempt: number;
  nextRetryAt: number | null;
  lastFlushedAt: number | null;
  lastFlushedCount: number;
}

export interface StationaryTrackerOptions {
  throttleMs?: number;
  stationarySpeedKmh?: number;
  stationaryPauseAfterMs?: number;
}

export interface StationaryEvaluation {
  shouldSend: boolean;
  isStationaryPaused: boolean;
  stationaryDurationMs: number;
  throttleRemainingMs: number;
  reason: 'send' | 'throttled' | 'stationary_paused';
}

export interface StationaryStatus {
  isStationaryPaused: boolean;
  stationaryDurationMs: number;
  throttleMs: number;
  stationarySpeedKmh: number;
  stationaryPauseAfterMs: number;
}

/**
 * Battery-friendly GPS throttle & stationary auto-pause detector.
 * Throttles location updates to every 5–10 s (default 6 s) and pauses
 * transmission automatically when speed stays below 1.5 km/h for 45 s.
 */
export class StationaryThrottleTracker {
  readonly throttleMs: number;
  readonly stationarySpeedKmh: number;
  readonly stationaryPauseAfterMs: number;

  private lastSentAt: number | null = null;
  private stationarySinceAt: number | null = null;
  private isStationaryPaused = false;

  constructor(options: StationaryTrackerOptions = {}) {
    this.throttleMs = options.throttleMs ?? DRIVER_GPS_THROTTLE_MS;
    this.stationarySpeedKmh =
      options.stationarySpeedKmh ?? STATIONARY_SPEED_THRESHOLD_KMH;
    this.stationaryPauseAfterMs =
      options.stationaryPauseAfterMs ?? STATIONARY_AUTO_PAUSE_MS;
  }

  evaluate(
    speedKmh: number,
    nowTs: number = Date.now(),
    options?: { force?: boolean }
  ): StationaryEvaluation {
    const safeSpeed = Number.isFinite(speedKmh) ? Math.max(0, speedKmh) : 0;
    let stationaryDurationMs = 0;

    if (safeSpeed < this.stationarySpeedKmh) {
      if (this.stationarySinceAt === null) {
        this.stationarySinceAt = nowTs;
      }
      stationaryDurationMs = Math.max(0, nowTs - this.stationarySinceAt);
      if (stationaryDurationMs >= this.stationaryPauseAfterMs) {
        this.isStationaryPaused = true;
        if (!options?.force) {
          return {
            shouldSend: false,
            isStationaryPaused: true,
            stationaryDurationMs,
            throttleRemainingMs: 0,
            reason: 'stationary_paused',
          };
        }
      }
    } else {
      this.stationarySinceAt = null;
      this.isStationaryPaused = false;
    }

    if (!options?.force && this.lastSentAt !== null) {
      const elapsed = Math.max(0, nowTs - this.lastSentAt);
      if (elapsed < this.throttleMs) {
        return {
          shouldSend: false,
          isStationaryPaused: this.isStationaryPaused,
          stationaryDurationMs,
          throttleRemainingMs: this.throttleMs - elapsed,
          reason: 'throttled',
        };
      }
    }

    this.lastSentAt = nowTs;
    return {
      shouldSend: true,
      isStationaryPaused: false,
      stationaryDurationMs,
      throttleRemainingMs: 0,
      reason: 'send',
    };
  }

  getStatus(nowTs: number = Date.now()): StationaryStatus {
    const stationaryDurationMs =
      this.stationarySinceAt === null
        ? 0
        : Math.max(0, nowTs - this.stationarySinceAt);
    return {
      isStationaryPaused: this.isStationaryPaused,
      stationaryDurationMs,
      throttleMs: this.throttleMs,
      stationarySpeedKmh: this.stationarySpeedKmh,
      stationaryPauseAfterMs: this.stationaryPauseAfterMs,
    };
  }

  reset(): void {
    this.lastSentAt = null;
    this.stationarySinceAt = null;
    this.isStationaryPaused = false;
  }
}

export function computeExponentialBackoffMs(attempt: number): number {
  const safeAttempt = Math.max(1, Math.floor(attempt));
  return Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (safeAttempt - 1));
}

function createFixId(): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `qfix-${Date.now().toString(36)}-${randomPart}`;
}

function hasLocalStorage(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.localStorage !== 'undefined'
    );
  } catch {
    return false;
  }
}

function hasIndexedDb(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.indexedDB !== 'undefined' &&
      window.indexedDB !== null
    );
  } catch {
    return false;
  }
}

function openQueueDatabase(): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (!hasIndexedDb()) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }

    const request = window.indexedDB.open(
      OFFLINE_QUEUE_DB_NAME,
      OFFLINE_QUEUE_DB_VERSION
    );

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(OFFLINE_QUEUE_STORE_NAME)) {
        const store = db.createObjectStore(OFFLINE_QUEUE_STORE_NAME, {
          keyPath: 'id',
        });
        store.createIndex('queuedAt', 'queuedAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

function isQueuedGpsFix(value: unknown): value is QueuedGpsFix {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<QueuedGpsFix>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.tripId === 'string' &&
    typeof candidate.queuedAt === 'number' &&
    typeof candidate.attempts === 'number' &&
    typeof candidate.fix === 'object' &&
    candidate.fix !== null &&
    typeof candidate.fix.lat === 'number' &&
    typeof candidate.fix.lng === 'number'
  );
}

export type OfflineQueueListener = (snapshot: OfflineQueueSnapshot) => void;

/**
 * Browser IndexedDB offline GPS queue with automatic localStorage & memory fallback
 * and exponential-backoff flush on reconnect.
 */
export class OfflineGpsQueue {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private backend: QueueStorageBackend = 'memory';
  private memoryStore: QueuedGpsFix[] = [];
  private listeners = new Set<OfflineQueueListener>();
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  private snapshot: OfflineQueueSnapshot = {
    count: 0,
    backend: 'memory',
    flushing: false,
    retryAttempt: 0,
    nextRetryAt: null,
    lastFlushedAt: null,
    lastFlushedCount: 0,
  };

  async init(): Promise<OfflineQueueSnapshot> {
    await this.ensureBackend();
    const items = await this.readAllRaw();
    this.updateSnapshot({
      count: items.length,
      backend: this.backend,
    });
    return this.snapshot;
  }

  getSnapshot(): OfflineQueueSnapshot {
    return this.snapshot;
  }

  subscribe(listener: OfflineQueueListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async enqueue(tripId: string, fix: PushLocationInput): Promise<QueuedGpsFix> {
    await this.ensureBackend();
    const entry: QueuedGpsFix = {
      id: createFixId(),
      tripId,
      fix: {
        ...fix,
        ts: fix.ts ?? Date.now(),
      },
      queuedAt: Date.now(),
      attempts: 0,
    };

    const existing = await this.readAllRaw();
    const trimmed =
      existing.length >= MAX_QUEUED_FIXES
        ? existing.slice(existing.length - (MAX_QUEUED_FIXES - 1))
        : existing;

    await this.writeAllRaw([...trimmed, entry]);
    this.updateSnapshot({ count: trimmed.length + 1 });
    return entry;
  }

  async peekAll(): Promise<QueuedGpsFix[]> {
    await this.ensureBackend();
    const items = await this.readAllRaw();
    items.sort((a, b) => a.queuedAt - b.queuedAt);
    return items;
  }

  async count(): Promise<number> {
    const items = await this.peekAll();
    this.updateSnapshot({ count: items.length });
    return items.length;
  }

  async clear(): Promise<void> {
    this.cancelScheduledFlush();
    await this.ensureBackend();
    await this.writeAllRaw([]);
    this.updateSnapshot({
      count: 0,
      retryAttempt: 0,
      nextRetryAt: null,
    });
  }

  async flush(
    sender: (item: QueuedGpsFix) => Promise<boolean> | boolean
  ): Promise<OfflineQueueFlushResult> {
    if (this.snapshot.flushing) {
      return {
        flushedCount: 0,
        remainingCount: this.snapshot.count,
        failedCount: 0,
        nextRetryDelayMs: null,
      };
    }

    this.cancelScheduledFlush();
    await this.ensureBackend();

    const items = await this.peekAll();
    if (items.length === 0) {
      this.updateSnapshot({
        count: 0,
        flushing: false,
        retryAttempt: 0,
        nextRetryAt: null,
      });
      return {
        flushedCount: 0,
        remainingCount: 0,
        failedCount: 0,
        nextRetryDelayMs: null,
      };
    }

    this.updateSnapshot({ flushing: true });

    const remaining: QueuedGpsFix[] = [];
    let flushedCount = 0;
    let failedCount = 0;
    let encounteredFailure = false;

    for (const item of items) {
      if (encounteredFailure) {
        remaining.push(item);
        continue;
      }

      try {
        const sent = await sender(item);
        if (sent) {
          flushedCount += 1;
        } else {
          encounteredFailure = true;
          failedCount += 1;
          remaining.push({ ...item, attempts: item.attempts + 1 });
        }
      } catch {
        encounteredFailure = true;
        failedCount += 1;
        remaining.push({ ...item, attempts: item.attempts + 1 });
      }
    }

    await this.writeAllRaw(remaining);

    const nowTs = Date.now();
    if (remaining.length === 0) {
      this.updateSnapshot({
        count: 0,
        flushing: false,
        retryAttempt: 0,
        nextRetryAt: null,
        lastFlushedAt: flushedCount > 0 ? nowTs : this.snapshot.lastFlushedAt,
        lastFlushedCount:
          flushedCount > 0 ? flushedCount : this.snapshot.lastFlushedCount,
      });
      return {
        flushedCount,
        remainingCount: 0,
        failedCount: 0,
        nextRetryDelayMs: null,
      };
    }

    const nextAttempt = this.snapshot.retryAttempt + 1;
    const nextRetryDelayMs = computeExponentialBackoffMs(nextAttempt);
    this.updateSnapshot({
      count: remaining.length,
      flushing: false,
      retryAttempt: nextAttempt,
      nextRetryAt: nowTs + nextRetryDelayMs,
      lastFlushedAt: flushedCount > 0 ? nowTs : this.snapshot.lastFlushedAt,
      lastFlushedCount:
        flushedCount > 0 ? flushedCount : this.snapshot.lastFlushedCount,
    });

    return {
      flushedCount,
      remainingCount: remaining.length,
      failedCount,
      nextRetryDelayMs,
    };
  }

  flushWithBackoff(
    sender: (item: QueuedGpsFix) => Promise<boolean> | boolean,
    canFlush?: () => boolean
  ): Promise<OfflineQueueFlushResult> {
    const attemptFlush = async (): Promise<OfflineQueueFlushResult> => {
      if (canFlush && !canFlush()) {
        const count = await this.count();
        return {
          flushedCount: 0,
          remainingCount: count,
          failedCount: 0,
          nextRetryDelayMs: null,
        };
      }

      const result = await this.flush(sender);
      if (result.remainingCount > 0 && result.nextRetryDelayMs !== null) {
        this.cancelScheduledFlush();
        this.retryTimer = setTimeout(() => {
          this.retryTimer = null;
          void attemptFlush();
        }, result.nextRetryDelayMs);
      }
      return result;
    };

    return attemptFlush();
  }

  attachReconnectFlush(
    sender: (item: QueuedGpsFix) => Promise<boolean> | boolean,
    canFlush?: () => boolean
  ): () => void {
    if (typeof window === 'undefined') {
      return () => undefined;
    }

    const handleOnline = () => {
      void this.flushWithBackoff(sender, canFlush);
    };

    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
      this.cancelScheduledFlush();
    };
  }

  cancelScheduledFlush(): void {
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  destroy(): void {
    this.cancelScheduledFlush();
    this.listeners.clear();
  }

  private updateSnapshot(partial: Partial<OfflineQueueSnapshot>): void {
    this.snapshot = {
      ...this.snapshot,
      ...partial,
    };
    const next = this.snapshot;
    this.listeners.forEach((listener) => {
      listener(next);
    });
  }

  private async ensureBackend(): Promise<void> {
    if (this.backend === 'indexeddb' && this.dbPromise) {
      return;
    }

    if (hasIndexedDb()) {
      try {
        if (!this.dbPromise) {
          this.dbPromise = openQueueDatabase();
        }
        await this.dbPromise;
        this.backend = 'indexeddb';
        this.updateSnapshot({ backend: 'indexeddb' });
        return;
      } catch {
        this.dbPromise = null;
      }
    }

    if (hasLocalStorage()) {
      this.backend = 'localstorage';
      this.updateSnapshot({ backend: 'localstorage' });
      return;
    }

    this.backend = 'memory';
    this.updateSnapshot({ backend: 'memory' });
  }

  private async readAllRaw(): Promise<QueuedGpsFix[]> {
    if (this.backend === 'indexeddb' && this.dbPromise) {
      try {
        const db = await this.dbPromise;
        return await new Promise<QueuedGpsFix[]>((resolve, reject) => {
          const tx = db.transaction(OFFLINE_QUEUE_STORE_NAME, 'readonly');
          const store = tx.objectStore(OFFLINE_QUEUE_STORE_NAME);
          const req = store.getAll();
          req.onsuccess = () => {
            const rawList = Array.isArray(req.result) ? req.result : [];
            resolve(rawList.filter(isQueuedGpsFix));
          };
          req.onerror = () =>
            reject(req.error ?? new Error('IndexedDB read failed'));
        });
      } catch {
        this.backend = hasLocalStorage() ? 'localstorage' : 'memory';
      }
    }

    if (this.backend === 'localstorage' && hasLocalStorage()) {
      try {
        const raw = window.localStorage.getItem(OFFLINE_QUEUE_LS_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw) as unknown;
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(isQueuedGpsFix);
      } catch {
        return [];
      }
    }

    return [...this.memoryStore];
  }

  private async writeAllRaw(items: QueuedGpsFix[]): Promise<void> {
    if (this.backend === 'indexeddb' && this.dbPromise) {
      try {
        const db = await this.dbPromise;
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(OFFLINE_QUEUE_STORE_NAME, 'readwrite');
          const store = tx.objectStore(OFFLINE_QUEUE_STORE_NAME);
          store.clear();
          for (const item of items) {
            store.put(item);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () =>
            reject(tx.error ?? new Error('IndexedDB write failed'));
        });
        return;
      } catch {
        this.backend = hasLocalStorage() ? 'localstorage' : 'memory';
      }
    }

    if (this.backend === 'localstorage' && hasLocalStorage()) {
      try {
        window.localStorage.setItem(OFFLINE_QUEUE_LS_KEY, JSON.stringify(items));
        return;
      } catch {
        this.backend = 'memory';
      }
    }

    this.memoryStore = [...items];
  }
}

let singletonQueue: OfflineGpsQueue | null = null;

export function getOfflineGpsQueue(): OfflineGpsQueue {
  if (!singletonQueue) {
    singletonQueue = new OfflineGpsQueue();
  }
  return singletonQueue;
}
