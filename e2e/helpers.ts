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
 * Runtime audit of computed CSS styles across visible elements:
 * - Zero blue/indigo/violet/purple/cyan/fuchsia hues (H in [190..315], S >= 22%)
 * - Zero CSS gradients
 * - Zero backdrop-filter glassmorphism
 */
export async function assertCleanDesignRuntime(page: Page): Promise<void> {
  const violations = await page.evaluate((): StyleViolation[] => {
    function parseRgb(color: string): [number, number, number, number] | null {
      const match = color.match(
        /rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/i,
      );
      if (!match) return null;
      const r = Number(match[1]);
      const g = Number(match[2]);
      const b = Number(match[3]);
      const a = match[4] !== undefined ? Number(match[4]) : 1;
      return [r, g, b, a];
    }

    function rgbToHsl(r255: number, g255: number, b255: number): { h: number; s: number; l: number } {
      const r = r255 / 255;
      const g = g255 / 255;
      const b = b255 / 255;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const l = (max + min) / 2;
      let h = 0;
      let s = 0;
      if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
          case r:
            h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
            break;
          case g:
            h = ((b - r) / d + 2) * 60;
            break;
          case b:
            h = ((r - g) / d + 4) * 60;
            break;
        }
      }
      return { h, s: s * 100, l: l * 100 };
    }

    const found: StyleViolation[] = [];
    const selector =
      'body, header, nav, main, footer, section, article, button, a, input, select, textarea, h1, h2, h3, [role="status"], [role="alert"], [data-testid]';
    const elements = Array.from(document.querySelectorAll(selector));

    for (const el of elements) {
      // Skip Leaflet third-party map tiles or hidden nodes
      if (el.closest('.leaflet-tile-pane')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0 && el.tagName !== 'BODY') continue;

      const style = window.getComputedStyle(el);
      const snippet = (el.textContent || '').trim().slice(0, 32);

      const colorProps: Array<keyof CSSStyleDeclaration> = ['backgroundColor', 'color'];
      if (style.borderTopStyle !== 'none' && parseFloat(style.borderTopWidth || '0') > 0) {
        colorProps.push('borderTopColor');
      }
      if (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth || '0') > 0) {
        colorProps.push('outlineColor');
      }

      for (const prop of colorProps) {
        const raw = String(style[prop] || '');
        const parsed = parseRgb(raw);
        if (!parsed) continue;
        const [r, g, b, a] = parsed;
        if (a < 0.05) continue;
        const { h, s } = rgbToHsl(r, g, b);
        if (s >= 22 && h >= 190 && h <= 315) {
          found.push({
            tag: el.tagName.toLowerCase(),
            text: snippet,
            property: String(prop),
            value: raw,
            reason: `Banned blue/indigo/violet/purple hue (H=${Math.round(h)}deg, S=${Math.round(s)}%)`,
          });
        }
      }

      const bgImage = style.backgroundImage || '';
      if (/(?:linear|radial|conic)-gradient\(/i.test(bgImage)) {
        found.push({
          tag: el.tagName.toLowerCase(),
          text: snippet,
          property: 'backgroundImage',
          value: bgImage,
          reason: 'Banned CSS gradient detected',
        });
      }

      const backdrop =
        style.backdropFilter ||
        (style as unknown as { webkitBackdropFilter?: string }).webkitBackdropFilter ||
        '';
      if (/blur\(/i.test(backdrop)) {
        found.push({
          tag: el.tagName.toLowerCase(),
          text: snippet,
          property: 'backdropFilter',
          value: backdrop,
          reason: 'Banned glassmorphism backdrop-blur detected',
        });
      }
    }

    return found;
  });

  expect(
    violations,
    `Design system runtime violations on ${page.url()}:\n${JSON.stringify(violations, null, 2)}`,
  ).toEqual([]);
}
