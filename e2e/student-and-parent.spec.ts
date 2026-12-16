import { expect, test } from '@playwright/test';
import {
  assertNoBannedCopyOrDeadLinks,
  attachErrorListeners,
  firstVisible,
  signInDemoIfNeeded,
} from './helpers';

test.describe('Landing, Student & Parent Journeys', () => {
  test('landing page loads with zero console errors, real copy, and compliant footer', async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);

    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: /Smart College Bus Tracking/i }).first(),
    ).toBeVisible();

    await assertNoBannedCopyOrDeadLinks(page);

    const footer = page.getByRole('contentinfo');
    await expect(footer).toBeVisible();
    await expect(footer).toContainText(/Team Winter Warriors/i);
    await expect(footer).toContainText(/college|institute|university|campus/i);
    await expect(footer).toContainText(/transport office|\+91|\b\d{4,}\b|@/i);

    const privacyLink = footer.getByRole('link', { name: /privacy/i });
    await expect(privacyLink).toBeVisible();
    await expect(privacyLink).toHaveAttribute('href', /\/privacy/);

    errors.assertZeroErrors();
  });

  test('student signs in with demo account, selects OMR Express & boarding stop, views live status/map/timeline/alerts, and generates 6-char Parent Invite Code', async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);

    await page.goto('/student');
    await signInDemoIfNeeded(page, 'student');

    // Select Route 1: OMR Express (supports <select> or clickable route buttons/tabs)
    const routeSelect = page
      .getByTestId('route-select')
      .or(page.getByRole('combobox', { name: /route/i }))
      .first();
    if (await routeSelect.isVisible().catch(() => false)) {
      const tag = await routeSelect.evaluate((el) => el.tagName.toLowerCase());
      if (tag === 'select') {
        const matchingOption = await routeSelect
          .locator('option')
          .evaluateAll((opts) => {
            const found = opts.find((o) => /OMR Express/i.test(o.textContent || ''));
            return found ? (found as HTMLOptionElement).value : null;
          });
        expect(matchingOption, 'Expected OMR Express option in route selector').toBeTruthy();
        if (matchingOption) {
          await routeSelect.selectOption(matchingOption);
        }
      } else {
        await routeSelect.click();
        await page.getByRole('option', { name: /OMR Express/i }).click();
      }
    } else {
      const omrButton = await firstVisible([
        page.getByRole('button', { name: /OMR Express/i }),
        page.getByRole('tab', { name: /OMR Express/i }),
        page.getByText(/OMR Express/i),
      ]);
      await omrButton.click();
    }

    // Select a boarding stop if a stop selector is present
    const stopSelect = page
      .getByLabel(/boarding stop|your stop|pickup stop/i)
      .or(page.getByTestId('stop-select'))
      .first();
    if (await stopSelect.isVisible().catch(() => false)) {
      const tag = await stopSelect.evaluate((el) => el.tagName.toLowerCase());
      if (tag === 'select') {
        const secondStopValue = await stopSelect
          .locator('option')
          .evaluateAll((opts) => {
            const valid = opts.filter((o) => (o as HTMLOptionElement).value !== '');
            const pick = valid[1] ?? valid[0];
            return pick ? (pick as HTMLOptionElement).value : null;
          });
        if (secondStopValue) {
          await stopSelect.selectOption(secondStopValue);
        }
      }
    }

    // Big Status Card with ETA in minutes
    const statusCard = await firstVisible([
      page.getByTestId('status-card'),
      page.getByRole('region', { name: /bus status|live status|status/i }),
    ]);
    await expect(statusCard).toBeVisible();
    await expect(statusCard).toContainText(/on time|delayed|approaching|arrived|breakdown|live/i);

    const etaElement = await firstVisible([
      page.getByTestId('eta-minutes'),
      statusCard.getByText(/\b\d+\s*min/i),
    ]);
    await expect(etaElement).toBeVisible();
    await expect(etaElement).toContainText(/\d+/);

    // Live map container
    const liveMap = await firstVisible([
      page.getByTestId('live-map'),
      page.getByRole('region', { name: /live.*map|route map|bus map/i }),
      page.locator('[aria-label*="map" i]'),
    ]);
    await expect(liveMap).toBeVisible();
    const mapBox = await liveMap.boundingBox();
    expect(mapBox && mapBox.width > 100 && mapBox.height > 100).toBeTruthy();

    // Stop timeline with "Your stop" marker
    const timeline = await firstVisible([
      page.getByTestId('stop-timeline'),
      page.getByRole('list', { name: /stops|timeline|route stops/i }),
    ]);
    await expect(timeline).toBeVisible();
    await expect(page.getByText(/your stop/i).first()).toBeVisible();

    // Alert toggles (switch or checkbox)
    const alertToggle = await firstVisible([
      page.getByRole('switch').first(),
      page.getByRole('checkbox').first(),
    ]);
    const initialChecked =
      (await alertToggle.getAttribute('aria-checked')) ??
      String(await alertToggle.isChecked().catch(() => false));
    await alertToggle.click();
    const updatedChecked =
      (await alertToggle.getAttribute('aria-checked')) ??
      String(await alertToggle.isChecked().catch(() => false));
    expect(updatedChecked).not.toBe(initialChecked);

    // Generate 6-character Parent Invite Code
    const generateCodeBtn = await firstVisible([
      page.getByRole('button', { name: /generate.*code|invite.*parent|parent.*code|new code/i }),
      page.getByTestId('generate-parent-code'),
    ]);
    await generateCodeBtn.click();

    const codeContainer = await firstVisible([
      page.getByTestId('parent-invite-code'),
      page.getByText(/\b[A-Z0-9]{6}\b/),
    ]);
    await expect(codeContainer).toBeVisible();
    const codeText = (await codeContainer.innerText()).trim();
    expect(codeText).toMatch(/\b[A-Z0-9]{6}\b/);

    errors.assertZeroErrors();
  });

  test('parent joins on /parent with demo invite code WW4829 without college email and sees status card, ETA, map, and Reached college toggle', async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);

    await page.goto('/parent');

    // No college email input should be required on the parent invite join flow
    const requiredEmailInputs = await page
      .locator('input[type="email"][required]')
      .count();
    expect(requiredEmailInputs).toBe(0);

    const codeInput = await firstVisible([
      page.getByLabel(/invite code|parent code|6-character code|code/i),
      page.getByTestId('parent-code-input'),
      page.getByPlaceholder(/WW4829|invite code|code/i),
    ]);
    await codeInput.fill('WW4829');

    const submitBtn = await firstVisible([
      page.getByRole('button', { name: /join|track|view bus|link|continue/i }),
      page.getByTestId('parent-join-submit'),
    ]);
    await submitBtn.click();

    // Child's Status Card & ETA
    const statusCard = await firstVisible(
      [
        page.getByTestId('status-card'),
        page.getByRole('region', { name: /bus status|live status|status/i }),
      ],
      10_000,
    );
    await expect(statusCard).toBeVisible();

    const etaElement = await firstVisible([
      page.getByTestId('eta-minutes'),
      statusCard.getByText(/\b\d+\s*min/i),
    ]);
    await expect(etaElement).toBeVisible();

    // Live map
    const liveMap = await firstVisible([
      page.getByTestId('live-map'),
      page.getByRole('region', { name: /live.*map|route map|bus map/i }),
      page.locator('[aria-label*="map" i]'),
    ]);
    await expect(liveMap).toBeVisible();

    // "Reached college" alert toggle
    const reachedCollegeToggle = await firstVisible([
      page.getByRole('switch', { name: /reached college/i }),
      page.getByRole('checkbox', { name: /reached college/i }),
      page.getByLabel(/reached college/i),
      page.getByTestId('parent-reached-college-toggle'),
    ]);
    await expect(reachedCollegeToggle).toBeVisible();
    await reachedCollegeToggle.click();

    errors.assertZeroErrors();
  });
});
