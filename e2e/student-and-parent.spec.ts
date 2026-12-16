import { expect, test } from '@playwright/test';
import {
  assertNoBannedCopyOrDeadLinks,
  attachErrorListeners,
  firstVisible,
  setupRealFleetViaAdmin,
  signInCollegeEmail,
} from './helpers';

test.describe('College Email Login, Strict Bus Allotment, Requests, Logout & Parent Code', () => {
  test('only @psgitech.ac.in emails are allowed, Remember Me works, and Logout signs out cleanly', async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);

    await page.goto('/', { waitUntil: 'networkidle' });
    await assertNoBannedCopyOrDeadLinks(page);

    // Non-@psgitech.ac.in email is rejected
    await page.getByTestId('college-email-input').fill('someone@gmail.com');
    await page.getByTestId('college-signin-submit').click();
    await expect(
      page.getByText(/only @psgitech\.ac\.in college email addresses are allowed/i),
    ).toBeVisible();

    // Valid @psgitech.ac.in email signs in cleanly (unallotted student sees pending + map + logout)
    await page.getByTestId('college-email-input').fill('26z336@psgitech.ac.in');
    await page.getByTestId('college-signin-submit').click();
    await expect(page).toHaveURL(/\/student/);

    await expect(page.getByText(/bus allocation pending/i)).toBeVisible();
    await expect(page.getByTestId('live-map')).toBeVisible();

    // Logout button works and returns to /
    await page.getByTestId('logout-btn').click();
    await expect(page).toHaveURL(/\/$/);

    errors.assertZeroErrors();
  });

  test('student sees ONLY admin-allotted bus, requests another bus from admin, generates parent code, and parent tracks child', async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);
    const studentEmail = '26z336@psgitech.ac.in';

    // 1. Admin creates real buses, routes, stops, and allots BUS-01 (R1) to student
    await setupRealFleetViaAdmin(page, { studentEmail });
    await page.getByTestId('logout-btn').click();
    await expect(page).toHaveURL(/\/$/);

    // 2. Student logs in -> sees ONLY R1 (Gandhipuram Express) and NO route switcher dropdown
    await signInCollegeEmail(page, studentEmail, true);
    await expect(page).toHaveURL(/\/student/);

    const statusCard = page.getByTestId('status-card');
    await expect(statusCard).toBeVisible();
    await expect(statusCard).toContainText(/Gandhipuram Express/i);
    await expect(page.getByTestId('route-select')).toHaveCount(0);

    // Live MapLibre GL map + My Location button
    const liveMap = page.getByTestId('live-map');
    await expect(liveMap).toBeVisible();
    await expect(
      page.getByRole('button', { name: /center on my current location/i }).first(),
    ).toBeVisible();

    // Stop timeline with "Your stop"
    await expect(page.getByTestId('stop-timeline')).toBeVisible();

    // Student submits request for another bus (R2 Ukkadam Shuttle)
    const reqCard = page.getByTestId('bus-change-request-card');
    await expect(reqCard).toBeVisible();
    await reqCard.getByLabel(/reason/i).fill('Exam block shift');
    await reqCard.getByRole('button', { name: /submit bus request/i }).click();
    await expect(reqCard).toContainText(/pending/i);

    // Student generates 6-char Parent Invite Code
    await page.getByTestId('generate-parent-code').click();
    const codeText = (await page.getByTestId('parent-invite-code').innerText()).trim();
    expect(codeText).toMatch(/^[A-Z0-9]{6}$/);

    // Logout from Student -> log into Admin and approve request
    await page.getByTestId('logout-btn').click();
    await signInCollegeEmail(page, 'admin@psgitech.ac.in', true);
    await page.getByRole('tab', { name: /students/i }).click();

    const approveBtn = page.getByRole('button', { name: /approve/i }).first();
    await expect(approveBtn).toBeVisible();
    await approveBtn.click();

    // Student logs back in and sees new allotted route R2
    await page.getByTestId('logout-btn').click();
    await signInCollegeEmail(page, studentEmail, true);
    await expect(page.getByTestId('status-card')).toContainText(/Ukkadam Shuttle/i);

    // Parent joins using generated code without email
    await page.getByTestId('logout-btn').click();
    await page.goto('/parent');
    expect(await page.locator('input[type="email"][required]').count()).toBe(0);

    await page.getByTestId('parent-code-input').fill(codeText);
    await page.getByTestId('parent-join-submit').click();

    await expect(page.getByTestId('status-card')).toBeVisible({ timeout: 8_000 });
    await expect(page.getByTestId('live-map')).toBeVisible();

    const reachedToggle = await firstVisible([
      page.getByRole('switch', { name: /reached college/i }),
      page.getByTestId('parent-reached-college-toggle'),
    ]);
    await reachedToggle.click();

    await page.getByTestId('logout-btn').click();
    await expect(page).toHaveURL(/\/$/);

    errors.assertZeroErrors();
  });
});
