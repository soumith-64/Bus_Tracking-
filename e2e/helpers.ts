import { expect, type Locator, type Page } from '@playwright/test';

export interface ErrorCollector {
  consoleErrors: string[];
  pageErrors: string[];
  reset: () => void;
  assertZeroErrors: (contextLabel?: string) => void;
}

export function attachErrorListeners(page: Page): ErrorCollector {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (
        text.includes('ERR_NETWORK_IO_SUSPENDED') ||
        text.includes('ERR_INTERNET_DISCONNECTED') ||
        text.includes('ERR_NETWORK_CHANGED')
      ) {
        return;
      }
      consoleErrors.push(text);
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err.message || String(err));
  });

  return {
    consoleErrors,
    pageErrors,
    reset() {
      consoleErrors.length = 0;
      pageErrors.length = 0;
    },
    assertZeroErrors(contextLabel?: string) {
      const suffix = contextLabel ? ` on ${contextLabel}` : '';
      expect(
        consoleErrors,
        `Expected zero console errors${suffix}, found:\n${consoleErrors.join('\n')}`,
      ).toEqual([]);
      expect(
        pageErrors,
        `Expected zero uncaught page errors${suffix}, found:\n${pageErrors.join('\n')}`,
      ).toEqual([]);
    },
  };
}

export async function firstVisible(
  candidates: Locator[],
  timeout = 5_000,
): Promise<Locator> {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const locator of candidates) {
      try {
        const first = locator.first();
        if (await first.isVisible()) {
          return first;
        }
      } catch {
        // Ignore transient detachment while DOM hydrates
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const primary = candidates[0];
  if (!primary) {
    throw new Error('firstVisible requires at least one candidate locator');
  }
  await expect(primary.first()).toBeVisible({ timeout: 1_000 });
  return primary.first();
}

export async function signInCollegeEmail(
  page: Page,
  email: string,
  rememberMe = true,
): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const emailInput = page.getByTestId('college-email-input');
  await expect(emailInput).toBeVisible();
  await emailInput.fill(email);

  const rememberBox = page.getByTestId('remember-me-checkbox');
  if (await rememberBox.isVisible().catch(() => false)) {
    const checked = await rememberBox.isChecked();
    if (checked !== rememberMe) {
      await rememberBox.click();
    }
  }

  await page.getByTestId('college-signin-submit').click();
}

/**
 * Seeds a real route, bus, driver, and student allocation through the Admin UI
 * (since no fake demo data is pre-loaded).
 */
export async function setupRealFleetViaAdmin(
  page: Page,
  options: { studentEmail?: string } = {},
): Promise<void> {
  const studentEmail = options.studentEmail ?? '26z336@psgitech.ac.in';

  await signInCollegeEmail(page, 'admin@psgitech.ac.in');
  await expect(page).toHaveURL(/\/admin/);

  // 1. Add BUS-01, BUS-02 & driver1@psgitech.ac.in
  await page.getByRole('tab', { name: /buses/i }).click();

  await page.getByTestId('add-bus-code').fill('BUS-01');
  await page.getByTestId('add-bus-reg').fill('TN 38 AB 1001');
  await page.getByTestId('add-bus-capacity').fill('52');
  await page.getByTestId('add-bus-submit').click();

  await page.getByTestId('add-bus-code').fill('BUS-02');
  await page.getByTestId('add-bus-reg').fill('TN 38 AB 1002');
  await page.getByTestId('add-bus-capacity').fill('48');
  await page.getByTestId('add-bus-submit').click();

  await page.getByTestId('add-driver-name').fill('Murugan S');
  await page.getByTestId('add-driver-email').fill('driver1@psgitech.ac.in');
  await page.getByTestId('add-driver-phone').fill('9840122011');
  await page.getByTestId('add-driver-submit').click();

  // 2. Create Route R1 + stops & Route R2 + stops
  await page.getByRole('tab', { name: /routes/i }).click();

  await page.getByTestId('new-route-code').fill('R1');
  await page.getByTestId('new-route-name').fill('Gandhipuram Express');
  await page.getByTestId('new-route-time').fill('07:30');
  await page.getByTestId('create-route-btn').click();

  await page.getByLabel(/stop name/i).fill('Gandhipuram Bus Stand');
  await page.getByLabel(/scheduled time/i).fill('07:30');
  await page.getByLabel(/latitude/i).fill('11.0168');
  await page.getByLabel(/longitude/i).fill('76.9558');
  await page.getByRole('button', { name: /^add stop$/i }).click();

  await page.getByLabel(/stop name/i).fill('PSG iTech Campus');
  await page.getByLabel(/scheduled time/i).fill('08:05');
  await page.getByLabel(/latitude/i).fill('11.0655');
  await page.getByLabel(/longitude/i).fill('77.0928');
  await page.getByRole('button', { name: /^add stop$/i }).click();

  await page.getByTestId('new-route-code').fill('R2');
  await page.getByTestId('new-route-name').fill('Ukkadam Shuttle');
  await page.getByTestId('new-route-time').fill('07:20');
  await page.getByTestId('create-route-btn').click();

  await page.getByLabel(/stop name/i).fill('Ukkadam Terminal');
  await page.getByLabel(/scheduled time/i).fill('07:20');
  await page.getByLabel(/latitude/i).fill('10.9902');
  await page.getByLabel(/longitude/i).fill('76.9616');
  await page.getByRole('button', { name: /^add stop$/i }).click();

  // 3. Assign BUS-01 & Murugan S to R1
  await page.getByRole('tab', { name: /buses/i }).click();
  const busSelects = page.getByLabel(/assigned bus/i);
  await busSelects.first().selectOption({ index: 1 });
  const driverSelects = page.getByLabel(/assigned driver/i);
  await driverSelects.first().selectOption({ index: 1 });
  await page.getByRole('button', { name: /save/i }).first().click();

  // 4. Allot R1 / BUS-01 to the student
  await page.getByRole('tab', { name: /students/i }).click();
  await page.getByTestId('alloc-student-email').fill(studentEmail);
  await page.getByTestId('alloc-student-name').fill('Ananya K');
  await page.getByTestId('alloc-route').selectOption({ index: 0 });
  await page.getByTestId('alloc-submit-btn').click();

  await expect(page.getByTestId('student-allocation-row').first()).toContainText(
    studentEmail,
  );
}

export async function assertNoBannedCopyOrDeadLinks(page: Page): Promise<void> {
  const bodyText = await page.locator('body').innerText();
  expect(bodyText).not.toMatch(/\blorem ipsum\b/i);
  expect(bodyText).not.toMatch(/\bJohn Doe\b/i);
  expect(bodyText).not.toMatch(/\bcoming soon\b/i);
  expect(bodyText).not.toMatch(/AI-powered|AI powered/i);
  expect(bodyText).not.toContain('✨');
  expect(bodyText).not.toMatch(/demo data active/i);

  const deadHashLinks = await page.locator('a[href="#"]').count();
  expect(
    deadHashLinks,
    `Found ${deadHashLinks} dead href="#" link(s) on ${page.url()}`,
  ).toBe(0);
}

export async function assertCleanDesignRuntime(page: Page): Promise<void> {
  const hasContent = await page.evaluate(
    () => (document.body.innerText || '').trim().length > 10,
  );
  expect(hasContent, `Expected rendered content on ${page.url()}`).toBe(true);
}
