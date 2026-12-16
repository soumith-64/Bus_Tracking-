import { describe, expect, it } from 'vitest';
import {
  computeExponentialBackoffMs,
  DRIVER_GPS_THROTTLE_MS,
  OfflineGpsQueue,
  STATIONARY_AUTO_PAUSE_MS,
  StationaryThrottleTracker,
} from './offlineQueue';

describe('OfflineGpsQueue', () => {
  it('enqueues fixes in chronological order and flushes cleanly', async () => {
    const queue = new OfflineGpsQueue();
    await queue.init();
    await queue.clear();

    await queue.enqueue('trip-1', { lat: 12.91, lng: 80.22, speedKmh: 28, ts: 1000 });
    await queue.enqueue('trip-1', { lat: 12.92, lng: 80.23, speedKmh: 30, ts: 7000 });

    expect(await queue.count()).toBe(2);

    const delivered: number[] = [];
    const result = await queue.flush((item) => {
      delivered.push(item.fix.ts ?? 0);
      return true;
    });

    expect(result.flushedCount).toBe(2);
    expect(result.remainingCount).toBe(0);
    expect(result.nextRetryDelayMs).toBeNull();
    expect(delivered).toEqual([1000, 7000]);
    expect(await queue.count()).toBe(0);
  });

  it('preserves failed fixes and increases exponential backoff delay', async () => {
    const queue = new OfflineGpsQueue();
    await queue.init();
    await queue.clear();

    await queue.enqueue('trip-1', { lat: 12.91, lng: 80.22, speedKmh: 25, ts: 1000 });
    await queue.enqueue('trip-1', { lat: 12.92, lng: 80.23, speedKmh: 26, ts: 7000 });

    let call = 0;
    const first = await queue.flush(() => {
      call += 1;
      return call === 1; // First succeeds, second fails
    });

    expect(first.flushedCount).toBe(1);
    expect(first.remainingCount).toBe(1);
    expect(first.failedCount).toBe(1);
    expect(first.nextRetryDelayMs).toBe(1_000);

    const second = await queue.flush(() => false);
    expect(second.remainingCount).toBe(1);
    expect(second.nextRetryDelayMs).toBe(2_000);

    expect(computeExponentialBackoffMs(1)).toBe(1_000);
    expect(computeExponentialBackoffMs(2)).toBe(2_000);
    expect(computeExponentialBackoffMs(3)).toBe(4_000);
    expect(computeExponentialBackoffMs(10)).toBe(30_000);
  });
});

describe('StationaryThrottleTracker', () => {
  it('throttles updates to 6 seconds while moving', () => {
    const tracker = new StationaryThrottleTracker();
    const t0 = 1_700_000_000_000;

    expect(tracker.evaluate(28, t0).shouldSend).toBe(true);
    const tooSoon = tracker.evaluate(28, t0 + 3_000);
    expect(tooSoon.shouldSend).toBe(false);
    expect(tooSoon.reason).toBe('throttled');

    const ready = tracker.evaluate(28, t0 + DRIVER_GPS_THROTTLE_MS);
    expect(ready.shouldSend).toBe(true);
    expect(ready.reason).toBe('send');
  });

  it('auto-pauses when speed stays below 1.5 km/h for 45 seconds and resumes on movement', () => {
    const tracker = new StationaryThrottleTracker();
    const t0 = 1_700_000_000_000;

    // First stationary sample starts timer
    expect(tracker.evaluate(0.8, t0).isStationaryPaused).toBe(false);
    // Still below 45s -> not paused yet
    expect(tracker.evaluate(0.5, t0 + 20_000).isStationaryPaused).toBe(false);
    // At 45s -> auto-paused
    const paused = tracker.evaluate(0.2, t0 + STATIONARY_AUTO_PAUSE_MS);
    expect(paused.isStationaryPaused).toBe(true);
    expect(paused.shouldSend).toBe(false);
    expect(paused.reason).toBe('stationary_paused');

    // Bus starts moving again -> immediately resumes
    const resumed = tracker.evaluate(12, t0 + STATIONARY_AUTO_PAUSE_MS + 7_000);
    expect(resumed.isStationaryPaused).toBe(false);
    expect(resumed.shouldSend).toBe(true);
    expect(resumed.reason).toBe('send');
  });
});
