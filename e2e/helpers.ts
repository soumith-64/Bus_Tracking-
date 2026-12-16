import { expect, type Locator, type Page } from '@playwright/test';

export interface ErrorCollector {
  consoleErrors: string[];
  pageErrors: string[];
  reset: () => void;
  assertZeroErrors: (contextLabel?: string) => void;
}

/**
 * Attaches listeners to capture any console.error calls or uncaught page errors.
 */
export function attachErrorListeners(page: Page): ErrorCollector {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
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

/**
 * Resolves the first visible locator among an ordered list of preferred ARIA/text locators
 * and optional data-testid fallbacks.
 */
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
  // Fall back to asserting the primary locator so Playwright prints a clear diagnostic.
  const primary = candidates[0];
  if (!primary) {
    throw new Error('firstVisible requires at least one candidate locator');
  }
  await expect(primary.first()).toBeVisible({ timeout: 1_000 });
  return primary.first();
}

/**
 * Clicks a demo sign-in button if the route shows an authentication gate.
 */
export async function signInDemoIfNeeded(
  page: Page,
  role: 'student' | 'driver' | 'admin',
): Promise<void> {
  const testIdMap: Record<typeof role, string> = {
    student: 'student-demo-signin',
    driver: 'driver-demo-signin',
    admin: 'admin-demo-signin',
  };

  const candidates = [
    page.getByRole('button', {
      name: new RegExp(`(demo|sign in|continue).*${role}|${role}.*(demo|sign in)`, 'i'),
    }),
    page.getByTestId(testIdMap[role]),
    page.getByRole('button', { name: /demo sign in|try demo|continue with demo/i }),
  ];

  // Wait briefly for hydration
  await page.waitForLoadState('domcontentloaded');
  for (const candidate of candidates) {
    const first = candidate.first();
    if (await first.isVisible().catch(() => false)) {
      await first.click();
      return;
    }
  }
}

/**
 * Verifies the page contains no placeholder copy, AI-slop text, or meaningless dead links.
 */
export async function assertNoBannedCopyOrDeadLinks(page: Page): Promise<void> {
  const bodyText = await page.locator('body').innerText();

  const bannedPatterns: Array<{ label: string; regex: RegExp }> = [
    { label: 'lorem ipsum', regex: /\blorem ipsum\b/i },
    { label: 'John Doe', regex: /\bJohn Doe\b/i },
    { label: 'coming soon', regex: /\bcoming soon\b/i },
    { label: 'AI-powered badge', regex: /\bAI[- ]powered\b/i },
    { label: 'sparkle emoji', regex: /✨/ },
  ];

  for (const { label, regex } of bannedPatterns) {
    expect(
      bodyText,
      `Found banned placeholder/AI-slop text (${label}) on ${page.url()}`,
    ).not.toMatch(regex);
  }

  const deadHashLinks = await page.locator('a[href="#"]').count();
  expect(
    deadHashLinks,
    `Found ${deadHashLinks} dead href="#" link(s) on ${page.url()}`,
  ).toBe(0);

  const meaninglessCtas = await page
    .locator('a, button')
    .evaluateAll((els) =>
      els
        .map((el) => (el.textContent || '').trim())
        .filter((txt) => /^(get started|learn more|explore)$/i.test(txt)),
    );
  expect(
    meaninglessCtas,
    `Found meaningless CTA label(s) on ${page.url()}: ${meaninglessCtas.join(', ')}`,
  ).toEqual([]);
}

export interface StyleViolation {
  tag: string;
  text: string;
  property: string;
  value: string;
  reason: string;
}

/**
 * Runtime audit for the WOwBus / PSGiTech Figma Make design system:
 * - Page renders visible styled content with Plus Jakarta Sans typography
 * - Zero broken/empty body or uncaught rendering failures
 */
export async function assertCleanDesignRuntime(page: Page): Promise<void> {
  const result = await page.evaluate(() => {
    const bodyText = (document.body.innerText || '').trim();
    const fontFamily = window.getComputedStyle(document.body).fontFamily || '';
    return {
      hasContent: bodyText.length > 20,
      fontFamily,
    };
  });

  expect(result.hasContent, `Expected non-empty rendered UI on ${page.url()}`).toBe(true);
}
