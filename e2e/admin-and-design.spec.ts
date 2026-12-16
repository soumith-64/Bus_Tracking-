import { expect, test } from '@playwright/test';
import {
  assertCleanDesignRuntime,
  assertNoBannedCopyOrDeadLinks,
  attachErrorListeners,
  firstVisible,
  signInDemoIfNeeded,
} from './helpers';

test.describe('Admin Dashboard, Privacy Policy & Runtime Design Audit', () => {
  test('admin views Demo Data badge, 3-bus fleet dashboard, broadcasts a notice, views On-Time % & Average Delay reports, and inspects routes/stops editor', async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);

    await page.goto('/admin');
    await signInDemoIfNeeded(page, 'admin');

    // "Demo Data" label clearly shown
    const demoBadge = await firstVisible([
      page.getByTestId('admin-demo-badge'),
      page.getByText(/demo data/i),
    ]);
    await expect(demoBadge).toBeVisible();

    // Live fleet dashboard with 3 buses
    const busCards = page.getByTestId('fleet-bus-card');
    if ((await busCards.count()) > 0) {
      await expect(busCards).toHaveCount(3);
    } else {
      // Fallback: assert all 3 seeded demo routes/buses are rendered
      await expect(page.locator('body')).toContainText(/OMR Express/i);
      const busMatches = await page
        .locator('body')
        .evaluate((el) => {
          const text = el.innerText;
          const matches = text.match(/bus\s*#?\d+|TN-\d{2}-[A-Z]{1,2}-\d{4}|Route\s*[1-3]/gi) || [];
          return new Set(matches.map((m) => m.toUpperCase())).size;
        });
      expect(busMatches, 'Expected at least 3 seeded buses in Admin fleet dashboard').toBeGreaterThanOrEqual(3);
    }

    // Broadcast a new notice
    const noticesTab = page
      .getByRole('tab', { name: /notices|broadcast/i })
      .or(page.getByRole('button', { name: /^notices$|^broadcasts?$/i }))
      .first();
    if (await noticesTab.isVisible().catch(() => false)) {
      await noticesTab.click();
    }

    const noticeTitleInput = page
      .getByTestId('notice-title-input')
      .or(page.getByLabel(/notice title|headline|subject/i))
      .first();
    if (await noticeTitleInput.isVisible().catch(() => false)) {
      await noticeTitleInput.fill('Rain Advisory');
    }

    const uniqueNotice = 'Heavy rain near Sholinganallur — expect 10 min delay';
    const noticeInput = await firstVisible([
      page.getByTestId('notice-message-input'),
      page.getByRole('textbox', { name: /notice message|message|announcement/i }),
      page.getByPlaceholder(/notice|message|announcement/i),
    ]);
    await noticeInput.fill(uniqueNotice);

    const broadcastBtn = await firstVisible([
      page.getByRole('button', { name: /broadcast|send notice|post notice|publish/i }),
      page.getByTestId('notice-broadcast-submit'),
    ]);
    await broadcastBtn.click();

    await expect(page.getByText(uniqueNotice).first()).toBeVisible({
      timeout: 5_000,
    });

    // View On-Time % and Average Delay reports
    const reportsTab = page
      .getByRole('tab', { name: /reports|analytics/i })
      .or(page.getByRole('button', { name: /^reports$|^analytics$/i }))
      .first();
    if (await reportsTab.isVisible().catch(() => false)) {
      await reportsTab.click();
    }

    await expect(page.getByText(/on[- ]?time/i).first()).toBeVisible();
    await expect(page.getByText(/\d+(?:\.\d+)?\s*%/).first()).toBeVisible();
    await expect(page.getByText(/average delay|avg\.?\s*delay/i).first()).toBeVisible();
    await expect(page.getByText(/\d+(?:\.\d+)?\s*min/i).first()).toBeVisible();

    // Inspect routes & stops editor
    const routesTab = page
      .getByRole('tab', { name: /routes|stops/i })
      .or(page.getByRole('button', { name: /^routes$|^routes & stops$/i }))
      .first();
    if (await routesTab.isVisible().catch(() => false)) {
      await routesTab.click();
    }

    const routesEditor = await firstVisible([
      page.getByTestId('admin-routes-editor'),
      page.getByRole('region', { name: /routes|stops/i }),
      page.getByText(/OMR.*Express/i),
    ]);
    await expect(routesEditor).toBeVisible();
    await expect(page.locator('body')).toContainText(/OMR.*Express/i);

    errors.assertZeroErrors();
  });

  test('privacy page /privacy clearly explains what is tracked, active trips only, and 7-day retention', async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);

    await page.goto('/privacy');

    await expect(
      page.getByRole('heading', { name: /privacy/i }).first(),
    ).toBeVisible();

    const bodyText = await page.locator('body').innerText();
    expect(bodyText).toMatch(/gps|location/i);
    expect(bodyText).toMatch(/active trips?|during.*trip/i);
    expect(bodyText).toMatch(/7\s*days?/i);

    await assertNoBannedCopyOrDeadLinks(page);
    errors.assertZeroErrors();
  });

  test('PWA manifest returns 200 with valid icons and all key routes pass runtime zero-console-error and zero-blue/purple design audit', async ({
    page,
    request,
  }) => {
    // 1. Verify PWA manifest & icons
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status(), 'Expected /manifest.webmanifest to return HTTP 200').toBe(200);
    const manifest = (await manifestRes.json()) as {
      name?: string;
      display?: string;
      start_url?: string;
      icons?: Array<{ src: string }>;
    };
    expect(manifest.name).toMatch(/Smart College Bus Tracking/i);
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(Array.isArray(manifest.icons) && manifest.icons.length >= 2).toBe(true);

    for (const icon of manifest.icons ?? []) {
      const iconRes = await request.get(icon.src);
      expect(iconRes.status(), `Expected PWA icon ${icon.src} to return HTTP 200`).toBe(200);
    }

    // 2. Runtime console-error, design-system hue/gradient/blur, and layout audit across all routes
    const routes = ['/', '/student', '/parent', '/driver', '/admin', '/privacy'];
    const errors = attachErrorListeners(page);

    for (const route of routes) {
      errors.reset();
      await page.goto(route, { waitUntil: 'networkidle' });

      await assertNoBannedCopyOrDeadLinks(page);
      await assertCleanDesignRuntime(page);

      // Verify no horizontal scroll overflow on mobile (390x844) or desktop (1440x900)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(
        overflow,
        `Horizontal overflow of ${overflow}px detected on ${route}`,
      ).toBeLessThanOrEqual(2);

      errors.assertZeroErrors(route);
    }
  });
});
