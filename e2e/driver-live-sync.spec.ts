import { expect, type Page, test } from '@playwright/test';
import {
  attachErrorListeners,
  firstVisible,
  signInDemoIfNeeded,
} from './helpers';

async function readTelemetrySnapshot(page: Page): Promise<string> {
  return page.evaluate(() => {
    const mapEl = document.querySelector('[data-testid="live-map"]');
    const markerEl = document.querySelector('[data-testid="bus-marker"]');
    const updatedEl = document.querySelector('[data-testid="last-updated"]');
    const etaEl = document.querySelector('[data-testid="eta-minutes"]');

    const parts: string[] = [];
    if (mapEl) {
      parts.push(
        mapEl.getAttribute('data-bus-lat') || '',
        mapEl.getAttribute('data-bus-lng') || '',
        mapEl.getAttribute('data-step-index') || '',
      );
    }
    if (markerEl) {
      const rect = markerEl.getBoundingClientRect();
      parts.push(
        markerEl.getAttribute('data-lat') || '',
        markerEl.getAttribute('data-lng') || '',
        markerEl.getAttribute('style') || '',
        markerEl.getAttribute('transform') || '',
        `${Math.round(rect.x)},${Math.round(rect.y)}`,
      );
    }
    if (updatedEl) {
      parts.push((updatedEl.textContent || '').trim());
    }
    if (etaEl) {
      parts.push((etaEl.textContent || '').trim());
    }
    return parts.filter(Boolean).join('|');
  });
}

test.describe('Driver Console & Live Cross-Tab Sync', () => {
  test('driver sees oversized controls & GPS privacy indicator, reports Traffic delay that syncs to Student tab within 10s, and ending trip stops GPS sharing immediately', async ({
    context,
  }) => {
    const driverPage = await context.newPage();
    const driverErrors = attachErrorListeners(driverPage);

    await driverPage.goto('/driver');
    await signInDemoIfNeeded(driverPage, 'driver');

    // Visible GPS privacy indicator before trip starts
    const gpsIndicator = await firstVisible([
      driverPage.getByTestId('driver-gps-indicator'),
      driverPage.getByRole('status').filter({ hasText: /gps|location/i }),
      driverPage.getByText(/location sharing|gps sharing|gps:/i),
    ]);
    await expect(gpsIndicator).toBeVisible();

    // Start Trip button (oversized touch target >= 48px)
    const startTripBtn = await firstVisible([
      driverPage.getByRole('button', { name: /start trip/i }),
      driverPage.getByTestId('driver-start-trip'),
    ]);
    await expect(startTripBtn).toBeVisible();
    const startBox = await startTripBtn.boundingBox();
    expect(
      startBox && startBox.height >= 48,
      `Start Trip button should be oversized (>=48px tall), got ${startBox?.height}`,
    ).toBeTruthy();

    // Start the trip
    await startTripBtn.click();

    // GPS privacy indicator turns ON visibly
    await expect(gpsIndicator).toContainText(
      /sharing.*active|live gps|location.*on|sharing location|broadcasting|active/i,
      { timeout: 5_000 },
    );

    // Pause, Report Delay, and End Trip controls are visible and oversized
    const pauseBtn = await firstVisible([
      driverPage.getByRole('button', { name: /pause/i }),
      driverPage.getByTestId('driver-pause-trip'),
    ]);
    const reportDelayBtn = await firstVisible([
      driverPage.getByRole('button', { name: /report delay|delay/i }),
      driverPage.getByTestId('driver-report-delay'),
    ]);
    const endTripBtn = await firstVisible([
      driverPage.getByRole('button', { name: /end trip/i }),
      driverPage.getByTestId('driver-end-trip'),
    ]);

    await expect(pauseBtn).toBeVisible();
    await expect(reportDelayBtn).toBeVisible();
    await expect(endTripBtn).toBeVisible();

    for (const [label, btn] of [
      ['Pause', pauseBtn],
      ['Report Delay', reportDelayBtn],
      ['End Trip', endTripBtn],
    ] as const) {
      const box = await btn.boundingBox();
      expect(
        box && box.height >= 44,
        `${label} button should be an oversized touch target (>=44px tall), got ${box?.height}`,
      ).toBeTruthy();
    }

    // Report a "Traffic" delay
    await reportDelayBtn.click();
    const trafficOption = driverPage
      .getByRole('button', { name: /traffic/i })
      .or(driverPage.getByTestId('delay-reason-traffic'))
      .first();
    if (await trafficOption.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await trafficOption.click();
    } else {
      const reasonSelect = driverPage.getByLabel(/reason|delay/i).first();
      if (await reasonSelect.isVisible().catch(() => false)) {
        await reasonSelect.selectOption({ label: 'Traffic' });
      }
    }

    // Submit/confirm delay modal if a confirm button is shown
    const confirmDelayBtn = driverPage
      .getByRole('button', { name: /confirm delay|send delay|broadcast delay|submit/i })
      .or(driverPage.getByTestId('driver-confirm-delay'))
      .first();
    if (await confirmDelayBtn.isVisible({ timeout: 1_500 }).catch(() => false)) {
      await confirmDelayBtn.click();
    }

    // Open Student view in a second tab within the same BrowserContext
    const studentPage = await context.newPage();
    const studentErrors = attachErrorListeners(studentPage);

    await studentPage.goto('/student');
    await signInDemoIfNeeded(studentPage, 'student');

    // Verify delay banner / Traffic status syncs within 10s
    const delayBanner = await firstVisible(
      [
        studentPage.getByTestId('delay-banner'),
        studentPage.getByRole('alert').filter({ hasText: /traffic|delay/i }),
        studentPage.getByText(/traffic|delayed/i),
      ],
      10_000,
    );
    await expect(delayBanner).toBeVisible({ timeout: 10_000 });
    await expect(studentPage.locator('body')).toContainText(/traffic/i, {
      timeout: 10_000,
    });

    // Verify live movement syncs within 10s
    const initialSnapshot = await readTelemetrySnapshot(studentPage);

    // If driver console exposes a manual GPS step / simulate button, advance it twice
    const advanceGpsBtn = driverPage
      .getByTestId('driver-advance-gps')
      .or(driverPage.getByRole('button', { name: /advance.*gps|simulate.*move|next.*gps|move bus/i }))
      .first();
    if (await advanceGpsBtn.isVisible().catch(() => false)) {
      await advanceGpsBtn.click();
      await driverPage.waitForTimeout(300);
      await advanceGpsBtn.click();
    }

    await expect
      .poll(
        async () => {
          const current = await readTelemetrySnapshot(studentPage);
          return current !== '' && current !== initialSnapshot;
        },
        {
          message:
            'Expected live bus movement / telemetry update to sync to Student tab within 10s',
          timeout: 10_000,
          intervals: [500, 1000],
        },
      )
      .toBe(true);

    // Driver ends trip -> GPS sharing indicator turns OFF immediately
    await driverPage.bringToFront();
    await endTripBtn.click();

    const confirmEndBtn = driverPage
      .getByRole('button', { name: /confirm.*end|yes.*end|stop sharing/i })
      .first();
    if (await confirmEndBtn.isVisible({ timeout: 1_500 }).catch(() => false)) {
      await confirmEndBtn.click();
    }

    await expect(gpsIndicator).toContainText(
      /off|stopped|not sharing|inactive|ended/i,
      { timeout: 3_000 },
    );

    driverErrors.assertZeroErrors();
    studentErrors.assertZeroErrors();
    await studentPage.close();
    await driverPage.close();
  });
});
