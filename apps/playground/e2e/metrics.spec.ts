import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { animationsIdle, expect, SCHEMES, type Scheme, storeScheme, test } from './support';

/*
 * Real-browser tests of #/metrics (phase 3-9): metric cards declared on the server, three of them
 * with a range switch that asks the page's own address for one card (X-Brume-Metric). The demo's
 * fake server answers in the page; 請求紀錄 lists what the page asked its host to do.
 */

const METRICS = '/admin/metrics';

async function settle(page: Page, scheme: Scheme): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await animationsIdle(page);
}

async function open(page: Page, at = METRICS, scheme: Scheme = 'light'): Promise<void> {
  await storeScheme(page, scheme);
  await page.goto(`/#/metrics?at=${encodeURIComponent(at)}`);
  await expect(page.getByTestId('pg-metrics')).toBeVisible();
  await expect(page.getByRole('heading', { name: '統計卡片', level: 1 })).toBeVisible();
  if (at.includes('#tabs=second')) await expect(gridRows(page).first()).toBeVisible();
  else await expect(card(page, '營收')).toBeVisible();
  await settle(page, scheme);
}

const addressOf = (page: Page) => page.getByTestId('metrics-url');
const logOf = async (page: Page): Promise<string[]> =>
  (await page.getByTestId('metrics-log').locator('li').allTextContents()).map((l) => l.trim());
const calls = async (page: Page, kind: string): Promise<string[]> =>
  (await logOf(page)).filter((line) => line.startsWith(`${kind} `));
const gridRows = (page: Page) => page.locator('main table tbody tr:not([data-expansion])');
const card = (page: Page, title: string): Locator =>
  page.locator('[data-metric-card]').filter({
    has: page.getByRole('heading', { name: title, exact: true }),
  });
const selector = (c: Locator) => c.getByRole('combobox', { name: '統計區間' });

async function choose(page: Page, c: Locator, label: string): Promise<void> {
  await selector(c).click();
  await page.getByRole('option', { name: label, exact: true }).click();
}

async function noHorizontalScroll(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
}

/** Axe over the page, or only over `include` (an open Radix listbox hides the rest of the page). */
async function expectNoViolations(page: Page, label: string, include?: string): Promise<void> {
  await animationsIdle(page);
  const builder = new AxeBuilder({ page });
  if (include) builder.include(include);
  const { violations } = await builder.analyze();
  expect(
    violations.map((v) => ({
      id: v.id,
      help: v.help,
      nodes: v.nodes.map((n) => `${n.target.join(' ')} — ${n.failureSummary}`),
    })),
    label,
  ).toEqual([]);
}

async function tabTo(page: Page, target: Locator, maxTabs = 80): Promise<void> {
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error(`Could not reach ${target} within ${maxTabs} Tab presses.`);
}

test.describe('cards', () => {
  test('draws every kind: stat, line, bar, donut, one-ring and three-ring radial', async ({
    page,
  }) => {
    await open(page);
    for (const title of ['營收', '訂單趨勢', '各通路營收', '付款方式', '本月目標', '服務水準']) {
      await expect(card(page, title)).toBeVisible();
    }
    await expect(card(page, '營收')).toContainText('$128,400');
    await expect(card(page, '訂單趨勢').locator('svg').first()).toBeVisible();
    await expect(card(page, '各通路營收').locator('svg').first()).toBeVisible();
    await expect(card(page, '付款方式').locator('svg').first()).toBeVisible();
    await expect(card(page, '本月目標').locator('svg').first()).toBeVisible();
    await expect(card(page, '服務水準').locator('svg').first()).toBeVisible();
    // Ranged cards have a selector; the static donut and radial cards have none.
    await expect(selector(card(page, '營收'))).toHaveText('近 7 天');
    await expect(selector(card(page, '訂單趨勢'))).toHaveText('近 30 天');
    await expect(selector(card(page, '付款方式'))).toHaveCount(0);
    await expect(selector(card(page, '本月目標'))).toHaveCount(0);
    // No request at load: the page came with its cards.
    expect(await calls(page, 'request')).toEqual([]);
  });

  test('the error card shows 資料載入失敗 and its selector still loads another range', async ({
    page,
  }) => {
    await open(page);
    const broken = card(page, '退貨率');
    await expect(broken).toContainText('資料載入失敗');
    await expect(selector(broken)).toBeVisible();
    await choose(page, broken, '近 30 天');
    await expect(broken).not.toContainText('資料載入失敗');
    await expect(broken).toContainText('3.4%');
    await expect(addressOf(page)).toHaveText(`${METRICS}?metric[broken]=30`);
  });

  test('markup in titles, labels and hints stays text and never runs', async ({ page }) => {
    await open(page);
    const unsafe = page.locator('[data-metric-card]').filter({ hasText: 'window.__pwned = 1' });
    await expect(unsafe).toBeVisible();
    // A long range label must not squeeze the title to a sliver beside it.
    const titleBox = await unsafe.getByRole('heading', { level: 2 }).boundingBox();
    expect(titleBox?.width ?? 0).toBeGreaterThanOrEqual(100);
    const cardBox = await unsafe.boundingBox();
    const triggerBox = await selector(unsafe).boundingBox();
    expect(triggerBox?.width ?? 0).toBeLessThanOrEqual(
      Math.min(144, (cardBox?.width ?? 0) / 2) + 1,
    );
    await expect(unsafe).toContainText('<script>window.__pwned = 1</script>營收');
    await expect(unsafe).toContainText('<b>提示</b>');
    await selector(unsafe).click();
    await expect(page.getByRole('option', { name: '<b>30 天</b>', exact: true })).toBeVisible();
    await page.getByRole('option', { name: '<b>30 天</b>', exact: true }).click();
    await expect(unsafe).toContainText('9,876.50');
    await expect(addressOf(page)).toHaveText(`${METRICS}?metric[unsafe]=30`);
    expect(await page.evaluate(() => (window as { __pwned?: unknown }).__pwned)).toBeUndefined();
    await expect(page.locator('main img[src="x"]')).toHaveCount(0);
  });
});

test.describe('switching', () => {
  test('changes only the card that was switched; the address follows without a history entry', async ({
    page,
  }) => {
    await storeScheme(page, 'light');
    await page.goto('/#/');
    await open(page);
    const before = {
      orders: await card(page, '訂單趨勢').textContent(),
      channels: await card(page, '各通路營收').textContent(),
    };
    const lengthBefore = await page.evaluate(() => history.length);
    const revenue = card(page, '營收');
    await choose(page, revenue, '近 1 年');
    await expect(revenue).toContainText('$6,676,800');
    await expect(selector(revenue)).toHaveText('近 1 年');
    expect(await card(page, '訂單趨勢').textContent()).toBe(before.orders);
    expect(await card(page, '各通路營收').textContent()).toBe(before.channels);
    expect(await calls(page, 'request')).toEqual([`request GET ${METRICS}?metric[revenue]=365`]);
    expect(await calls(page, 'replaceUrl')).toEqual([`replaceUrl ${METRICS}?metric[revenue]=365`]);
    await expect(addressOf(page)).toHaveText(`${METRICS}?metric[revenue]=365`);
    expect(await page.evaluate(() => history.length)).toBe(lengthBefore);
    // Back to the declared default: the parameter leaves the address.
    await choose(page, revenue, '近 7 天');
    await expect(revenue).toContainText('$128,400');
    await expect(addressOf(page)).toHaveText(METRICS);
  });

  test('a reload (in-page and real) keeps the range the address asks', async ({ page }) => {
    await open(page);
    await choose(page, card(page, '營收'), '近 30 天');
    await expect(card(page, '營收')).toContainText('$513,600');
    await choose(page, card(page, '訂單趨勢'), '近 7 天');
    await expect(addressOf(page)).toHaveText(`${METRICS}?metric[revenue]=30&metric[orders]=7`);
    await page.getByRole('button', { name: '重新載入此頁' }).click();
    await expect(selector(card(page, '營收'))).toHaveText('近 30 天');
    await expect(selector(card(page, '訂單趨勢'))).toHaveText('近 7 天');
    await page.reload();
    await expect(page.getByTestId('pg-metrics')).toBeVisible();
    await expect(selector(card(page, '營收'))).toHaveText('近 30 天');
    await expect(selector(card(page, '訂單趨勢'))).toHaveText('近 7 天');
    await expect(card(page, '營收')).toContainText('$513,600');
  });

  test('Back leaves the page: switching added no history entry', async ({ page }) => {
    await storeScheme(page, 'light');
    await page.goto('/#/');
    await expect(page.getByTestId('pg-index')).toBeVisible();
    await open(page);
    await choose(page, card(page, '營收'), '近 1 年');
    await expect(addressOf(page)).toHaveText(`${METRICS}?metric[revenue]=365`);
    await page.goBack();
    await expect(page.getByTestId('pg-index')).toBeVisible();
    await expect(page.getByTestId('pg-metrics')).toHaveCount(0);
  });

  test('marks the card busy while switching, then the answer replaces it', async ({ page }) => {
    await open(page);
    const revenue = card(page, '營收');
    await expect(revenue).not.toHaveAttribute('aria-busy', /.*/);
    await selector(revenue).click();
    await page.getByRole('option', { name: '近 30 天', exact: true }).click();
    // 30 is the slow range: the selector shows the choice at once, the figure is still the old one.
    await expect(revenue).toHaveAttribute('aria-busy', 'true');
    await expect(selector(revenue)).toHaveText('近 30 天');
    await expect(revenue).toContainText('$128,400');
    await expect(revenue).toContainText('$513,600');
    await expect(revenue).not.toHaveAttribute('aria-busy', /.*/);
  });

  test('three quick switches (7, 30, 365) with the 30 answer last: the card shows 365', async ({
    page,
  }) => {
    await open(page);
    const revenue = card(page, '營收');
    await choose(page, revenue, '近 30 天'); // slow: 700 ms
    await choose(page, revenue, '近 1 年'); // quick
    await expect(revenue).toContainText('$6,676,800');
    await expect(selector(revenue)).toHaveText('近 1 年');
    // Wait past the 30 answer's due time: it must not overwrite.
    await page.waitForTimeout(900);
    await expect(revenue).toContainText('$6,676,800');
    await expect(selector(revenue)).toHaveText('近 1 年');
    await expect(addressOf(page)).toHaveText(`${METRICS}?metric[revenue]=365`);
    expect(await calls(page, 'replaceUrl')).toEqual([`replaceUrl ${METRICS}?metric[revenue]=365`]);
  });

  test('a failed switch puts the range and data back, toasts, and leaves the address alone', async ({
    page,
  }) => {
    await open(page);
    const channels = card(page, '各通路營收');
    const before = await channels.textContent();
    await choose(page, channels, '會失敗的區間');
    await expect(page.getByText('伺服器發生錯誤。').first()).toBeVisible();
    await expect(selector(channels)).toHaveText('近 7 天');
    await expect(channels).not.toHaveAttribute('aria-busy', /.*/);
    expect(await channels.textContent()).toBe(before);
    await expect(addressOf(page)).toHaveText(METRICS);
    expect(await calls(page, 'replaceUrl')).toEqual([]);
    // Still usable afterwards.
    await choose(page, channels, '近 30 天');
    await expect(addressOf(page)).toHaveText(`${METRICS}?metric[channels]=30`);
  });

  test('keyboard only: Tab to the selector, open with Enter, choose with the arrows', async ({
    page,
  }) => {
    await open(page);
    const revenue = card(page, '營收');
    await tabTo(page, selector(revenue));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('listbox')).toBeVisible();
    const target = page.getByRole('option', { name: '近 1 年', exact: true });
    const focused = () => page.evaluate(() => document.activeElement?.textContent ?? '');
    for (let i = 0; i < 4; i++) {
      if (await target.evaluate((el) => el === document.activeElement)) break;
      const before = await focused();
      await page.keyboard.press('ArrowDown');
      // Radix moves the highlight after the key event: wait for it before pressing again.
      await expect.poll(focused).not.toBe(before);
    }
    await expect(target).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(selector(revenue)).toHaveText('近 1 年');
    await expect(revenue).toContainText('$6,676,800');
    await expect(selector(revenue)).toBeFocused();
    await expect(addressOf(page)).toHaveText(`${METRICS}?metric[revenue]=365`);
  });
});

test.describe('with the embedded Grid', () => {
  const RF1 = `${METRICS}?filter[status]=paid&page=2&metric[revenue]=30#tabs=second`;

  test('grid paging keeps the card ranges; a card switch keeps filter, page and hash', async ({
    page,
  }) => {
    await open(page, RF1);
    await expect(addressOf(page)).toHaveText(RF1);
    await page.getByRole('tabpanel').locator('nav').getByRole('link', { name: '第 3 頁' }).click();
    await expect(addressOf(page)).toContainText('metric[revenue]=30');
    await expect(addressOf(page)).toContainText('filter[status]=paid');
    await expect(addressOf(page)).toContainText('page=3');
    await expect(addressOf(page)).toContainText('#tabs=second');
    // Back on the cards (the hash follows the tab), switch one: everything else stays.
    await page.getByRole('tab', { name: '統計' }).click();
    await expect(selector(card(page, '營收'))).toHaveText('近 30 天');
    await choose(page, card(page, '訂單趨勢'), '近 7 天');
    await expect(addressOf(page)).toContainText('metric[orders]=7');
    const url = (await addressOf(page).textContent()) ?? '';
    expect(url).toContain('metric[revenue]=30');
    expect(url).toContain('metric[orders]=7');
    expect(url).toContain('filter[status]=paid');
    expect(url).toContain('page=3');
    expect(url).toMatch(/#tabs=first$/);
    // The switch asked the page's own address: path and query as they were, hash left out.
    const [request] = await calls(page, 'request');
    expect(request).toContain(`GET ${METRICS}?`);
    expect(request).toContain('filter[status]=paid');
    expect(request).toContain('metric[orders]=7');
    expect(request).not.toContain('#');
  });

  test('switching the default range back drops its parameter and nothing else', async ({
    page,
  }) => {
    await open(page, RF1);
    await page.getByRole('tab', { name: '統計' }).click();
    await choose(page, card(page, '營收'), '近 7 天');
    await expect(addressOf(page)).not.toContainText('metric[revenue]');
    const url = (await addressOf(page).textContent()) ?? '';
    expect(url).not.toContain('metric[revenue]');
    expect(url).toContain('filter[status]=paid');
    expect(url).toContain('page=2');
  });

  // One test per input: each is a fresh document load, so the page really reads that query.
  for (const bad of [
    'metric=7',
    'metric[revenue][]=30',
    'metric[revenue]=999',
    'metric[unknown]=7',
    'metric[REVENUE]=7',
  ]) {
    test(`malformed ?${bad} renders the defaults`, async ({ page }) => {
      await open(page, `${METRICS}?${bad}`);
      await expect(selector(card(page, '營收'))).toHaveText('近 7 天');
      await expect(selector(card(page, '訂單趨勢'))).toHaveText('近 30 天');
      await expect(card(page, '營收')).toContainText('$128,400');
      expect(await calls(page, 'request')).toEqual([]);
    });
  }
});

const SHOTS: Array<[Scheme, number]> = [
  ['light', 1440],
  ['dark', 390],
];

for (const scheme of SCHEMES) {
  for (const width of [1440, 390]) {
    test.describe(`accessibility ${scheme} ${width}px`, () => {
      test.use({ viewport: { width, height: 900 } });
      test(`axe finds no violations (${scheme}, ${width})`, async ({ page }) => {
        await open(page, METRICS, scheme);
        await expectNoViolations(page, `cards ${scheme} ${width}`);
        // With the selector's listbox open, then with a card in a switched state.
        await selector(card(page, '營收')).click();
        await expect(page.getByRole('listbox')).toBeVisible();
        await expectNoViolations(page, `selector open ${scheme} ${width}`, '[role="listbox"]');
        await page.getByRole('option', { name: '近 1 年', exact: true }).click();
        await expect(card(page, '營收')).toContainText('$6,676,800');
        await expectNoViolations(page, `switched ${scheme} ${width}`);
      });
    });
  }
}

test.describe('narrow screen (390 px)', () => {
  test.use({ viewport: { width: 390, height: 900 } });
  test('cards stack, the selector is reachable and the page does not scroll sideways', async ({
    page,
  }) => {
    await open(page);
    expect(await noHorizontalScroll(page)).toBe(true);
    const revenue = await card(page, '營收').boundingBox();
    const orders = await card(page, '訂單趨勢').boundingBox();
    const channels = await card(page, '各通路營收').boundingBox();
    if (!revenue || !orders || !channels) throw new Error('A card is not laid out.');
    expect(Math.abs(revenue.x - orders.x)).toBeLessThan(2);
    expect(Math.abs(revenue.width - orders.width)).toBeLessThan(2);
    expect(orders.y).toBeGreaterThanOrEqual(revenue.y + revenue.height - 1);
    expect(channels.y).toBeGreaterThanOrEqual(orders.y + orders.height - 1);
    for (const title of ['營收', '訂單趨勢', '各通路營收', '退貨率']) {
      const box = await selector(card(page, title)).boundingBox();
      if (!box) throw new Error(`No selector on ${title}.`);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    await choose(page, card(page, '訂單趨勢'), '近 1 年');
    await expect(addressOf(page)).toHaveText(`${METRICS}?metric[orders]=365`);
    expect(await noHorizontalScroll(page)).toBe(true);
  });
});

for (const [scheme, width] of SHOTS) {
  test.describe(`metrics screenshots ${scheme} ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    test(`metrics (${scheme}, ${width})`, async ({ page }) => {
      await open(page, METRICS, scheme);
      expect(await noHorizontalScroll(page)).toBe(true);
      await animationsIdle(page);
      await expect(page.getByRole('main')).toHaveScreenshot(`metrics-${scheme}-${width}.png`);
    });
  });
}
