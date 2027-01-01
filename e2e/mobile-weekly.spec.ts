/**
 * Mobile weekly regression checks (v2.11.1 phone bugs, guarded from v2.11.2).
 *
 * At 360/390/430px the public weekly screens must not scroll sideways, the
 * brand logo must be rendered visible in the header, and the Upcoming/Past
 * toggle must not overlap the filter/action row below it. Fast CSS-contract
 * equivalents live in src/weekly/mobileLayout.test.ts.
 */
import { expect, test, type Page } from '@playwright/test';

const WIDTHS = [360, 390, 430];
const ROUTES = [
  { name: 'schedule', hash: '#/weekly' },
  { name: 'past', hash: '#/weekly?range=past' },
  { name: 'players', hash: '#/weekly?tab=players' },
  { name: 'stats', hash: '#/weekly?tab=stats' },
  { name: 'tournaments', hash: '#/tournaments' },
  { name: 'login', hash: '#/login' },
];

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
}

for (const width of WIDTHS) {
  test.describe(`mobile weekly at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });

    for (const route of ROUTES) {
      test(`${route.name} has no horizontal overflow`, async ({ page }) => {
        await page.goto(`/${route.hash}`);
        await page.waitForLoadState('networkidle').catch(() => {});
        await expectNoHorizontalOverflow(page);
      });
    }

    test('brand logo is visible and toggle does not overlap actions', async ({ page }) => {
      await page.goto('/#/weekly');
      const logo = page.locator('.wk-brand img').first();
      await expect(logo).toBeVisible();
      const logoBox = await logo.boundingBox();
      expect(logoBox).not.toBeNull();
      expect(logoBox!.width).toBeGreaterThan(20);
      expect(logoBox!.x).toBeGreaterThanOrEqual(0);
      expect(logoBox!.x + logoBox!.width).toBeLessThanOrEqual(width);

      const toggle = page.locator('.wk-range-toggle').first();
      if (await toggle.count()) {
        const toggleBox = await toggle.boundingBox();
        const filters = page.locator('.wk-inline-venue').first();
        if (toggleBox && (await filters.count())) {
          const filterBox = await filters.boundingBox();
          if (filterBox) {
            // Toggle owns its own row: filter row starts at or below its bottom.
            expect(filterBox.y).toBeGreaterThanOrEqual(toggleBox.y + toggleBox.height - 1);
          }
        }
        // Compact toolbar: toggle stretches across its row, no empty half.
        if (toggleBox) expect(toggleBox.width).toBeGreaterThan(width * 0.85);
        // Period appears once; venue dropdown is inline, no Filters expand button.
        await expect(page.getByLabel('Filter by venue')).toHaveCount(1);
        await expect(page.getByRole('button', { name: /Filters/ })).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Upcoming', exact: true })).toHaveCount(1);
        // Archived section removed (v2.12.1): no segment, no link row.
        await expect(page.getByRole('button', { name: /Archived/ })).toHaveCount(0);
        await expect(page.locator('.wk-archived-link')).toHaveCount(0);
        // Premium dropdown: no native select; card menu opens with options.
        await expect(page.locator('.wk-schedule-toolbar select')).toHaveCount(0);
        await page.getByRole('button', { name: 'Filter by venue' }).click();
        await expect(page.getByRole('listbox', { name: 'Filter by venue' })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('listbox', { name: 'Filter by venue' })).toHaveCount(0);
      }
    });
  });
}
