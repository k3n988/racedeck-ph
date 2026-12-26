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

  test('places sponsors below event details on mobile and beside details on desktop', async ({ page }) => {
    await page.goto('/events/racedeck-local-qa-night-run');
    const sponsors = page.getByRole('heading', { name: 'Sponsors & Partners' });
    const eventPanel = page.locator('#event-panel');
    await expect(sponsors).toBeVisible();
    await expect(eventPanel).toBeVisible();

    const layout = await page.evaluate(() => {
      const sponsorHeading = Array.from(document.querySelectorAll('h2')).find((heading) => heading.textContent?.trim() === 'Sponsors & Partners');
      const sponsorSection = sponsorHeading?.closest('section');
      const panel = document.querySelector('#event-panel');
      const detailsSection = panel?.closest('section');
      if (!sponsorSection || !detailsSection) throw new Error('Event details or sponsor section is missing.');
      const sponsorRect = sponsorSection.getBoundingClientRect();
      const detailsRect = detailsSection.getBoundingClientRect();
      return { viewportWidth: window.innerWidth, sponsorTop: sponsorRect.top, sponsorLeft: sponsorRect.left, detailsBottom: detailsRect.bottom, detailsLeft: detailsRect.left };
    });

    if (layout.viewportWidth < 1024) {
      expect(layout.sponsorTop).toBeGreaterThanOrEqual(layout.detailsBottom);
    } else {
      expect(layout.sponsorLeft).toBeLessThan(layout.detailsLeft);
    }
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

  test('lets participants return from checkout to completed registration steps', async ({ page }) => {
    const eventId = '946d2cbd-def4-5074-b18e-33af8111d89c';
    await page.route(`**/api/events/${eventId}/registration-info`, async (route) => {
      const response = await route.fetch();
      const registrationInfo = await response.json();
      registrationInfo.event.registration_availability = 'open';
      registrationInfo.categories = registrationInfo.categories.map((category: Record<string, unknown>) => ({
        ...category,
        registration_availability: 'open',
        availability_reason: '',
      }));
      await route.fulfill({ response, json: registrationInfo });
    });

    await page.goto(`/events/${eventId}/register`);
    await expect(page.getByRole('heading', { name: 'RaceDeck Local QA Night Run' })).toBeVisible();
    await page.locator('summary').filter({ hasText: 'Open' }).click();
    await page.locator('input[type="radio"][name="category-registrant-1"]').first().check({ force: true });
    await page.getByRole('radio', { name: 'Bacolod' }).check({ force: true });
    await page.getByLabel(/First Name/).fill('Taylor');
    await page.getByLabel(/Last Name/).fill('Runner');
    await page.getByLabel(/Birthdate/).fill('1995-06-15');
    await page.getByLabel(/Gender/).selectOption('prefer_not_to_say');
    await page.getByLabel(/Email/).fill('taylor.runner@example.test');
    await page.getByLabel(/Contact Number/).fill('09171234567');
    await page.getByLabel(/^Address/).fill('Bacolod City');
    await page.getByLabel(/Emergency contact person/).fill('Alex Runner');
    await page.getByLabel(/Emergency contact phone/).fill('09179876543');
    await page.getByLabel(/Relationship to participant/).selectOption({ label: 'Parent / guardian' });
    await page.getByRole('button', { name: 'Continue', exact: true }).click();

    await expect(page.getByRole('progressbar', { name: 'Registration progress' })).toHaveAttribute('aria-valuenow', '2');
    await page.getByLabel(/I have read and understood the terms/).check();
    await page.getByLabel(/I agree to RaceDeck/).check();
    await page.getByRole('button', { name: /Review Registration/ }).click();
    await expect(page.getByRole('heading', { name: 'Review your registration' })).toBeVisible();
    await page.getByRole('button', { name: /Continue to Payment/ }).click();
    await expect(page.getByRole('heading', { name: 'Choose a payment method' })).toBeVisible();

    const stepperLayout = await page.getByRole('list', { name: 'Registration progress' }).evaluate((stepper) => {
      const itemTops = Array.from(stepper.children, (item) => Math.round(item.getBoundingClientRect().top));
      return {
        itemTops,
        clientWidth: stepper.clientWidth,
        scrollWidth: stepper.scrollWidth,
      };
    });
    expect(new Set(stepperLayout.itemTops).size).toBe(1);
    if ((page.viewportSize()?.width ?? 1280) < 640) {
      expect(stepperLayout.scrollWidth).toBeGreaterThan(stepperLayout.clientWidth);
    }

    await page.getByRole('button', { name: 'Go back to Personal Information' }).click();

    await expect(page.getByRole('progressbar', { name: 'Registration progress' })).toHaveAttribute('aria-valuenow', '1');
    await expect(page.getByLabel(/First Name/)).toHaveValue('Taylor');
    await expect(page.getByLabel(/Last Name/)).toHaveValue('Runner');
    await expect(page.locator('input[type="radio"][name="category-registrant-1"]').first()).toBeChecked();
  });

  test('preselects the only eligible category so participants can continue without choosing one', async ({ page }) => {
    const eventId = '946d2cbd-def4-5074-b18e-33af8111d89c';
    await page.route(`**/api/events/${eventId}/registration-info`, async (route) => {
      const response = await route.fetch();
      const registrationInfo = await response.json();
      registrationInfo.event.registration_availability = 'open';
      registrationInfo.categories = registrationInfo.categories.slice(0, 1).map((category: Record<string, unknown>) => ({
        ...category,
        registration_availability: 'open',
        availability_reason: '',
      }));
      await route.fulfill({ response, json: registrationInfo });
    });

    await page.goto(`/events/${eventId}/register`);
    await expect(page.getByRole('heading', { name: 'RaceDeck Local QA Night Run' })).toBeVisible();
    const category = page.locator('input[type="radio"][name="category-registrant-1"]');
    await expect(category).toHaveCount(1);
    await expect(category).toBeChecked();
    await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeEnabled();
    await expect(page.getByRole('status').getByText(/Select a race category above/)).toHaveCount(0);
  });

  test('keeps the event registration shell visible while live options are delayed', async ({ page }) => {
    const eventId = '946d2cbd-def4-5074-b18e-33af8111d89c';
    let releaseRoute: () => void = () => {};
    const routeGate = new Promise<void>((resolve) => { releaseRoute = resolve; });
    let resolveRouteStarted: () => void = () => {};
    const routeStarted = new Promise<void>((resolve) => { resolveRouteStarted = resolve; });
    let resolveRouteFulfilled: () => void = () => {};
    const routeFulfilled = new Promise<void>((resolve) => { resolveRouteFulfilled = resolve; });
    let registrationInfoPending = false;
    await page.route(`**/api/events/${eventId}/registration-info`, async (route) => {
      try {
        const response = await route.fetch();
        const body = await response.body();
        const headers = response.headers();
        const status = response.status();
        registrationInfoPending = true;
        resolveRouteStarted();
        await routeGate;
        await route.fulfill({ status, headers, body });
      } finally {
        registrationInfoPending = false;
        resolveRouteFulfilled();
      }
    });

    await page.goto(`/events/${eventId}/register`, { waitUntil: 'domcontentloaded' });
    try {
      await expect(page.getByRole('heading', { name: 'RaceDeck Local QA Night Run' })).toBeVisible();
      await routeStarted;
      expect(registrationInfoPending).toBe(true);
    } finally {
      releaseRoute();
    }
    await routeFulfilled;
  });
});
