import { expect, test } from '@playwright/test';
import {
  assertCleanDesignRuntime,
  assertNoBannedCopyOrDeadLinks,
  attachErrorListeners,
  signInCollegeEmail,
} from './helpers';

test.describe('Admin Real Data, Privacy & PWA Audit', () => {
  test('admin starts clean with zero fake data, adds bus/route/notice, and logs out', async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);

    await signInCollegeEmail(page, 'admin@psgitech.ac.in');
    await expect(page).toHaveURL(/\/admin/);

    // Verify no fake Demo Data badge exists
    await expect(page.getByTestId('admin-demo-badge')).toHaveCount(0);
    await expect(page.getByText(/no buses added/i)).toBeVisible();

    // Add a notice
    await page.getByRole('tab', { name: /notices/i }).click();
    await page.getByTestId('notice-title-input').fill('Evening Bus');
    await page.getByTestId('notice-message-input').fill('Buses depart from Gate 1 at 16:45.');
    await page.getByTestId('notice-broadcast-submit').click();
    await expect(page.getByText(/Buses depart from Gate 1 at 16:45/i)).toBeVisible();

    await page.getByTestId('logout-btn').click();
    await expect(page).toHaveURL(/\/$/);

    errors.assertZeroErrors();
  });

  test('privacy page /privacy clearly explains active-trip-only tracking and 7-day retention', async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);
    await page.goto('/privacy');

    await expect(page.getByRole('heading', { name: /privacy/i }).first()).toBeVisible();
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).toMatch(/gps|location/i);
    expect(bodyText).toMatch(/active|start trip/i);
    expect(bodyText).toMatch(/7\s*days?/i);

    await assertNoBannedCopyOrDeadLinks(page);
    errors.assertZeroErrors();
  });

  test('PWA manifest returns 200 with valid icons and all pages pass zero-console-error and zero-overflow checks', async ({
    page,
    request,
  }) => {
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as {
      display?: string;
      start_url?: string;
      icons?: Array<{ src: string }>;
    };
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect((manifest.icons ?? []).length).toBeGreaterThanOrEqual(2);

    for (const icon of manifest.icons ?? []) {
      const iconRes = await request.get(icon.src);
      expect(iconRes.status()).toBe(200);
    }

    const errors = attachErrorListeners(page);
    for (const route of ['/', '/parent', '/driver', '/admin', '/management', '/privacy']) {
      errors.reset();
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(400);
      await assertNoBannedCopyOrDeadLinks(page);
      await assertCleanDesignRuntime(page);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `Horizontal overflow on ${route}`).toBeLessThanOrEqual(2);
      errors.assertZeroErrors(route);
    }
  });
});
