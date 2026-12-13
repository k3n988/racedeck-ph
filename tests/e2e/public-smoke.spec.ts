import { expect, test } from '@playwright/test';

test.describe('RaceDeck public experience', () => {
  test('loads the landing page and links to public event discovery', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('link', { name: /raceDeck/i }).first()).toBeVisible();
    await expect(page.locator('header nav a[href="/#home-events"]').first()).toHaveAttribute('href', '/#home-events');
    await expect(page.locator('#home-events')).toBeVisible();
  });

  test('keeps the legacy event-discovery route available', async ({ page }) => {
    const response = await page.goto('/events');
    expect(response?.status() ?? 0).toBeLessThan(400);
  });

  test('shows organizer login and browser-side required-field validation', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Organizer and Staff Login' })).toBeVisible();
    await expect(page.getByLabel('Email address')).toBeVisible();
    await expect(page.getByLabel('Password')).toBeVisible();

    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByLabel('Email address')).toBeFocused();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('loads public results without exposing unselected participant data', async ({ page }) => {
    await page.goto('/results');
    const main = page.locator('main');
    await expect(main).toBeVisible();

    const localQaEvent = page.getByText('RaceDeck Local QA Night Run', { exact: true });
    if (await localQaEvent.count()) {
      await expect(localQaEvent).toBeVisible();
      await expect(page.getByText('Results have not been published yet', { exact: true })).toBeVisible();
    } else {
      await expect(page.getByText('There are no finished events yet.', { exact: true })).toBeVisible();
    }

    const publicText = await page.locator('body').innerText();
    for (const privateValue of [
      'Avery Runner',
      'Jordan Pacer',
      'Casey Refunded',
      'qa.runner.claimed@racedeck.test',
      'qa.runner.unclaimed@racedeck.test',
      'qa.runner.refunded@racedeck.test',
    ]) {
      expect(publicText).not.toContain(privateValue);
    }
  });
});
