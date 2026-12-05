import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { animationsIdle, test as base, expect, SCHEMES, type Scheme, storeScheme } from './support';

/*
 * Real-browser tests of the custom page demo, #/page: every node type and state, the tab hash with
 * the embedded Grid, two embedded forms and the lazy dialogs. The page talks to the playground's
 * in-page fake server, and its "請求紀錄" lists what the page asked its host to do, so a tab switch
 * can be shown to send no request. Nothing may leave localhost: a request to any other host fails
 * the test.
 */

/**
 * Guards every test: any request to another origin is aborted and recorded (and must be empty), and
 * no uncaught exception or "Unhandled" console message may appear.
 */
const test = base.extend<{ guard: undefined }>({
  guard: [
    async ({ page, baseURL }, use) => {
      const origin = baseURL ? new URL(baseURL).origin : 'http://localhost';
      const external: string[] = [];
      const problems: string[] = [];
      await page.route('**/*', (route) => {
        const url = route.request().url();
        if (/^(data|blob|about):/.test(url) || new URL(url).origin === origin)
          return route.fallback();
        external.push(url);
        return route.abort('blockedbyclient');
      });
      page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error' && /unhandled/i.test(message.text()))
          problems.push(`console: ${message.text()}`);
      });
      await use(undefined);
      expect(external, 'requests that left localhost').toEqual([]);
      expect(problems, 'uncaught errors or unhandled rejections').toEqual([]);
    },
    { auto: true },
  ],
});

const GRID_PATH = '/admin/page-demo';

async function open(page: Page, scheme: Scheme = 'light', at?: string): Promise<void> {
  await storeScheme(page, scheme);
  await page.goto(at ? `/#/page?at=${encodeURIComponent(at)}` : '/#/page');
  await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
  await expect(page.getByTestId('pg-page')).toBeVisible();
  await expect(page.getByRole('heading', { name: '頁面元件總覽', level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await animationsIdle(page);
}

const addressOf = (page: Page) => page.getByTestId('page-demo-url');
const logOf = async (page: Page): Promise<string[]> =>
  // A CSS locator: while a dialog is open the page behind it is hidden from role queries.
  (await page.getByTestId('page-demo-log').locator('li').allTextContents()).map((line) =>
    line.trim(),
  );
const calls = async (page: Page, kind: string): Promise<string[]> =>
  (await logOf(page)).filter((line) => line === kind || line.startsWith(`${kind} `));
const tab = (page: Page, name: string | RegExp) => page.getByRole('tab', { name });
const reload = (page: Page) => page.getByRole('button', { name: '重新載入此頁' }).click();
const gridRows = (page: Page) => page.getByRole('tabpanel').locator('tbody tr');

async function noHorizontalScroll(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
}

async function expectNoViolations(
  page: Page,
  label: string,
  opts: { exclude?: string; disableRules?: string[] } = {},
): Promise<void> {
  await animationsIdle(page);
  const builder = new AxeBuilder({ page });
  if (opts.exclude) builder.exclude(opts.exclude);
  if (opts.disableRules) builder.disableRules(opts.disableRules);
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

/** Press Tab until `target` has focus (keyboard only). */
async function tabTo(page: Page, target: Locator, maxTabs = 120): Promise<void> {
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error(`Could not reach ${target} within ${maxTabs} Tab presses.`);
}

const dialogNamed = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });
const retry = (scope: Locator) => scope.getByRole('button', { name: '重試', exact: true });

test.describe('every node and state', () => {
  test('the page shows each node type, and widget text stays text', async ({ page }) => {
    await open(page);
    const root = page.getByTestId('pg-page');
    await expect(root.getByRole('alert').first()).toContainText('<b>標籤</b>');
    await expect(root.getByRole('alert').first()).toContainText('<script>');
    expect(await root.locator('main b, main script').count()).toBe(0);
    // callout, markdown, tooltip text, code (with copy), tables, html, button, component
    await expect(root.getByRole('note').first()).toContainText('比提示輕');
    await expect(root.getByRole('heading', { name: '文字都是文字' })).toBeVisible();
    await expect(root.getByRole('button', { name: '複製' }).first()).toBeVisible();
    // Scroll boxes are named groups, not landmarks (a page holds many tables): two in the card, one in a form.
    await expect(root.getByRole('group', { name: '表格' })).toHaveCount(3);
    await expect(root.getByText('目前沒有資料')).toBeVisible();
    await expect(root.getByRole('link', { name: '站內連結' })).toHaveAttribute(
      'href',
      '/admin/help',
    );
    await expect(root.getByRole('link', { name: '連結按鈕' })).toBeVisible();
    await expect(root.getByTestId('page-demo-stat')).toContainText('128');
    // The two external links open in a new tab and say so.
    await expect(root.getByRole('link', { name: /外部公告/ }).first()).toHaveAttribute(
      'rel',
      /noopener/,
    );
    // The tab set: three content tabs with a badge, and a link tab.
    await expect(tab(page, /嵌入表單/)).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, /訂單列表/)).toHaveAttribute('aria-selected', 'false');
    await expect(tab(page, '使用說明')).toBeVisible();
  });

  test('collapsible cards report aria-expanded; one starts collapsed', async ({ page }) => {
    await open(page);
    const open1 = page.getByRole('button', { name: '說明卡片', exact: true });
    const closed = page.getByRole('button', { name: '預設收合', exact: true });
    await expect(open1).toHaveAttribute('aria-expanded', 'true');
    await expect(closed).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByText('這張卡片一開始是收合的。')).toBeHidden();
    await closed.click();
    await expect(closed).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText('這張卡片一開始是收合的。')).toBeVisible();
    await open1.click();
    await expect(open1).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('heading', { name: '文字都是文字' })).toBeHidden();
    await open1.click();
    await expect(page.getByRole('heading', { name: '文字都是文字' })).toBeVisible();
  });

  test('the dismissible alert goes away for this visit only', async ({ page }) => {
    await open(page);
    const alert = page.getByRole('alert').filter({ hasText: '可關閉的提示' });
    await alert.getByRole('button', { name: '關閉' }).click();
    await expect(alert).toHaveCount(0);
    // A fresh visit (the demo's reload remounts the page) shows it again: nothing is remembered.
    await reload(page);
    await expect(page.getByRole('alert').filter({ hasText: '可關閉的提示' })).toBeVisible();
  });
});

test.describe('keyboard', () => {
  test('arrow keys move through the tabs; a switch only replaces the address', async ({ page }) => {
    await open(page);
    const first = tab(page, /嵌入表單/);
    await first.focus();
    const before = await logOf(page);
    // Arrow keys move focus along the tabs; Enter selects (manual activation).
    await page.keyboard.press('ArrowRight');
    await expect(tab(page, /訂單列表/)).toBeFocused();
    await expect(tab(page, /嵌入表單/)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(tab(page, /訂單列表/)).toHaveAttribute('aria-selected', 'true');
    await expect(addressOf(page)).toHaveText(`${GRID_PATH}#tabs=second`);
    await page.keyboard.press('ArrowRight');
    await expect(tab(page, /大量資料/)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(tab(page, /大量資料/)).toHaveAttribute('aria-selected', 'true');
    await expect(addressOf(page)).toHaveText(`${GRID_PATH}#tabs=third`);
    await page.keyboard.press('ArrowLeft');
    await expect(tab(page, /訂單列表/)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(tab(page, /訂單列表/)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Home');
    await expect(tab(page, /嵌入表單/)).toBeFocused();
    // The log gained replaceUrl lines only: no request, no visit (so no history entry).
    const added = (await logOf(page)).slice(before.length);
    expect(added.length).toBeGreaterThan(0);
    expect(added.every((line) => line.startsWith('replaceUrl '))).toBe(true);
  });

  test('the dropdown opens from the keyboard, skips the divider and disabled item, Esc closes', async ({
    page,
  }) => {
    await open(page);
    const trigger = page.getByRole('button', { name: '更多', exact: true });
    await tabTo(page, trigger);
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    const items = menu.getByRole('menuitem');
    await expect(items.first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(items.nth(1)).toBeFocused();
    await expect(items.nth(1)).toContainText('外部公告');
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('ArrowDown');
      await expect(menu.getByRole('menuitem', { name: '已停用的項目' })).not.toBeFocused();
    }
    await expect(menu.getByRole('menuitem', { name: '已停用的項目' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    // An outside click closes it too.
    await page.keyboard.press('Enter');
    await expect(menu).toBeVisible();
    await page.mouse.click(700, 500);
    await expect(menu).toBeHidden();
  });

  test('the tooltip shows on focus, and Esc hides it', async ({ page }) => {
    await open(page);
    const target = page.getByText('把游標移上來，或用 Tab 聚焦這段文字，會出現提示。');
    await tabTo(page, target);
    // Radix draws the visible hint and a hidden role=tooltip copy of it.
    const tip = page.getByText('這是行內文字上的提示，按 Esc 可隱藏。');
    await expect(tip.first()).toBeVisible();
    await expect(target).toHaveAttribute('aria-describedby', /.+/);
    await page.keyboard.press('Escape');
    await expect(tip).toHaveCount(0);
    // Hover shows it as well.
    await page.mouse.move(0, 0);
    await target.hover();
    await expect(tip.first()).toBeVisible();
  });

  test('a modal traps focus, Esc closes it and focus returns to its trigger', async ({ page }) => {
    await open(page);
    const trigger = page.getByRole('button', { name: '靜態視窗', exact: true });
    await tabTo(page, trigger);
    await page.keyboard.press('Enter');
    const dialog = dialogNamed(page, '靜態視窗');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('靜態內容隨頁面一起送出');
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }
    // Opening it sent no request: the content is static.
    expect(await calls(page, 'request')).toEqual([]);
    // Focus may sit on the close button, whose own tooltip takes the first Esc; a second closes.
    await expect(async () => {
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden({ timeout: 700 });
    }).toPass({ timeout: 5000 });
    await expect(trigger).toBeFocused();
  });
});

test.describe('lazy dialogs', () => {
  const fragmentCalls = async (page: Page, name: string) =>
    (await calls(page, 'request')).filter((line) => line.includes(`/fragments/${name}`));

  test('a lazy modal fetches with the fragment route on every opening', async ({ page }) => {
    await open(page);
    const trigger = page.getByRole('button', { name: '延遲視窗', exact: true });
    await trigger.click();
    const dialog = dialogNamed(page, '延遲視窗');
    await expect(dialog.getByText('這段內容在打開視窗時才向伺服器取得。')).toBeVisible();
    await expect(dialog.getByText('每次打開都會重新取得')).toBeVisible();
    expect(await fragmentCalls(page, 'notice')).toHaveLength(1);
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(dialog.getByText('這段內容在打開視窗時才向伺服器取得。')).toBeVisible();
    expect(await fragmentCalls(page, 'notice')).toHaveLength(2);
  });

  test('an empty fragment says so', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: '延遲視窗（空內容）' }).click();
    await expect(
      dialogNamed(page, '沒有內容的視窗').getByText('這裡沒有內容可以顯示。'),
    ).toBeVisible();
  });

  test('a route that answers 500 shows an error with retry; the dialog still closes; reopening refetches', async ({
    page,
  }) => {
    await open(page);
    const trigger = page.getByRole('button', { name: '延遲視窗（載入失敗）' });
    await trigger.click();
    const dialog = dialogNamed(page, '載入失敗的視窗');
    await expect(dialog.getByRole('alert')).toContainText('伺服器暫時無法回應，請稍後再試。');
    await expect(retry(dialog)).toBeVisible();
    expect(await fragmentCalls(page, 'broken')).toHaveLength(1);
    await retry(dialog).click();
    await expect.poll(async () => (await fragmentCalls(page, 'broken')).length).toBe(2);
    await expect(retry(dialog)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(retry(dialog)).toBeVisible();
    expect(await fragmentCalls(page, 'broken')).toHaveLength(3);
  });

  const failing: [string, string, string, RegExp][] = [
    ['404', '延遲視窗（404）', 'missing', /找不到/],
    ['an invalid fragment', '延遲視窗（內容無效）', 'invalid', /無法載入這個內容。/],
  ];
  for (const [what, label, route, text] of failing) {
    test(`${what} shows an error with retry; the dialog closes; reopening refetches`, async ({
      page,
    }) => {
      await open(page);
      const trigger = page.getByRole('button', { name: label, exact: true });
      await trigger.click();
      const dialog = dialogNamed(page, label);
      await expect(dialog.getByRole('alert')).toContainText(text);
      await expect(retry(dialog)).toBeVisible();
      expect(await fragmentCalls(page, route)).toHaveLength(1);
      await retry(dialog).click();
      await expect.poll(async () => (await fragmentCalls(page, route)).length).toBe(2);
      await expect(retry(dialog)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
      await trigger.click();
      await expect(retry(dialog)).toBeVisible();
      expect(await fragmentCalls(page, route)).toHaveLength(3);
    });
  }

  test('a route that never answers times out into an error with retry; closing aborts; reopening refetches', async ({
    page,
  }) => {
    await open(page);
    const label = '延遲視窗（沒有回應）';
    const trigger = page.getByRole('button', { name: label, exact: true });
    const loading = (dialog: Locator) => dialog.getByRole('status', { name: '載入中' });
    await trigger.click();
    const dialog = dialogNamed(page, label);
    await expect(loading(dialog)).toBeVisible();
    // The demo shortens the timeout (PAGE_DEMO_TIMEOUT_MS, 3 s); then the request is aborted.
    await expect(dialog.getByRole('alert')).toHaveText('伺服器太久沒有回應，請再試一次。', {
      timeout: 10_000,
    });
    await expect(retry(dialog)).toBeVisible();
    await expect(loading(dialog)).toHaveCount(0);
    expect(await fragmentCalls(page, 'hang')).toHaveLength(1);
    await expect.poll(async () => (await calls(page, 'abort')).length).toBe(1);
    // Retry asks again; closing while it loads aborts that request too.
    await retry(dialog).click();
    await expect(loading(dialog)).toBeVisible();
    await expect.poll(async () => (await fragmentCalls(page, 'hang')).length).toBe(2);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect.poll(async () => (await calls(page, 'abort')).length).toBe(2);
    await trigger.click();
    await expect(loading(dialog)).toBeVisible();
    expect(await fragmentCalls(page, 'hang')).toHaveLength(3);
    // The close button works while it is still loading, and aborts again.
    await dialog.getByRole('button', { name: '關閉' }).click();
    await expect(dialog).toBeHidden();
    await expect.poll(async () => (await calls(page, 'abort')).length).toBe(3);
  });

  test('a DialogTable pages over three pages and its pager survives a failed page', async ({
    page,
  }) => {
    await open(page);
    const trigger = page.getByRole('button', { name: '發票清單', exact: true });
    await trigger.click();
    const dialog = dialogNamed(page, '發票清單');
    const next = dialog.getByRole('button', { name: '下一頁', exact: true });
    const previous = dialog.getByRole('button', { name: '上一頁', exact: true });
    await expect(dialog.getByText('INV-1001')).toBeVisible();
    await expect(dialog.getByRole('row')).toHaveCount(11);
    await expect(previous).toBeDisabled();
    await next.click();
    await expect(dialog.getByText('INV-1011')).toBeVisible();
    await expect(dialog.getByText('第 2 頁')).toBeVisible();
    // Page 3 fails the first time.
    await next.click();
    await expect(retry(dialog)).toBeVisible();
    await expect(next).toBeDisabled();
    await expect(previous).toBeEnabled();
    await previous.click();
    await expect(dialog.getByText('INV-1011')).toBeVisible();
    await next.click();
    await expect(dialog.getByText('INV-1021')).toBeVisible();
    await expect(dialog.getByRole('row')).toHaveCount(6);
    await expect(next).toBeDisabled();
    const pages = (await calls(page, 'request')).filter((line) => line.includes('/invoices'));
    expect(pages.map((line) => line.replace(/^request GET .*page=/, ''))).toEqual([
      '1',
      '2',
      '3',
      '2',
      '3',
    ]);
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  });

  test('a form dialog shows server errors and reloads the page after saving', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: '預設收合', exact: true }).click();
    await expect(page.getByText('已新增的標籤：0')).toBeVisible();
    await page.getByRole('button', { name: '新增標籤', exact: true }).click();
    const dialog = dialogNamed(page, '新增標籤');
    const label = dialog.getByRole('textbox', { name: '標籤名稱' });
    await label.fill('error');
    await dialog.getByRole('button', { name: '儲存標籤' }).click();
    await expect(dialog.getByText('這個標籤已經存在。', { exact: true })).toBeVisible();
    await label.fill('春季');
    await dialog.getByRole('button', { name: '儲存標籤' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('已新增的標籤：1')).toBeVisible();
    expect(await calls(page, 'reload')).toHaveLength(1);
  });

  test('Defect C: the opened form dialog shows no error until its empty required field is left', async ({
    page,
  }) => {
    await open(page);
    await page.getByRole('button', { name: '預設收合', exact: true }).click();
    await page.getByRole('button', { name: '新增標籤', exact: true }).click();
    const dialog = dialogNamed(page, '新增標籤');
    const label = dialog.getByRole('textbox', { name: '標籤名稱' });
    await expect(label).toBeFocused();
    await animationsIdle(page);
    await expect(label).toBeFocused();
    await expect(dialog.locator('[aria-invalid="true"]')).toHaveCount(0);
    await expect(dialog.getByText(/個欄位需要修正/)).toHaveCount(0);
    await expect(dialog.getByText('請填寫標籤名稱。', { exact: true })).toHaveCount(0);
    await page.keyboard.press('Tab');
    await expect(label).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog.getByText('請填寫標籤名稱。', { exact: true }).first()).toBeVisible();
  });
});

test.describe('Review Focus 1: the Grid in the second tab', () => {
  const search = (page: Page) => page.getByPlaceholder('搜尋訂單編號或客戶');
  const currentPage = (page: Page) =>
    page.getByRole('tabpanel').locator('nav [aria-current="page"]');
  const rowTexts = async (page: Page) => gridRows(page).allTextContents();
  const header = (page: Page) => page.getByRole('columnheader', { name: /^訂單編號/ });

  test('a deep link to page 2 shows page-2 rows, not page 1', async ({ page }) => {
    await open(page, 'light', `${GRID_PATH}?page=2#tabs=second`);
    await expect(tab(page, /訂單列表/)).toHaveAttribute('aria-selected', 'true');
    await expect(currentPage(page)).toHaveAccessibleName('第 2 頁');
    await expect(gridRows(page)).toHaveCount(10);
    const second = await rowTexts(page);
    expect(await calls(page, 'visit')).toEqual([]);
    await page.getByRole('tabpanel').locator('[aria-label="第 1 頁"]').click();
    await expect(currentPage(page)).toHaveAccessibleName('第 1 頁');
    const first = await rowTexts(page);
    expect(first).toHaveLength(10);
    // Page 1 and page 2 share no row.
    expect(first.filter((text) => second.includes(text))).toEqual([]);
  });

  test('filter + page + hash survive sorting, tab switches and a remount of the demo page', async ({
    page,
  }) => {
    // q=4 matches 13 orders: two pages (10 + 3).
    await open(page, 'light', `${GRID_PATH}?q=4&page=2#tabs=second`);
    await expect(tab(page, /訂單列表/)).toHaveAttribute('aria-selected', 'true');
    await expect(search(page)).toHaveValue('4');
    await expect(currentPage(page)).toHaveAccessibleName('第 2 頁');
    await expect(gridRows(page)).toHaveCount(3);

    // Sorting keeps the hash, the filter and the page.
    await header(page).getByRole('button').click();
    await expect(header(page)).toHaveAttribute('aria-sort', 'ascending');
    await expect(addressOf(page)).toContainText('#tabs=second');
    await expect(addressOf(page)).toContainText('q=4');
    await expect(gridRows(page)).not.toHaveCount(0);
    const sorted = await rowTexts(page);

    // Switching tabs keeps the query; coming back shows the Grid as the address says.
    await tab(page, /嵌入表單/).click();
    await expect(addressOf(page)).toContainText('q=4');
    await expect(addressOf(page)).toContainText('#tabs=first');
    await tab(page, /訂單列表/).click();
    expect(await rowTexts(page)).toEqual(sorted);
    await expect(search(page)).toHaveValue('4');

    // A remount of the demo page over the same memory adapter (not a browser reload).
    await reload(page);
    await expect(tab(page, /訂單列表/)).toHaveAttribute('aria-selected', 'true');
    await expect(search(page)).toHaveValue('4');
    await expect(header(page)).toHaveAttribute('aria-sort', 'ascending');
    expect(await rowTexts(page)).toEqual(sorted);

    // A real browser reload: the demo keeps its address in the browser URL, so it reopens there.
    await page.reload();
    await expect(page.getByTestId('pg-page')).toBeVisible();
    await expect(tab(page, /訂單列表/)).toHaveAttribute('aria-selected', 'true');
    await expect(search(page)).toHaveValue('4');
    await expect(header(page)).toHaveAttribute('aria-sort', 'ascending');
    await expect(addressOf(page)).toContainText('#tabs=second');
    expect(await rowTexts(page)).toEqual(sorted);
  });

  test('filtering again from a deep link keeps the hash and resets the page', async ({ page }) => {
    await open(page, 'light', `${GRID_PATH}?page=2#tabs=second`);
    await search(page).fill('ORD-261004');
    await search(page).press('Enter');
    await expect(gridRows(page)).toHaveCount(9);
    await expect(addressOf(page)).toContainText('#tabs=second');
    await expect(addressOf(page)).toContainText('q=ORD-261004');
    await expect(addressOf(page)).not.toContainText('page=2');
  });

  test('an unknown tab key selects the first tab', async ({ page }) => {
    await open(page, 'light', `${GRID_PATH}#tabs=nope`);
    await expect(tab(page, /嵌入表單/)).toHaveAttribute('aria-selected', 'true');
  });
});

test.describe('Review Focus 2: two embedded forms with the same field name', () => {
  const group = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
  const nameField = (scope: Locator) => scope.getByRole('textbox', { name: '名稱', exact: true });
  const noteField = (scope: Locator) => scope.getByRole('textbox', { name: '備註', exact: true });

  test('an invalid first form errors alone and the second keeps its unsaved values', async ({
    page,
  }) => {
    await open(page);
    const create = group(page, '新增分類');
    const edit = group(page, '編輯分類');
    await nameField(edit).fill('編輯中的名稱');
    await noteField(edit).fill('尚未儲存的備註');
    const address = (await addressOf(page).textContent()) ?? '';
    const before = await logOf(page);

    await nameField(create).fill('error');
    await create.getByRole('button', { name: '建立分類' }).click();
    await expect(create.getByText('此名稱已被使用。', { exact: true })).toBeVisible();
    await expect(page.getByText('此名稱已被使用。', { exact: true })).toHaveCount(1);
    await expect(edit.getByText('此名稱已被使用。', { exact: true })).toHaveCount(0);
    await expect(nameField(edit)).toHaveValue('編輯中的名稱');
    await expect(noteField(edit)).toHaveValue('尚未儲存的備註');
    // The page URL is unchanged and nothing but the submit ran (no visit, no reload).
    await expect(addressOf(page)).toHaveText(address);
    const added = (await logOf(page)).slice(before.length);
    expect(added).toEqual(['request POST /admin/page-demo/forms/create']);
  });

  test('Enter submits from a single-line input, only the submitted form resets, Ctrl/Cmd+Enter submits from a textarea', async ({
    page,
  }) => {
    await open(page);
    const create = group(page, '新增分類');
    const edit = group(page, '編輯分類');
    // Plain Enter in a textarea adds a line and sends nothing.
    await noteField(edit).fill('第一行');
    await noteField(edit).press('Enter');
    await noteField(edit).type('第二行');
    expect(await calls(page, 'request')).toEqual([]);
    await nameField(edit).fill('編輯草稿');

    await nameField(create).fill('春季分類');
    await nameField(create).press('Enter');
    await expect(nameField(create)).toHaveValue('');
    expect(await calls(page, 'reload')).toHaveLength(1);
    // The form started over with focus on its first field, ready for the next entry.
    await expect(nameField(create)).toBeFocused();
    // The submitted form started over; the other kept its draft.
    await expect(nameField(edit)).toHaveValue('編輯草稿');
    await expect(noteField(edit)).toHaveValue('第一行\n第二行');
    // The saved name shows in the collapsed card once the page reloaded.
    await page.getByRole('button', { name: '預設收合', exact: true }).click();
    await expect(page.getByText('已建立的分類：春季分類')).toBeVisible();

    // Now the other way round: the first form keeps an unsaved draft while the second saves.
    await nameField(create).fill('甲草稿');
    await noteField(edit).press('ControlOrMeta+Enter');
    await expect.poll(async () => (await calls(page, 'reload')).length).toBe(2);
    expect(await calls(page, 'request')).toContain('request PUT /admin/page-demo/forms/7');
    await expect(nameField(create)).toHaveValue('甲草稿');
    await expect(nameField(edit)).toHaveValue('編輯草稿');
  });
});

test.describe('an embedded form with followAfter', () => {
  test('goes to the edit URL it declares after saving, instead of reloading', async ({ page }) => {
    await open(page);
    const follow = page.getByRole('group', { name: '快速建立分類', exact: true });
    const before = await logOf(page);
    await follow.getByRole('textbox', { name: '名稱', exact: true }).fill('冬季分類');
    await follow.getByRole('button', { name: '建立並前往編輯' }).click();
    await expect(page.getByText('已前往分類 #101 的編輯位址', { exact: false })).toBeVisible();
    await expect(addressOf(page)).toHaveText('/admin/page-demo?category=101');
    const added = (await logOf(page)).slice(before.length);
    expect(added).toEqual([
      'request POST /admin/page-demo/forms/follow',
      'visit /admin/page-demo?category=101',
    ]);
  });
});

test.describe('Review Focus 6: a table of 500 rows stays out of the way until its tab opens', () => {
  /** Within the suite's usual expect timeout (5 s); a regression to seconds of layout would fail. */
  const BUDGET_MS = 3000;

  test('it is not in the DOM at load, then renders and responds within the budget', async ({
    page,
  }) => {
    await open(page);
    await expect(page.getByText('示範品項 500', { exact: true })).toHaveCount(0);
    expect(await page.locator('tr').count()).toBeLessThan(60);
    // Arrow keys move focus on a timer, so wait for each step before pressing again.
    await tab(page, /嵌入表單/).focus();
    const started = Date.now();
    await page.keyboard.press('ArrowRight');
    await expect(tab(page, /訂單列表/)).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(tab(page, /大量資料/)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('tabpanel').getByRole('row')).toHaveCount(501, {
      timeout: BUDGET_MS,
    });
    // One more frame, then a real interaction: the page answers.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0))),
    );
    await tab(page, /嵌入表單/).click();
    await expect(tab(page, /嵌入表單/)).toHaveAttribute('aria-selected', 'true');
    expect(Date.now() - started).toBeLessThan(BUDGET_MS);
    // Going back unmounts nothing it should keep, and the big table is still reachable.
    await tab(page, /大量資料/).click();
    await expect(page.getByText('示範品項 500', { exact: true })).toBeVisible();
  });
});

test.describe('layout at 390 px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('no horizontal page scroll on any tab, with a dialog open or the cards open', async ({
    page,
  }) => {
    await open(page);
    expect(await noHorizontalScroll(page)).toBe(true);
    // Rows stack: the two columns of the first row sit one under the other.
    const left = await page.getByRole('button', { name: '說明卡片', exact: true }).boundingBox();
    const right = await page.getByRole('button', { name: '預設收合', exact: true }).boundingBox();
    expect(left && right && right.y > left.y).toBe(true);
    expect(Math.abs((left?.x ?? 0) - (right?.x ?? 99))).toBeLessThan(2);
    for (const name of [/訂單列表/, /大量資料/, /嵌入表單/]) {
      await tab(page, name).click();
      await animationsIdle(page);
      expect(await noHorizontalScroll(page), String(name)).toBe(true);
    }
    await tab(page, /大量資料/).click();
    // The wide table scrolls inside its own box.
    const box = page.getByRole('tabpanel').getByRole('group', { name: '表格' });
    expect(
      await box.evaluate((el) => ({
        overflowX: getComputedStyle(el).overflowX,
        inside: el.getBoundingClientRect().right <= document.documentElement.clientWidth,
      })),
    ).toEqual({ overflowX: 'auto', inside: true });
    await page.getByRole('button', { name: '發票清單', exact: true }).click();
    await expect(dialogNamed(page, '發票清單').getByText('INV-1001')).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
  });

  test('axe is clean at 390 px', async ({ page }) => {
    await open(page);
    await expectNoViolations(page, '390 default');
  });
});

test.describe('axe', () => {
  for (const scheme of SCHEMES) {
    test(`default tab, ${scheme}`, async ({ page }) => {
      await open(page, scheme);
      await expectNoViolations(page, `${scheme} default`);
    });

    test(`Grid tab and the large table, ${scheme}`, async ({ page }) => {
      await open(page, scheme, `${GRID_PATH}#tabs=second`);
      await expect(gridRows(page)).toHaveCount(10);
      await expectNoViolations(page, `${scheme} grid tab`);
      await tab(page, /大量資料/).click();
      await expect(page.getByText('示範品項 500', { exact: true })).toBeVisible();
      await expectNoViolations(page, `${scheme} large table`);
    });

    test(`open dropdown menu, ${scheme}`, async ({ page }) => {
      await open(page, scheme);
      await page.getByRole('button', { name: '更多', exact: true }).click();
      await expect(page.getByRole('menu')).toBeVisible();
      // The whole page minus what the open (modal) menu hides from assistive tech; while it is open
      // the page-structure rules cannot hold (same switch as the grid row menu in a11y.spec.ts).
      await expectNoViolations(page, `${scheme} menu`, {
        exclude: '[aria-hidden="true"], [inert]',
        disableRules: ['landmark-one-main', 'page-has-heading-one', 'region'],
      });
    });

    test(`tooltip, lazy dialog and error dialog, ${scheme}`, async ({ page }) => {
      await open(page, scheme);
      await page.getByText('把游標移上來，或用 Tab 聚焦這段文字，會出現提示。').focus();
      await expect(page.getByText('這是行內文字上的提示，按 Esc 可隱藏。').first()).toBeVisible();
      // The floating hint is portalled outside every landmark and Radix adds a visually hidden
      // role=tooltip copy of its text; both are left out, the page around them is checked.
      await expectNoViolations(page, `${scheme} tooltip`, {
        exclude: '[data-radix-popper-content-wrapper]',
      });
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: '延遲視窗', exact: true }).click();
      await expect(page.getByText('這段內容在打開視窗時才向伺服器取得。')).toBeVisible();
      await expectNoViolations(page, `${scheme} lazy dialog`);
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: '延遲視窗（載入失敗）' }).click();
      await expect(retry(dialogNamed(page, '載入失敗的視窗'))).toBeVisible();
      await expectNoViolations(page, `${scheme} error dialog`);
    });

    test(`form errors and the table dialog, ${scheme}`, async ({ page }) => {
      await open(page, scheme);
      const create = page.getByRole('group', { name: '新增分類', exact: true });
      await create.getByRole('textbox', { name: '名稱', exact: true }).fill('error');
      await create.getByRole('button', { name: '建立分類' }).click();
      await expect(create.getByText('此名稱已被使用。', { exact: true })).toBeVisible();
      await expectNoViolations(page, `${scheme} form error`);
      await page.getByRole('button', { name: '發票清單', exact: true }).click();
      await expect(dialogNamed(page, '發票清單').getByText('INV-1001')).toBeVisible();
      await expectNoViolations(page, `${scheme} table dialog`);
    });
  }
});

// Linux baselines are generated in CI (update-snapshots workflow); do not commit darwin ones.
const SHOTS: [Scheme, number][] = [
  ['light', 1440],
  ['dark', 390],
];
for (const [scheme, width] of SHOTS) {
  test.describe(`page screenshots ${scheme} ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    test(`page demo (${scheme}, ${width})`, async ({ page }) => {
      await open(page, scheme);
      expect(await noHorizontalScroll(page)).toBe(true);
      await animationsIdle(page);
      await expect(page.getByRole('main')).toHaveScreenshot(`page-demo-${scheme}-${width}.png`);
    });
  });
}
