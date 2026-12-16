import { expect, type Page, test } from '@playwright/test';
import {
  attachErrorListeners,
  firstVisible,
  setupRealFleetViaAdmin,
  signInCollegeEmail,
} from './helpers';

async function readTelemetrySnapshot(page: Page): Promise<string> {
  return page.evaluate(() => {
    const mapEl = document.querySelector('[data-testid="live-map"]');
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
    if (updatedEl) parts.push((updatedEl.textContent || '').trim());
    if (etaEl) parts.push((etaEl.textContent || '').trim());
    return parts.filter(Boolean).join('|');
  });
}

test.describe('Driver Console & Live Cross-Tab Sync', () => {
  test('driver starts trip, reports Traffic delay syncing to allotted Student tab within 10s, ends trip shutting off GPS, and logs out', async ({
    context,
  }) => {
    const setupPage = await context.newPage();
    await setupRealFleetViaAdmin(setupPage, { studentEmail: '26z336@psgitech.ac.in' });
    await setupPage.getByTestId('logout-btn').click();
    await expect(setupPage).toHaveURL(/\/$/);
    await setupPage.close();

    const driverPage = await context.newPage();
    const driverErrors = attachErrorListeners(driverPage);

    await signInCollegeEmail(driverPage, 'driver1@psgitech.ac.in', false);
    await expect(driverPage).toHaveURL(/\/driver/);

    const gpsIndicator = driverPage.getByTestId('driver-gps-indicator');
    await expect(gpsIndicator).toBeVisible();

    const startTripBtn = driverPage.getByTestId('driver-start-trip');
    await expect(startTripBtn).toBeVisible();
    const startBox = await startTripBtn.boundingBox();
    expect(startBox && startBox.height >= 48).toBeTruthy();

    await startTripBtn.click();

    await expect(gpsIndicator).toContainText(/active/i, { timeout: 5_000 });

    const reportDelayBtn = driverPage.getByTestId('driver-report-delay');
    const endTripBtn = driverPage.getByTestId('driver-end-trip');
    await reportDelayBtn.click();
    await driverPage.getByTestId('delay-reason-traffic').click();
    await driverPage.getByTestId('driver-confirm-delay').click();

    // Open allotted student in second tab
    const studentPage = await context.newPage();
    const studentErrors = attachErrorListeners(studentPage);
    await signInCollegeEmail(studentPage, '26z336@psgitech.ac.in', false);
    await expect(studentPage).toHaveURL(/\/student/);

    const delayBanner = await firstVisible(
      [
        studentPage.getByTestId('delay-banner'),
        studentPage.getByRole('alert').filter({ hasText: /traffic|delay/i }),
      ],
      10_000,
    );
    await expect(delayBanner).toContainText(/traffic/i, { timeout: 10_000 });

    const initialSnapshot = await readTelemetrySnapshot(studentPage);
    const advanceGpsBtn = driverPage.getByTestId('driver-advance-gps');
    if (await advanceGpsBtn.isVisible().catch(() => false)) {
      await advanceGpsBtn.click();
    }

    await expect
      .poll(async () => {
        const current = await readTelemetrySnapshot(studentPage);
        return current !== '' && current !== initialSnapshot;
      }, { timeout: 10_000, intervals: [500, 1000] })
      .toBe(true);

    // End trip -> GPS sharing turns OFF immediately
    await driverPage.bringToFront();
    await endTripBtn.click();
    await expect(gpsIndicator).toContainText(/off|stopped|not tracked/i, {
      timeout: 3_000,
    });

    // Logout works
    await driverPage.getByTestId('logout-btn').click();
    await expect(driverPage).toHaveURL(/\/$/);

    driverErrors.assertZeroErrors();
    studentErrors.assertZeroErrors();
    await studentPage.close();
    await driverPage.close();
  });
});
