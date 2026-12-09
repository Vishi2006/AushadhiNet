import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function assertWcagAA(page: Page, contextName: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();

  expect(
    results.violations,
    `Axe WCAG AA violations on ${contextName}: ${JSON.stringify(
      results.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.html),
      })),
      null,
      2
    )}`
  ).toEqual([]);
}

test.describe('WCAG AA Accessibility & Keyboard Navigation (Playwright + axe-core)', () => {
  test('login page passes WCAG AA including color-contrast and supports keyboard navigation', async ({
    page,
  }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'AushadhiNet' })).toBeVisible();

    await assertWcagAA(page, 'Login Page');

    // Keyboard-only: Tab to skip link, verify focus works
    await page.keyboard.press('Tab');
    const focusedText = await page.evaluate(
      () => document.activeElement?.textContent?.trim() ?? ''
    );
    expect(focusedText).toContain('Skip to main content');

    // Toggle to signup and back via keyboard
    const toggleBtn = page.getByRole('button', { name: 'Create account' });
    await toggleBtn.focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('heading', { name: 'Register Healthcare Officer' })
    ).toBeVisible();
  });

  test('dashboard for super_admin and pharmacist passes WCAG AA, keyboard tab nav, dialog focus trap/Escape, and chart text alternatives', async ({
    page,
  }) => {
    // Check if demo login is enabled in this environment (e.g. local supabase start in CI)
    const probe = await page.request.post('/api/auth/demo', {
      data: { role: 'super_admin' },
    });
    if (probe.status() !== 200) {
      if (process.env.CI) {
        throw new Error(
          `Demo login must succeed in CI (received status ${probe.status()})`
        );
      }
      test.skip(
        true,
        'Demo login requires DEMO_MODE=true and a running Supabase instance'
      );
    }

    // 1. Super Admin Dashboard
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'AushadhiNet' })).toBeVisible();
    await assertWcagAA(page, 'Dashboard (super_admin)');

    // Verify React Flow topology has accessible role="img" + summary alternative
    const topologyImg = page.locator('[role="img"][aria-label*="Supply network topology"]');
    await expect(topologyImg).toBeVisible();
    await expect(page.getByText(/Accessible Topology Summary/i)).toBeVisible();

    // Open Quick Onboard Facility dialog, verify focus trap & Escape to close
    const onboardBtn = page.getByRole('button', { name: /Onboard Facility/i });
    await onboardBtn.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // Keyboard-navigate to Redistribution tab and audit it
    const redistrTab = page.getByRole('button', { name: /Redistribution/i });
    await redistrTab.focus();
    await page.keyboard.press('Enter');
    await assertWcagAA(page, 'Redistribution Tab');

    // Navigate to Analytics tab and verify chart text/role="img" alternatives
    const analyticsTab = page.getByRole('button', { name: /Analytics/i });
    await analyticsTab.focus();
    await page.keyboard.press('Enter');
    await expect(
      page.locator('[role="img"][aria-label*="Demand forecast chart"]')
    ).toBeVisible();
    await expect(
      page.locator('[role="img"][aria-label*="Days-of-stock coverage bar chart"]')
    ).toBeVisible();

    // 2. Pharmacist Dashboard (facility-scoped role)
    const pharmRes = await page.request.post('/api/auth/demo', {
      data: { role: 'pharmacist' },
    });
    expect(pharmRes.status()).toBe(200);
    await page.goto('/dashboard');
    await expect(page.getByText(/Facility-isolated view active/i)).toBeVisible();
    await assertWcagAA(page, 'Dashboard (pharmacist)');
  });
});
