import { createRequire } from 'node:module';
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { animationsIdle, test as base, expect, SCHEMES, type Scheme, storeScheme } from './support';

/*
 * Real-browser tests of the list-tools demos (batch 3-8):
 * - #/list-tools: a custom page whose embedded Grid (second tab) has every toolbar node kind and
 *   every row-tool kind;
 * - #/list-layout: fixed columns, column groups, a tree column, drag ordering, inline edit,
 *   selection, row actions and tools, and an expandable column at once, plus brume-react
 *   DataTables with the same header in the loading and empty states;
 * - #/list-unsafe: a hand-written schema with markup in labels and unsafe URLs.
 * Each demo talks to an in-page fake server whose 請求紀錄 lists what the page asked its host to do.
 * Nothing may leave localhost (new tabs included).
 */

const require = createRequire(import.meta.url);

/**
 * Guards every test: a request to another origin (in any tab) is aborted and recorded, and must not
 * happen; no uncaught exception, "Unhandled" or ResizeObserver-loop message; no `alert()` and no
 * markup from the demo data ever runs (`window.__pwned` stays unset).
 */
const test = base.extend<{ guard: undefined }>({
  guard: [
    async ({ page, context, baseURL }, use) => {
      const origin = baseURL ? new URL(baseURL).origin : 'http://localhost';
      const external: string[] = [];
      const problems: string[] = [];
      await context.route('**/*', (route) => {
        const url = route.request().url();
        if (/^(data|blob|about):/.test(url) || new URL(url).origin === origin)
          return route.fallback();
        external.push(url);
        return route.abort('blockedbyclient');
      });
      page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
      page.on('console', (message) => {
        if (/unhandled|ResizeObserver loop/i.test(message.text()))
          problems.push(`console: ${message.text()}`);
      });
      page.on('dialog', (dialog) => {
        problems.push(`native dialog: ${dialog.message()}`);
        void dialog.dismiss();
      });
      await use(undefined);
      expect(external, 'requests that left localhost').toEqual([]);
      expect(problems, 'uncaught errors, loops or native dialogs').toEqual([]);
      expect(await page.evaluate(() => (window as { __pwned?: unknown }).__pwned)).toBeUndefined();
    },
    { auto: true },
  ],
});

const TOOLS = '/admin/list-tools';
const GRID_TAB = `${TOOLS}#tabs=second`;
const RF3_URL = `${TOOLS}?filter[status]=paid&page=2#tabs=second`;
const RF4_URL = `${TOOLS}?filter[status]=paid&sort=-amount&page=3#tabs=second`;

async function settle(page: Page, scheme: Scheme): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await animationsIdle(page);
}

async function openTools(page: Page, at = GRID_TAB, scheme: Scheme = 'light'): Promise<void> {
  await storeScheme(page, scheme);
  await page.goto(`/#/list-tools?at=${encodeURIComponent(at)}`);
  await expect(page.getByTestId('pg-list-tools')).toBeVisible();
  await expect(page.getByRole('heading', { name: '列表工具', level: 1 })).toBeVisible();
  if (at.includes('#tabs=second')) await expect(gridRows(page).first()).toBeVisible();
  await settle(page, scheme);
}

async function openRoute(page: Page, name: string, scheme: Scheme = 'light'): Promise<void> {
  await storeScheme(page, scheme);
  await page.goto(`/#/${name}`);
  await expect(page.getByTestId(`pg-${name}`)).toBeVisible();
  await expect(page.locator(`[data-testid$="-grid"] tbody tr`).first()).toBeVisible();
  await settle(page, scheme);
}

const addressOf = (page: Page) => page.getByTestId('list-tools-url').first();
const logOf = async (page: Page, scope?: Locator): Promise<string[]> =>
  // A CSS locator: while a dialog is open the page behind it is hidden from role queries.
  (await (scope ?? page).getByTestId('list-tools-log').first().locator('li').allTextContents()).map(
    (line) => line.trim(),
  );
const calls = async (page: Page, kind: string): Promise<string[]> =>
  (await logOf(page)).filter((line) => line === kind || line.startsWith(`${kind} `));
const gridRows = (page: Page) => page.locator('main table tbody tr:not([data-expansion])');
const rowOf = (page: Page, no: string) => gridRows(page).filter({ hasText: no });
const moreButton = (page: Page, no: string) =>
  page.getByRole('button', { name: `${no} 的更多操作`, exact: true });
const dialogNamed = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });
const currentPage = (page: Page) => page.getByRole('tabpanel').locator('nav [aria-current="page"]');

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
async function tabTo(page: Page, target: Locator, maxTabs = 150): Promise<void> {
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error(`Could not reach ${target} within ${maxTabs} Tab presses.`);
}

/** Opens a row's ⋯ menu from the keyboard (the button may sit outside the visible cell). */
async function openRowMenu(page: Page, no: string): Promise<Locator> {
  await moreButton(page, no).focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  return menu;
}

/** Moves the highlight in the open menu down to `name` and presses Enter. */
async function chooseFromMenu(page: Page, menu: Locator, name: string): Promise<void> {
  const item = menu.getByRole('menuitem', { name, exact: true });
  const focused = () => page.evaluate(() => document.activeElement?.textContent ?? '');
  for (let i = 0; i < 12; i++) {
    if (await item.evaluate((el) => el === document.activeElement)) break;
    const before = await focused();
    await page.keyboard.press('ArrowDown');
    // Radix moves the highlight after the key event: wait for it before pressing again.
    await expect.poll(focused).not.toBe(before);
  }
  await expect(item).toBeFocused();
  await page.keyboard.press('Enter');
}

/** Starts recording every focusin/focusout (with the target's id) in the page. */
async function recordFocusMoves(page: Page): Promise<void> {
  await page.evaluate(() => {
    const moves: string[] = [];
    (window as { __focusMoves?: string[] }).__focusMoves = moves;
    for (const type of ['focusin', 'focusout'] as const)
      document.addEventListener(
        type,
        (e) => moves.push(`${type} #${(e.target as Element).id}`),
        true,
      );
  });
}

const focusMoves = (page: Page): Promise<string[]> =>
  page.evaluate(() => [...((window as { __focusMoves?: string[] }).__focusMoves ?? [])]);

/** True when every element in `locators` follows the previous one in document order. */
async function inDocumentOrder(locators: Locator[]): Promise<boolean> {
  const handles = await Promise.all(locators.map((l) => l.elementHandle()));
  for (let i = 1; i < handles.length; i++) {
    const [a, b] = [handles[i - 1], handles[i]];
    if (!a || !b) return false;
    const follows = await a.evaluate(
      (x, y) => Boolean(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING),
      b,
    );
    if (!follows) return false;
  }
  return true;
}

// ─── #/list-tools: toolbar ─────────────────────────────────────────────────

test.describe('toolbar tools', () => {
  test('draws the declared tools in order, then the column toggle and refresh', async ({
    page,
  }) => {
    await openTools(page);
    const main = page.locator('main');
    const tools = [
      main.getByRole('button', { name: '同步金流', exact: true }),
      main.getByRole('button', { name: '更多工具', exact: true }),
      main.getByRole('link', { name: '新增訂單', exact: true }),
      main.getByRole('button', { name: '欄位說明', exact: true }),
      main.getByRole('button', { name: '本月摘要', exact: true }),
      main.getByRole('button', { name: '新增標籤', exact: true }),
      main.getByRole('button', { name: '發票清單', exact: true }),
      main.getByRole('button', { name: '顯示欄位', exact: true }),
    ];
    for (const tool of tools) await expect(tool).toBeVisible();
    expect(await inDocumentOrder(tools)).toBe(true);
    // No fragment, form or invoice request at load: dialogs fetch when they open.
    expect((await calls(page, 'request')).filter((line) => !line.includes('_brume'))).toEqual([]);
  });

  test('the link button shows its icon before the label and visits in-app', async ({ page }) => {
    await openTools(page);
    const create = page.locator('main').getByRole('link', { name: '新增訂單', exact: true });
    await expect(create).toHaveAttribute('href', `${TOOLS}/create`);
    expect(await create.evaluate((a) => a.firstElementChild?.tagName.toLowerCase() === 'svg')).toBe(
      true,
    );
    await create.click();
    await expect.poll(() => calls(page, 'visit')).toEqual([`visit ${TOOLS}/create`]);
    await expect(page.getByTestId('pg-list-tools')).toBeVisible();
  });

  test('dropdown links: a same-origin item visits in-app, the new-tab item opens a tab', async ({
    page,
    context,
  }) => {
    await openTools(page);
    const trigger = page.locator('main').getByRole('button', { name: '更多工具', exact: true });
    await trigger.click();
    await page.getByRole('menuitem', { name: '使用說明' }).click();
    await expect.poll(() => calls(page, 'visit')).toEqual(['visit /admin/help']);
    await trigger.click();
    const popup = context.waitForEvent('page');
    await page.getByRole('menuitem', { name: /月報/ }).click();
    const tab = await popup;
    await expect.poll(() => tab.url()).toContain('/reports/monthly.pdf');
    await tab.close();
    expect(await calls(page, 'visit')).toEqual(['visit /admin/help']);
  });

  test('dropdown link items are real links: <a href>, the new-tab one with target and rel', async ({
    page,
  }) => {
    await openTools(page);
    await page.locator('main').getByRole('button', { name: '更多工具', exact: true }).click();
    const help = page.getByRole('menuitem', { name: '使用說明', exact: true });
    expect(await help.evaluate((el) => el.tagName)).toBe('A');
    await expect(help).toHaveAttribute('href', '/admin/help');
    await expect(help).not.toHaveAttribute('target', /.*/);
    const monthly = page.getByRole('menuitem', { name: /月報/ });
    expect(await monthly.evaluate((el) => el.tagName)).toBe('A');
    await expect(monthly).toHaveAttribute('href', '/reports/monthly.pdf');
    await expect(monthly).toHaveAttribute('target', '_blank');
    await expect(monthly).toHaveAttribute('rel', 'noopener noreferrer');
    // The action items stay plain menu items.
    expect(
      await page.getByRole('menuitem', { name: '封存已退款訂單' }).evaluate((el) => el.tagName),
    ).not.toBe('A');
  });

  test('Review Focus 3, keyboard: dropdown → confirm, dropdown → action form; the Grid reloads on the same page with query and hash', async ({
    page,
  }) => {
    await openTools(page, RF3_URL);
    await expect(currentPage(page)).toHaveAccessibleName('第 2 頁');
    const firstRows = await gridRows(page).allTextContents();
    const trigger = page.locator('main').getByRole('button', { name: '更多工具', exact: true });
    await tabTo(page, trigger);
    await page.keyboard.press('Enter');
    let menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: '使用說明' })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: /月報/ })).toBeVisible();
    await chooseFromMenu(page, menu, '封存已退款訂單');
    const confirm = page.getByRole('alertdialog', { name: '封存已退款的訂單？' });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: '封存', exact: true }).click();
    await expect(confirm).toBeHidden();
    await expect(page.getByText('已封存 7 筆已退款訂單')).toBeVisible();
    await expect.poll(() => calls(page, 'reload')).toHaveLength(1);
    expect(await calls(page, 'request')).toContain(
      'request POST /admin/list-tools/_brume/actions/archive',
    );
    await expect(page.getByText('最近執行：封存 7 筆已退款訂單')).toBeVisible();
    await expect(addressOf(page)).toHaveText(RF3_URL);
    await expect(currentPage(page)).toHaveAccessibleName('第 2 頁');
    expect(await gridRows(page).allTextContents()).toEqual(firstRows);

    // The confirm handed focus back to the dropdown's trigger.
    await expect(trigger).toBeFocused();
    // The action form, still from the keyboard.
    await page.keyboard.press('Enter');
    menu = page.getByRole('menu');
    await chooseFromMenu(page, menu, '通知客戶');
    const form = dialogNamed(page, '通知客戶');
    await expect(form).toBeVisible();
    const message = form.getByRole('textbox', { name: '通知內容' });
    await expect(message).toBeFocused();
    await page.keyboard.type('error');
    await form.getByRole('button', { name: '送出通知' }).click();
    await expect(form.getByText('通知內容不能是 error。', { exact: true })).toBeVisible();
    await message.fill('十二月出貨提醒');
    // Tab on to the submit button and press it.
    const submit = form.getByRole('button', { name: '送出通知' });
    await tabTo(page, submit, 10);
    await page.keyboard.press('Enter');
    await expect(form).toBeHidden();
    // The action form hands focus back to the dropdown's trigger.
    await expect(trigger).toBeFocused();
    await expect(page.getByText('通知已送出')).toBeVisible();
    await expect.poll(() => calls(page, 'reload')).toHaveLength(2);
    await expect(page.getByText('最近執行：通知客戶：十二月出貨提醒')).toBeVisible();
    await expect(addressOf(page)).toHaveText(RF3_URL);
    await expect(currentPage(page)).toHaveAccessibleName('第 2 頁');
    expect(await calls(page, 'visit')).toEqual([]);
  });

  test('Defect A: a dropdown action with confirm and form asks first; cancel aborts, confirm opens the form; focus ends on the trigger', async ({
    page,
  }) => {
    await openTools(page);
    const trigger = page.locator('main').getByRole('button', { name: '更多工具', exact: true });
    await trigger.focus();
    // Cancel the confirm: no form, nothing sent, focus back on the trigger.
    await page.keyboard.press('Enter');
    await chooseFromMenu(page, page.getByRole('menu'), '補發收據');
    let confirm = page.getByRole('alertdialog', { name: '補發本月的電子收據？' });
    await expect(confirm).toBeVisible();
    await expect(dialogNamed(page, '補發原因')).toHaveCount(0);
    await confirm.getByRole('button', { name: '取消', exact: true }).click();
    await expect(confirm).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(dialogNamed(page, '補發原因')).toHaveCount(0);
    expect((await calls(page, 'request')).filter((line) => line.includes('reissue'))).toEqual([]);
    // Confirm: the form opens on its empty required field, untouched, then posts.
    await page.keyboard.press('Enter');
    await chooseFromMenu(page, page.getByRole('menu'), '補發收據');
    confirm = page.getByRole('alertdialog', { name: '補發本月的電子收據？' });
    await recordFocusMoves(page);
    await confirm.getByRole('button', { name: '繼續', exact: true }).click();
    const form = dialogNamed(page, '補發原因');
    const reason = form.getByRole('textbox', { name: '原因' });
    await expect(reason).toBeFocused();
    await animationsIdle(page);
    await expect(reason).toBeFocused();
    // The closing confirm never takes focus back out of the form.
    const id = await reason.getAttribute('id');
    expect((await focusMoves(page)).filter((move) => move.endsWith(` #${id}`))).toEqual([
      `focusin #${id}`,
    ]);
    await expect(form.locator('[aria-invalid="true"]')).toHaveCount(0);
    await page.keyboard.type('客戶遺失');
    await form.getByRole('button', { name: '補發', exact: true }).click();
    await expect(form).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(page.getByText('最近執行：補發收據：客戶遺失')).toBeVisible();
    expect((await calls(page, 'request')).filter((line) => line.includes('reissue'))).toEqual([
      'request POST /admin/list-tools/_brume/actions/reissue',
    ]);
  });

  for (const [answer, button] of [
    ['confirmed', '封存'],
    ['cancelled', '取消'],
  ] as const) {
    test(`after a ${answer} dropdown action, focus returns to the dropdown trigger`, async ({
      page,
    }) => {
      await openTools(page);
      const trigger = page.locator('main').getByRole('button', { name: '更多工具', exact: true });
      await trigger.focus();
      await page.keyboard.press('Enter');
      await chooseFromMenu(page, page.getByRole('menu'), '封存已退款訂單');
      const confirm = page.getByRole('alertdialog', { name: '封存已退款的訂單？' });
      await confirm.getByRole('button', { name: button, exact: true }).focus();
      await page.keyboard.press('Enter');
      await expect(confirm).toBeHidden();
      await expect(trigger).toBeFocused();
      expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe(
        '更多工具',
      );
      await expect
        .poll(async () => (await calls(page, 'request')).filter((l) => l.includes('/actions/')))
        .toEqual(
          answer === 'confirmed' ? ['request POST /admin/list-tools/_brume/actions/archive'] : [],
        );
      // Focus stays on the trigger once the confirmed action has reloaded the Grid.
      await expect(trigger).toBeFocused();
    });
  }

  test('a static modal sends nothing and hands focus back on Esc', async ({ page }) => {
    await openTools(page);
    const trigger = page.locator('main').getByRole('button', { name: '欄位說明', exact: true });
    const before = (await calls(page, 'request')).length;
    await trigger.click();
    const dialog = dialogNamed(page, '欄位說明');
    await expect(dialog.getByText('金額含稅；備註可直接在列表上修改。')).toBeVisible();
    expect(await calls(page, 'request')).toHaveLength(before);
    await expect(async () => {
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden({ timeout: 700 });
    }).toPass({ timeout: 5000 });
    await expect(trigger).toBeFocused();
  });

  test('a lazy modal fetches the fragment on every opening', async ({ page }) => {
    await openTools(page);
    const trigger = page.locator('main').getByRole('button', { name: '本月摘要', exact: true });
    const summary = async () =>
      (await calls(page, 'request')).filter((line) => line.endsWith('/fragments/summary'));
    expect(await summary()).toEqual([]);
    await trigger.click();
    const dialog = dialogNamed(page, '本月摘要');
    await expect(dialog.getByText('已付款 21 筆', { exact: false })).toBeVisible();
    expect(await summary()).toHaveLength(1);
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(dialog.getByText('已付款 21 筆', { exact: false })).toBeVisible();
    expect(await summary()).toHaveLength(2);
  });

  test('the form dialog shows a server error, saves, and the Grid reloads in place', async ({
    page,
  }) => {
    await openTools(page);
    const trigger = page.locator('main').getByRole('button', { name: '新增標籤', exact: true });
    await trigger.click();
    const dialog = dialogNamed(page, '新增標籤');
    const label = dialog.getByRole('textbox', { name: '標籤名稱' });
    await dialog.getByRole('textbox', { name: '標籤代碼' }).fill('SP');
    await label.fill('error');
    await dialog.getByRole('button', { name: '儲存標籤' }).click();
    await expect(dialog.getByText('這個標籤已經存在。', { exact: true })).toBeVisible();
    await label.fill('春季');
    await dialog.getByRole('button', { name: '儲存標籤' }).click();
    await expect(dialog).toBeHidden();
    await expect.poll(() => calls(page, 'reload')).toHaveLength(1);
    await expect(addressOf(page)).toHaveText(GRID_TAB);
    await page.locator('main').getByRole('button', { name: '本月摘要', exact: true }).click();
    await expect(dialogNamed(page, '本月摘要').getByText('已新增的標籤：春季')).toBeVisible();
  });

  test('Defect C: opening the form dialog focuses the empty required field once and shows no error until it is left', async ({
    page,
  }) => {
    await openTools(page);
    await recordFocusMoves(page);
    const trigger = page.locator('main').getByRole('button', { name: '新增標籤', exact: true });
    await trigger.click();
    const dialog = dialogNamed(page, '新增標籤');
    const label = dialog.getByRole('textbox', { name: '標籤名稱' });
    await expect(label).toBeFocused();
    await animationsIdle(page);
    await expect(label).toBeFocused();
    // The field takes focus once and keeps it: no blur-and-refocus while the form replaces the
    // loading stand-in (that blur used to mark the untouched field as left).
    const id = await label.getAttribute('id');
    expect((await focusMoves(page)).filter((move) => move.endsWith(` #${id}`))).toEqual([
      `focusin #${id}`,
    ]);
    await expect(dialog.locator('[aria-invalid="true"]')).toHaveCount(0);
    await expect(dialog.getByText(/個欄位需要修正/)).toHaveCount(0);
    await expect(dialog.getByText('請填寫標籤名稱。', { exact: true })).toHaveCount(0);
    // A real blur (Tab away from the empty required field) still validates.
    await page.keyboard.press('Tab');
    await expect(label).not.toBeFocused();
    await expect(label).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog.getByText('請填寫標籤名稱。', { exact: true }).first()).toBeVisible();
  });

  test('save after a clean open: one click on 儲存標籤 validates both required fields, focuses the first, sends nothing', async ({
    page,
  }) => {
    await openTools(page);
    await page.locator('main').getByRole('button', { name: '新增標籤', exact: true }).click();
    const dialog = dialogNamed(page, '新增標籤');
    const label = dialog.getByRole('textbox', { name: '標籤名稱' });
    const code = dialog.getByRole('textbox', { name: '標籤代碼' });
    await expect(label).toBeFocused();
    await animationsIdle(page);
    const before = (await calls(page, 'request')).length;
    await dialog.getByRole('button', { name: '儲存標籤', exact: true }).click();
    await expect(dialog.getByText('有 2 個欄位需要修正', { exact: false })).toBeVisible();
    await expect(label).toHaveAttribute('aria-invalid', 'true');
    await expect(code).toHaveAttribute('aria-invalid', 'true');
    await expect(label).toBeFocused();
    const sent = (await calls(page, 'request')).slice(before);
    expect(sent.filter((line) => line.startsWith('request POST'))).toEqual([]);
  });

  for (const control of ['取消', '關閉'] as const) {
    test(`cancel after a clean open: ${control} closes the form dialog at the first click, no error ever shown`, async ({
      page,
    }) => {
      await openTools(page);
      const trigger = page.locator('main').getByRole('button', { name: '新增標籤', exact: true });
      await trigger.click();
      const dialog = dialogNamed(page, '新增標籤');
      const label = dialog.getByRole('textbox', { name: '標籤名稱' });
      await expect(label).toBeFocused();
      await animationsIdle(page);
      // Remember any moment an error or the error summary shows in the dialog.
      await page.evaluate(() => {
        const box = document.querySelector('[role="dialog"]') as Element;
        const flag = window as { __errorSeen?: boolean };
        flag.__errorSeen = false;
        new MutationObserver(() => {
          if (/個欄位需要修正|請填寫標籤名稱/.test(box.textContent ?? '')) flag.__errorSeen = true;
        }).observe(box, { subtree: true, childList: true, characterData: true, attributes: true });
      });
      await dialog.getByRole('button', { name: control, exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(await page.evaluate(() => (window as { __errorSeen?: boolean }).__errorSeen)).toBe(
        false,
      );
      await expect(trigger).toBeFocused();
    });
  }

  test('the table dialog pages with ?page=N', async ({ page }) => {
    await openTools(page);
    const trigger = page.locator('main').getByRole('button', { name: '發票清單', exact: true });
    await trigger.click();
    const dialog = dialogNamed(page, '發票清單');
    await expect(dialog.getByText('INV-M-001')).toBeVisible();
    await dialog.getByRole('button', { name: '下一頁', exact: true }).click();
    await expect(dialog.getByText('INV-M-011')).toBeVisible();
    const pages = (await calls(page, 'request')).filter((line) => line.includes('/invoices'));
    expect(pages.at(-1)).toMatch(/\/fragments\/invoices\?page=2$/);
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  });
});

// ─── #/list-tools: row tools ───────────────────────────────────────────────

test.describe('row tools', () => {
  const exposed = (page: Page, no: string) =>
    rowOf(page, no).locator('td').last().locator('a, button:not([aria-haspopup="menu"])');

  test('the menu follows rowOrder; a row without a tool URL has no such tool; at most two are exposed', async ({
    page,
  }) => {
    await openTools(page);
    const menuItems = async (no: string) => {
      const menu = await openRowMenu(page, no);
      const names = (await menu.getByRole('menuitem').allTextContents()).map((t) => t.trim());
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      // Radix hands focus back to this row's ⋯ a tick after the menu unmounts. Wait for it, or
      // the next row's focus() can be taken back and Enter reopens this row's menu.
      await expect(moreButton(page, no)).toBeFocused();
      return names;
    };
    // Paid: every tool, actions in between, as rowOrder says.
    expect(await menuItems('LT-1001')).toEqual([
      '查看明細',
      '傳送提醒',
      '電子收據',
      '編輯訂單',
      '訂單紀錄',
      '發票',
      '退款',
    ]);
    // Refunded: no 編輯訂單 (no URL), no actions.
    expect(await menuItems('LT-1002')).toEqual(['查看明細', '電子收據', '訂單紀錄', '發票']);
    // Pending: no 電子收據.
    expect(await menuItems('LT-1005')).toEqual([
      '查看明細',
      '傳送提醒',
      '編輯訂單',
      '訂單紀錄',
      '發票',
    ]);
    // Exposed buttons: the first two exposed entries in rowOrder, actions and tools together.
    const names = async (no: string) =>
      (await exposed(page, no).allTextContents()).map((t) => t.trim());
    expect(await names('LT-1001')).toEqual(['查看明細', '傳送提醒']);
    expect(await names('LT-1002')).toEqual(['查看明細', '電子收據（另開新分頁）']);
    expect(await names('LT-1005')).toEqual(['查看明細', '傳送提醒']);
    for (const text of await gridRows(page).allTextContents()) {
      const no = /LT-\d+/.exec(text)?.[0] ?? '';
      expect(await exposed(page, no).count(), no).toBeLessThanOrEqual(2);
    }
  });

  test('every row keeps its ⋯ button inside the actions cell, and it takes a real click', async ({
    page,
  }) => {
    await openTools(page);
    const outside: string[] = [];
    const widths: number[] = [];
    for (const text of await gridRows(page).allTextContents()) {
      const no = /LT-\d+/.exec(text)?.[0] ?? '';
      const cell = rowOf(page, no).locator('td').last();
      const fit = await cell.evaluate((td) => {
        const box = td.getBoundingClientRect();
        const inside = [...td.querySelectorAll('a, button')].every((el) => {
          const r = el.getBoundingClientRect();
          return r.left >= box.left - 0.5 && r.right <= box.right + 0.5;
        });
        // Nothing clipped: the content is no wider than the cell.
        return { inside, clipped: td.scrollWidth > td.clientWidth, width: box.width };
      });
      widths.push(fit.width);
      if (!fit.inside || fit.clipped) outside.push(no);
    }
    expect(outside).toEqual([]);
    // Two exposed entries with icon and label need more than 10rem: the whole column grew, evenly.
    expect(Math.min(...widths)).toBeGreaterThan(160);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);
    // The ⋯ button is hit by a real pointer click (nothing covers it) and opens the menu.
    const more = moreButton(page, 'LT-1001');
    const box = await more.boundingBox();
    expect(box && box.x + box.width).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
    await more.click();
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Escape');
  });

  test('link tools: a plain click visits in-app, Enter on a menu link visits, a new-tab link opens a tab', async ({
    page,
    context,
  }) => {
    await openTools(page);
    await exposed(page, 'LT-1001').first().click();
    await expect.poll(() => calls(page, 'visit')).toEqual([`visit ${TOOLS}/orders/1`]);
    await expect(page.getByTestId('pg-list-tools')).toBeVisible();

    // Enter on the highlighted same-origin link item visits in-app as well.
    let menu = await openRowMenu(page, 'LT-1003');
    await chooseFromMenu(page, menu, '查看明細');
    await expect.poll(() => calls(page, 'visit')).toContain(`visit ${TOOLS}/orders/3`);

    // Enter on the new-tab link item opens a new tab and does not visit.
    menu = await openRowMenu(page, 'LT-1001');
    const visits = (await calls(page, 'visit')).length;
    const popup = context.waitForEvent('page');
    await chooseFromMenu(page, menu, '電子收據');
    const tab = await popup;
    await expect.poll(() => tab.url()).toContain('/receipts/LT-1001.pdf');
    await tab.close();
    expect(await calls(page, 'visit')).toHaveLength(visits);
  });

  test('link tools: Ctrl/Cmd-click and middle-click open a new tab natively', async ({
    page,
    context,
  }) => {
    await openTools(page);
    const link = exposed(page, 'LT-1001').first();
    for (const click of [
      () => link.click({ modifiers: ['ControlOrMeta'] }),
      () => link.click({ button: 'middle' }),
    ]) {
      const popup = context.waitForEvent('page');
      await click();
      const tab = await popup;
      await expect.poll(() => tab.url()).toContain(`${TOOLS}/orders/1`);
      await tab.close();
    }
    expect(await calls(page, 'visit')).toEqual([]);
  });

  test('row menu → lazy modal → Esc: fetched only on open, focus back on ⋯; each opening refetches', async ({
    page,
  }) => {
    await openTools(page);
    const history = async () =>
      (await calls(page, 'request')).filter((line) => line.includes('/fragments/history/1'));
    expect(await history()).toEqual([]);
    for (const expected of [1, 2]) {
      const menu = await openRowMenu(page, 'LT-1001');
      await chooseFromMenu(page, menu, '訂單紀錄');
      const dialog = dialogNamed(page, '訂單紀錄');
      await expect(dialog.getByText('建立訂單 LT-1001')).toBeVisible();
      expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
      expect(await history()).toHaveLength(expected);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(moreButton(page, 'LT-1001')).toBeFocused();
    }
  });

  test('right-click menu → dialog: the dialog keeps focus, and Esc hands it to the row ⋯', async ({
    page,
  }) => {
    await openTools(page);
    await rowOf(page, 'LT-1004').getByRole('cell', { name: '李承恩' }).click({ button: 'right' });
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await menu.getByRole('menuitem', { name: '訂單紀錄', exact: true }).click();
    const dialog = dialogNamed(page, '訂單紀錄');
    await expect(dialog.getByText('建立訂單 LT-1004')).toBeVisible();
    await animationsIdle(page);
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(moreButton(page, 'LT-1004')).toBeFocused();
  });

  test('the row table dialog pages with ?page=N', async ({ page }) => {
    await openTools(page);
    const menu = await openRowMenu(page, 'LT-1001');
    await chooseFromMenu(page, menu, '發票');
    const dialog = dialogNamed(page, '這筆訂單的發票');
    await expect(dialog.getByText('LT-1001-001')).toBeVisible();
    await dialog.getByRole('button', { name: '下一頁', exact: true }).click();
    await expect(dialog.getByText('LT-1001-011')).toBeVisible();
    const pages = (await calls(page, 'request')).filter((l) => l.includes('/orders/1/invoices'));
    expect(pages.at(-1)).toMatch(/\?page=2$/);
    await page.keyboard.press('Escape');
    await expect(moreButton(page, 'LT-1001')).toBeFocused();
  });

  test('a row form dialog: server error, save, reload in place, focus back on ⋯, the row keeps its tools (Review Focus 2)', async ({
    page,
  }) => {
    await openTools(page);
    const menu = await openRowMenu(page, 'LT-1003');
    await chooseFromMenu(page, menu, '編輯訂單');
    const dialog = dialogNamed(page, '編輯訂單 LT-1003');
    const note = dialog.getByRole('textbox', { name: '備註' });
    await note.fill('error');
    await dialog.getByRole('button', { name: '儲存訂單' }).click();
    await expect(dialog.getByText('備註不能是 error。', { exact: true })).toBeVisible();
    await note.fill('請改寄公司');
    await dialog.getByRole('button', { name: '儲存訂單' }).click();
    await expect(dialog).toBeHidden();
    await expect.poll(() => calls(page, 'reload')).toHaveLength(1);
    await expect(rowOf(page, 'LT-1003')).toContainText('請改寄公司');
    await expect(moreButton(page, 'LT-1003')).toBeFocused();
    await expect(addressOf(page)).toHaveText(GRID_TAB);
    expect((await exposed(page, 'LT-1003').allTextContents()).map((t) => t.trim())).toEqual([
      '查看明細',
      '傳送提醒',
    ]);
  });

  test('after an inline cell edit and after a row action the refreshed row still carries its tools (Review Focus 2)', async ({
    page,
  }) => {
    await openTools(page);
    await rowOf(page, 'LT-1001')
      .getByRole('button', { name: /^編輯備註/ })
      .click();
    const input = rowOf(page, 'LT-1001').getByRole('textbox');
    await input.fill('已聯絡');
    await input.press('Enter');
    await expect(rowOf(page, 'LT-1001')).toContainText('已聯絡');
    expect(await calls(page, 'request')).toContain(
      'request PATCH /admin/list-tools/_brume/cells/1',
    );
    expect((await exposed(page, 'LT-1001').allTextContents()).map((t) => t.trim())).toEqual([
      '查看明細',
      '傳送提醒',
    ]);
    let menu = await openRowMenu(page, 'LT-1001');
    await expect(menu.getByRole('menuitem', { name: '訂單紀錄' })).toBeVisible();
    await page.keyboard.press('Escape');

    await exposed(page, 'LT-1005').nth(1).click();
    await expect(page.getByText('已傳送提醒給 LT-1005 的客戶')).toBeVisible();
    await expect.poll(() => calls(page, 'reload')).toHaveLength(1);
    menu = await openRowMenu(page, 'LT-1005');
    await expect(menu.getByRole('menuitem', { name: '編輯訂單' })).toBeVisible();
    await page.keyboard.press('Escape');
  });

  test('Review Focus 4: a row form saved on page 3 of a filtered, sorted list whose row leaves the filter', async ({
    page,
  }) => {
    await openTools(page, RF4_URL);
    await expect(currentPage(page)).toHaveAccessibleName('第 3 頁');
    await expect(gridRows(page)).toHaveCount(1);
    const text = (await gridRows(page).first().textContent()) ?? '';
    const no = /LT-\d+/.exec(text)?.[0] ?? '';
    const menu = await openRowMenu(page, no);
    await chooseFromMenu(page, menu, '編輯訂單');
    const dialog = dialogNamed(page, `編輯訂單 ${no}`);
    await dialog.getByRole('combobox', { name: '狀態' }).click();
    await page.getByRole('option', { name: '待付款' }).click();
    await dialog.getByRole('button', { name: '儲存訂單' }).click();
    await expect(dialog).toBeHidden();
    await expect.poll(() => calls(page, 'reload')).toHaveLength(1);
    // The server answers the last page that still exists; the address keeps query and hash.
    await expect(currentPage(page)).toHaveAccessibleName('第 2 頁');
    await expect(gridRows(page)).toHaveCount(10);
    await expect(gridRows(page).filter({ hasText: no })).toHaveCount(0);
    await expect(addressOf(page)).toHaveText(RF4_URL);
    expect(await calls(page, 'visit')).toEqual([]);
    // Focus lands on the table, not on the page.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const el = document.activeElement;
          return el?.matches('[role="region"], table') ?? false;
        }),
      )
      .toBe(true);
  });
});

// ─── #/list-layout: fixed columns and groups ───────────────────────────────

type Box = { left: number; right: number; top: number };

test.describe('fixed columns and column groups (Review Focus 1)', () => {
  const grid = (page: Page) => page.getByTestId('layout-grid');
  const th = (page: Page, name: string) =>
    grid(page).getByRole('columnheader', { name, exact: true });
  const firstRow = (page: Page) => grid(page).locator('tbody tr:not([data-expansion])').first();
  const cellIn = (row: Locator, text: string) => row.getByRole('cell', { name: text, exact: true });
  const box = (l: Locator): Promise<Box> =>
    l.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top };
    });
  const sticky = (l: Locator) => l.evaluate((el) => getComputedStyle(el).position === 'sticky');
  const scrollTo = (page: Page, where: 'start' | 'middle' | 'end') =>
    grid(page)
      .locator('table')
      .evaluate((table, at) => {
        let el: HTMLElement | null = table.parentElement;
        while (el && el.scrollWidth <= el.clientWidth) el = el.parentElement;
        if (!el) throw new Error('the table does not scroll');
        const max = el.scrollWidth - el.clientWidth;
        el.scrollLeft = at === 'start' ? 0 : at === 'middle' ? max / 2 : max;
        return new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      }, where);
  const leafCount = (page: Page) =>
    grid(page)
      .locator('thead')
      .evaluate(
        (thead) =>
          thead.querySelectorAll('th').length - thead.querySelectorAll('th[scope=colgroup]').length,
      );
  const actionsCell = (page: Page) => firstRow(page).locator('td').last();

  test('fixed cells keep their place while the table scrolls sideways; nothing reaches the actions column', async ({
    page,
  }) => {
    await openRoute(page, 'list-layout');
    const row = firstRow(page);
    const fixed = [
      th(page, '單號'),
      th(page, '品名'),
      th(page, '狀態'),
      cellIn(row, 'SH-2601'),
      cellIn(row, '冬季禮盒'),
      cellIn(row, '待出貨'),
      actionsCell(page),
    ];
    for (const l of fixed.slice(0, 6)) expect(await sticky(l)).toBe(true);
    expect(await sticky(th(page, '小計'))).toBe(false);
    const before = await Promise.all(fixed.map(box));
    const middleBefore = await box(th(page, '小計'));
    for (const where of ['middle', 'end', 'start', 'end'] as const) {
      await scrollTo(page, where);
      const now = await Promise.all(fixed.map(box));
      now.forEach((b, i) => {
        expect(Math.abs(b.left - (before[i]?.left ?? 0)), `${where} #${i}`).toBeLessThan(1);
      });
      // The fixed sides never overlap each other or the actions column.
      const [name, status, actions] = [now[4], now[5], now[6]] as [Box, Box, Box];
      expect(name.right).toBeLessThanOrEqual(status.left + 0.5);
      expect(status.right).toBeLessThanOrEqual(actions.left + 0.5);
    }
    expect((await box(th(page, '小計'))).left).toBeLessThan(middleBefore.left - 50);
  });

  test('the hairline marks the scrolled-out side: left cell when scrolled, the right-fixed cell (not actions) while more remains', async ({
    page,
  }) => {
    await openRoute(page, 'list-layout');
    const row = firstRow(page);
    const name = cellIn(row, '冬季禮盒');
    const status = cellIn(row, '待出貨');
    await expect(name).not.toHaveAttribute('data-more-before');
    await expect(status).toHaveAttribute('data-more-columns');
    await expect(actionsCell(page)).not.toHaveAttribute('data-more-columns');
    await scrollTo(page, 'middle');
    await expect(name).toHaveAttribute('data-more-before');
    await expect(status).toHaveAttribute('data-more-columns');
    // The fade (an extra box shadow) sits on the innermost fixed cell of each side: the outer
    // fixed cell and the actions cell only carry the row's own shadow.
    const shadow = (l: Locator) => l.evaluate((el) => getComputedStyle(el).boxShadow);
    const plain = await shadow(cellIn(row, 'SH-2601'));
    expect(await shadow(name)).not.toBe(plain);
    expect(await shadow(status)).not.toBe(plain);
    expect(await shadow(actionsCell(page))).toBe(plain);
    await scrollTo(page, 'end');
    await expect(status).not.toHaveAttribute('data-more-columns');
    await scrollTo(page, 'start');
    await expect(name).not.toHaveAttribute('data-more-before');
  });

  test('hiding a fixed and a grouped column, then showing them again, keeps offsets, spans, edges and the expanded row right', async ({
    page,
  }) => {
    await openRoute(page, 'list-layout');
    const row = firstRow(page);
    await row.getByRole('button', { name: '展開「明細」' }).click();
    const expansion = grid(page).locator('tr[data-expansion] td');
    await expect(expansion).toContainText('冬季禮盒：林雅婷');
    const check = async (state: {
      name: boolean;
      status: boolean;
      spans: Record<string, string>;
    }) => {
      // Offsets are recomputed by a ResizeObserver after the header changes: poll until they settle.
      await expect(async () => {
        const no = await box(th(page, '單號'));
        expect(await sticky(th(page, '單號'))).toBe(true);
        if (state.name) {
          expect(await sticky(th(page, '品名'))).toBe(true);
          expect(Math.abs((await box(th(page, '品名'))).left - no.right)).toBeLessThan(1);
        }
      }).toPass();
      if (!state.name) {
        await expect(th(page, '品名')).toHaveCount(0);
        // The hidden fixed column is not replaced by its neighbour.
        expect(await sticky(th(page, '小計'))).toBe(false);
      }
      for (const [group, span] of Object.entries(state.spans))
        await expect(th(page, group)).toHaveAttribute('colspan', span);
      await expect(th(page, '金額')).toHaveAttribute('scope', 'colgroup');
      await expect(expansion).toHaveAttribute('colspan', String(await leafCount(page)));
      // Scrolled into the middle, the hairlines sit on the innermost fixed cell of each side: the
      // left one on 品名 (單號 while 品名 is hidden), the right one on 狀態 (the actions cell while
      // 狀態 is hidden).
      const innerLeft = state.name ? cellIn(row, '冬季禮盒') : cellIn(row, 'SH-2601');
      const outerLeft = state.name ? cellIn(row, 'SH-2601') : null;
      const status = cellIn(row, '待出貨');
      await scrollTo(page, 'middle');
      await expect(innerLeft).toHaveAttribute('data-more-before');
      if (outerLeft) await expect(outerLeft).not.toHaveAttribute('data-more-before');
      if (state.status) {
        await expect(status).toHaveAttribute('data-more-columns');
        await expect(actionsCell(page)).not.toHaveAttribute('data-more-columns');
      } else {
        await expect(status).toHaveCount(0);
        await expect(actionsCell(page)).toHaveAttribute('data-more-columns');
      }
      // Scrolled to the end, the right side still lines up with the actions column.
      await scrollTo(page, 'end');
      await expect(async () => {
        const actions = await box(actionsCell(page));
        const right = state.status ? await box(status) : actions;
        if (state.status) expect(Math.abs(right.right - actions.left)).toBeLessThan(1);
        const left = await box(innerLeft);
        expect(left.right).toBeLessThanOrEqual(right.left + 0.5);
      }).toPass();
      if (state.status) await expect(status).not.toHaveAttribute('data-more-columns');
      else await expect(actionsCell(page)).not.toHaveAttribute('data-more-columns');
      await scrollTo(page, 'start');
    };
    const toggle = grid(page).getByRole('button', { name: '顯示欄位', exact: true });
    const flip = async (...names: string[]) => {
      await toggle.click();
      for (const name of names) await page.getByRole('checkbox', { name, exact: true }).click();
      await page.keyboard.press('Escape');
    };
    await check({ name: true, status: true, spans: { 金額: '3', 收件人: '3' } });
    await flip('品名', '總計');
    await check({ name: false, status: true, spans: { 金額: '2', 收件人: '3' } });
    await flip('品名', '總計');
    await check({ name: true, status: true, spans: { 金額: '3', 收件人: '3' } });
    // The right-fixed column: hidden, the edge moves to the actions column; shown, it re-anchors.
    await flip('狀態');
    await check({ name: true, status: false, spans: { 金額: '3', 收件人: '3' } });
    await flip('狀態');
    await check({ name: true, status: true, spans: { 金額: '3', 收件人: '3' } });
  });

  for (const scheme of SCHEMES) {
    test(`sticky cells stay opaque when hovered, selected, lifted and edited (${scheme})`, async ({
      page,
    }) => {
      await openRoute(page, 'list-layout', scheme);
      await scrollTo(page, 'middle');
      const opaque = (l: Locator) =>
        l.evaluate((el) => {
          const bg = getComputedStyle(el).backgroundColor;
          if (bg === 'transparent') return `transparent`;
          const alpha =
            /rgba\([^)]*,\s*([\d.]+)\)/.exec(bg)?.[1] ?? /\/\s*([\d.]+)\s*\)/.exec(bg)?.[1] ?? '1';
          return Number(alpha) >= 0.999 ? 'opaque' : bg;
        });
      const rows = grid(page).locator('tbody tr:not([data-expansion])');
      const fixedCells = (row: Locator) => [
        row.locator('td').nth(0),
        row.locator('td').nth(1),
        row.locator('td').nth(2),
        row.locator('td').nth(3),
      ];
      const allOpaque = async (row: Locator, label: string) => {
        for (const cell of [...fixedCells(row), row.locator('td').nth(-2)])
          expect(await opaque(cell), label).toBe('opaque');
      };
      await allOpaque(rows.nth(0), 'rest');
      await rows.nth(1).getByRole('cell').nth(5).hover();
      await allOpaque(rows.nth(1), 'hover');
      await rows.nth(2).getByRole('checkbox').check();
      await page.mouse.move(0, 0);
      await allOpaque(rows.nth(2), 'selected');
      await rows
        .nth(0)
        .getByRole('button', { name: /^編輯小計/ })
        .click();
      await expect(rows.nth(0).getByRole('spinbutton')).toBeVisible();
      await allOpaque(rows.nth(0), 'editing');
      await page.keyboard.press('Escape');
      // Lift a row with the pointer (not dropped: Esc cancels).
      const handle = rows.nth(3).getByRole('button', { name: /^拖曳排序/ });
      const b = await handle.boundingBox();
      if (!b) throw new Error('no handle');
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 12, { steps: 4 });
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 30, { steps: 4 });
      const lifted = grid(page).locator('tbody tr[data-dragging]');
      await expect(lifted).toHaveCount(1);
      await allOpaque(lifted, 'lifted');
      await page.keyboard.press('Escape');
      await page.mouse.up();
    });
  }

  test('an inline edit keeps the fixed layout, and the edited row keeps its tools (Review Focus 2)', async ({
    page,
  }) => {
    await openRoute(page, 'list-layout');
    const row = firstRow(page);
    const before = await box(cellIn(row, '冬季禮盒'));
    await row.getByRole('button', { name: /^編輯小計/ }).click();
    const input = row.getByRole('spinbutton');
    await input.fill('1200');
    await input.press('Enter');
    await expect(row.getByRole('button', { name: /^編輯小計/ })).toContainText('1200');
    await expect(row.getByRole('cell', { name: '1100', exact: true })).toBeVisible();
    expect(Math.abs((await box(cellIn(row, '冬季禮盒'))).left - before.left)).toBeLessThan(1);
    await expect(row.getByRole('link', { name: '物流追蹤' })).toHaveAttribute(
      'href',
      '/admin/list-layout/1/tracking',
    );
  });

  test('Review Focus 6: with zero rows, and while loading, the two header rows stay and the body spans every column', async ({
    page,
  }) => {
    await openRoute(page, 'list-layout');
    const search = grid(page).getByPlaceholder('搜尋單號或品名');
    await search.fill('無此單號');
    await search.press('Enter');
    // With a search in place the Grid says nothing matched (its own copy, not page.empty).
    const nothing = grid(page).getByText('沒有符合條件的資料');
    await expect(nothing).toBeVisible();
    await expect(grid(page).locator('tbody tr')).toHaveCount(0);
    // The empty state is a block under the table (not a colSpan row), as wide as the visible part
    // of the table's scroll box.
    const widths = await nothing.evaluate((el) => {
      let block: HTMLElement | null = el as HTMLElement;
      while (block?.parentElement && !block.parentElement.querySelector(':scope > table'))
        block = block.parentElement;
      const scroller = block?.parentElement as HTMLElement;
      return {
        block: block?.getBoundingClientRect().width ?? 0,
        visible: scroller.clientWidth,
      };
    });
    expect(widths.visible).toBeGreaterThan(0);
    expect(Math.abs(widths.block - widths.visible)).toBeLessThan(1);
    await expect(grid(page).locator('thead tr')).toHaveCount(2);
    await expect(th(page, '金額')).toHaveAttribute('colspan', '3');
    expect(await sticky(th(page, '單號'))).toBe(true);

    const loading = page.getByTestId('layout-loading');
    await expect(loading.locator('thead tr')).toHaveCount(2);
    await expect(loading.locator('tbody tr')).toHaveCount(5);
    const spans = await loading.locator('table').evaluate((table) => {
      const thead = table.querySelector('thead') as HTMLElement;
      const leaves =
        thead.querySelectorAll('th').length - thead.querySelectorAll('th[scope=colgroup]').length;
      const first = table.querySelector('tbody tr') as HTMLTableRowElement;
      return { leaves, body: [...first.cells].reduce((sum, td) => sum + td.colSpan, 0) };
    });
    expect(spans.body).toBe(spans.leaves);
    const empty = page.getByTestId('layout-empty');
    await expect(empty.locator('thead tr')).toHaveCount(2);
    await expect(empty.getByText('沒有出貨單')).toBeVisible();
  });

  test('group headers: ungrouped cells (also after a group) are announced with their own column only, grouped cells with group and column', async ({
    page,
  }) => {
    await openRoute(page, 'list-layout');
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    // The browser's accessibility tree (CDP / aria snapshot) does not expose a cell's headers, so
    // this uses axe's implementation of the HTML table header algorithm, which reads `headers`,
    // scope and the table's slots the way assistive technology does.
    const headers = await grid(page)
      .locator('tbody tr')
      .first()
      .evaluate((tr: HTMLTableRowElement) => {
        const axe = (
          window as unknown as {
            axe: {
              setup(root: Node): void;
              teardown(): void;
              commons: { table: { getHeaders(cell: Element): Element[] } };
            };
          }
        ).axe;
        axe.setup(document);
        const result = [...tr.cells].map((td) => [
          ...new Set(axe.commons.table.getHeaders(td).map((h) => h.textContent?.trim())),
        ]);
        axe.teardown();
        return result;
      });
    expect(headers.slice(2)).toEqual([
      ['單號'],
      ['品名'],
      ['金額', '小計'],
      ['金額', '折扣'],
      ['金額', '總計'],
      ['收件人', '收件人姓名'],
      ['收件人', '電話'],
      ['收件人', '地址'],
      ['出貨倉'],
      ['物流'],
      ['建立時間'],
      ['明細'],
      ['狀態'],
      ['操作'],
    ]);
  });

  /** Narrows the Grid's box to each width and reports where a left-sticky cell crosses the actions cell. */
  const overlapsAt = async (page: Page, widths: number[]) => {
    const overlaps: string[] = [];
    const active: number[] = [];
    for (const width of widths) {
      await grid(page).evaluate((el, w) => {
        el.style.width = `${w}px`;
      }, width);
      await animationsIdle(page);
      // In a box this narrow the table always scrolls; if it did not, say so instead of skipping.
      const scrolls = await grid(page)
        .locator('table')
        .evaluate((table) => {
          const scroller = table.parentElement as HTMLElement;
          return scroller.scrollWidth > scroller.clientWidth;
        });
      expect(scrolls, `${width}px: the table scrolls sideways`).toBe(true);
      for (const where of ['start', 'middle', 'end'] as const) {
        await scrollTo(page, where);
        const result = await firstRow(page).evaluate((tr: HTMLTableRowElement) => {
          const cells = [...tr.cells];
          const actions = cells.at(-1)?.getBoundingClientRect();
          const lefts = cells.filter(
            (td) => getComputedStyle(td).position === 'sticky' && td.style.left !== '',
          );
          const right = Math.max(...lefts.map((td) => td.getBoundingClientRect().right), 0);
          return { right, actions: actions?.left ?? 0, sticky: lefts.length };
        });
        if (result.sticky > 0 && where === 'start') active.push(width);
        if (result.sticky > 0 && result.right > result.actions + 0.5)
          overlaps.push(
            `${width}px ${where}: ${Math.round(result.right)} > ${Math.round(result.actions)}`,
          );
      }
    }
    return { overlaps, active };
  };

  test('a narrow container (≥ 640 px viewport): left-fixed cells never paint over the actions column', async ({
    page,
  }) => {
    await openRoute(page, 'list-layout');
    const { overlaps, active } = await overlapsAt(
      page,
      [240, 280, 300, 320, 360, 400, 480, 560, 640, 720, 800, 880, 960],
    );
    // Narrow boxes switch fixing off (the fixed side is wider than half); wide ones keep it.
    expect(active).not.toContain(300);
    expect(active).toContain(960);
    expect(overlaps).toEqual([]);
  });

  test('a narrow container with a thin fixed side: the sticky handle and checkbox never paint over the actions column', async ({
    page,
  }) => {
    await openRoute(page, 'list-layout');
    await grid(page).getByRole('button', { name: '顯示欄位', exact: true }).click();
    for (const name of ['單號', '品名', '狀態'])
      await page.getByRole('checkbox', { name, exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(th(page, '單號')).toHaveCount(0);
    // With only the handle and checkbox (88 px) sticking, fixing needs room for them and the
    // actions column side by side.
    const sides = await firstRow(page).evaluate((tr: HTMLTableRowElement) => {
      const cells = [...tr.cells];
      const width = (td: Element | undefined) => td?.getBoundingClientRect().width ?? 0;
      return { left: width(cells[0]) + width(cells[1]), actions: width(cells.at(-1)) };
    });
    expect(Math.round(sides.left)).toBe(88);
    const widths = [180, 200, 220, 240, 260, 300, 360, 400, 480, 560];
    const { overlaps, active } = await overlapsAt(page, widths);
    expect(overlaps).toEqual([]);
    // Fixing is on exactly where both fit (and the fixed side is at most half the box).
    const room = (w: number) => w >= 2 * sides.left && w >= sides.left + sides.actions;
    expect(active).toEqual(widths.filter(room));
    expect(active.length).toBeGreaterThan(0);
    expect(active).not.toContain(240);
  });

  test('column menu: each group is a labelled heading over its columns, no tree and no inner scroll box; a member hides its column', async ({
    page,
  }) => {
    await openRoute(page, 'list-layout');
    await grid(page).getByRole('button', { name: '顯示欄位', exact: true }).click();
    const menu = page.getByRole('group', { name: '顯示欄位', exact: true });
    await expect(menu).toBeVisible();
    await expect(page.getByRole('tree')).toHaveCount(0);
    await expect(page.getByRole('treeitem')).toHaveCount(0);
    // No select-all or collapse links: only checkboxes.
    await expect(menu.getByRole('button')).toHaveCount(0);
    await expect(menu.getByRole('link')).toHaveCount(0);
    const money = menu.getByRole('group', { name: '金額', exact: true });
    const recipient = menu.getByRole('group', { name: '收件人', exact: true });
    await expect(money.getByText('金額', { exact: true })).toBeVisible();
    await expect(money.getByRole('checkbox')).toHaveCount(3);
    await expect(recipient.getByRole('checkbox')).toHaveCount(3);
    // Members sit slightly indented under the heading.
    const left = async (l: Locator) => (await l.boundingBox())?.x ?? 0;
    const heading = await left(money.getByText('金額', { exact: true }));
    const member = await left(money.getByRole('checkbox', { name: '小計' }));
    expect(member).toBeGreaterThan(heading + 4);
    expect(await left(menu.getByRole('checkbox', { name: '單號', exact: true }))).toBeLessThan(
      member,
    );
    // Every column once, in column order; nothing inside the popover scrolls or draws a box.
    const names = await menu.locator('label').allTextContents();
    expect(names.map((n) => n.trim())).toEqual([
      '單號',
      '品名',
      '小計',
      '折扣',
      '總計',
      '收件人姓名',
      '電話',
      '地址',
      '出貨倉',
      '物流',
      '建立時間',
      '明細',
      '狀態',
    ]);
    const boxed = await menu.evaluate(
      (root) =>
        [root, ...root.querySelectorAll<HTMLElement>('div')]
          .filter((el) => !el.querySelector(':scope > button[role="checkbox"]'))
          .map((el) => getComputedStyle(el))
          .filter(
            (cs) =>
              /auto|scroll/.test(cs.overflowY) ||
              (cs.borderTopStyle !== 'none' && Number.parseFloat(cs.borderTopWidth) > 0),
          ).length,
    );
    expect(boxed).toBe(0);
    await money.getByRole('checkbox', { name: '小計' }).click();
    await page.keyboard.press('Escape');
    await expect(th(page, '小計')).toHaveCount(0);
    await expect(th(page, '金額')).toHaveAttribute('colspan', '2');
  });

  test('each column group, and each run of ungrouped columns, has its own colgroup', async ({
    page,
  }) => {
    await openRoute(page, 'list-layout');
    const runs = () =>
      grid(page)
        .locator('table')
        .evaluate((table) =>
          [...table.querySelectorAll(':scope > colgroup')].map(
            (g) => g.querySelectorAll('col').length,
          ),
        );
    // [handle, checkbox, 單號, 品名] [小計, 折扣, 總計] [收件人姓名, 電話, 地址] [出貨倉 … 狀態, 操作]
    expect(await runs()).toEqual([4, 3, 3, 6]);
    expect((await runs()).reduce((a, b) => a + b, 0)).toBe(await leafCount(page));
    await grid(page).getByRole('button', { name: '顯示欄位', exact: true }).click();
    await page.getByRole('checkbox', { name: '總計', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect.poll(runs).toEqual([4, 2, 3, 6]);
  });
});

// ─── #/list-unsafe: Review Focus 5 ─────────────────────────────────────────

test.describe('Review Focus 5: markup stays text, unsafe URLs are not followed', () => {
  const grid = (page: Page) => page.getByTestId('unsafe-grid');

  test('labels, titles and group labels render as text', async ({ page }) => {
    await openRoute(page, 'list-unsafe');
    await expect(
      grid(page).getByRole('heading', { name: /不安全字串 <script>window.__pwned = 1<\/script>/ }),
    ).toBeVisible();
    await expect(
      grid(page).getByText('說明文字 <img src=x onerror=', { exact: false }),
    ).toBeVisible();
    await expect(grid(page).getByRole('columnheader', { name: /^群組 <script>/ })).toHaveAttribute(
      'scope',
      'colgroup',
    );
    await expect(grid(page).getByRole('columnheader', { name: /^名稱 <img/ })).toBeVisible();
    expect(await grid(page).locator('script, img, b').count()).toBe(0);
  });

  test('toolbar: unsafe link buttons are not drawn; the safe one is; unsafe menu links never navigate', async ({
    page,
  }) => {
    await openRoute(page, 'list-unsafe');
    await expect(grid(page).getByText(/腳本連結/)).toHaveCount(0);
    await expect(grid(page).getByText('協定相對連結')).toHaveCount(0);
    await expect(grid(page).getByRole('link', { name: /^安全連結 <img/ })).toHaveAttribute(
      'href',
      '/admin/help',
    );
    await grid(page)
      .getByRole('button', { name: /^選單 <img/ })
      .click();
    const menu = page.getByRole('menu');
    await expect(menu.getByRole('menuitem', { name: /^說明 <script>/ })).toBeVisible();
    const hrefs = await menu
      .locator('[href]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    expect(hrefs.filter((h) => /^\s*javascript:|^\/\//i.test(h ?? ''))).toEqual([]);
    for (const name of ['腳本項目', '外站項目']) {
      const item = menu.getByRole('menuitem', { name });
      if ((await item.count()) === 0) continue;
      await expect(item).toHaveAttribute('aria-disabled', 'true');
    }
    // The safe item visits in-app.
    await menu.getByRole('menuitem', { name: /^說明 <script>/ }).click();
    await expect.poll(() => calls(page, 'visit')).toEqual(['visit /admin/help']);
    // A static modal's title and body stay text.
    await grid(page)
      .getByRole('button', { name: /^視窗 <img/ })
      .click();
    const dialog = page.getByRole('dialog', { name: /^標題 <script>/ });
    await expect(dialog.getByText(/^內文 <img/)).toBeVisible();
    expect(await dialog.locator('script, img').count()).toBe(0);
    expect(await calls(page, 'visit')).toEqual(['visit /admin/help']);
  });

  test('a cross-origin lazy modal is refused without a request', async ({ page }) => {
    await openRoute(page, 'list-unsafe');
    await grid(page).getByRole('button', { name: '外站內容視窗', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '外站內容視窗' });
    await expect(dialog.getByRole('alert')).toBeVisible();
    expect(await calls(page, 'request')).toEqual([]);
  });

  test('row tools: only the safe URL becomes a link; unsafe rows have no tool; a cross-origin dialog is refused', async ({
    page,
  }) => {
    await openRoute(page, 'list-unsafe');
    const rows = grid(page).locator('tbody tr');
    const row = (n: number) => rows.filter({ hasText: `第 ${n} 列` });
    await expect(row(1).getByRole('link', { name: /^開啟 <script>/ })).toHaveAttribute(
      'href',
      '/admin/help',
    );
    for (const n of [2, 3, 4, 5]) {
      await expect(row(n).getByRole('link'), `row ${n}`).toHaveCount(0);
    }
    // javascript: and //host for both tools: nothing at all, not even the ⋯ menu.
    for (const n of [2, 3, 5])
      await expect(row(n).getByRole('button', { name: /更多操作/ }), `row ${n}`).toHaveCount(0);
    expect(
      await grid(page)
        .locator('[href]')
        .evaluateAll((els) =>
          els
            .map((el) => el.getAttribute('href'))
            .filter((h) => /javascript:|^\/\//i.test(h ?? '')),
        ),
    ).toEqual([]);
    // Row 4's preview has an absolute https URL: listed, but opening it is refused without a request.
    await row(4)
      .getByRole('button', { name: /更多操作/ })
      .focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: /^預覽/ }).click();
    const dialog = page.getByRole('dialog', { name: /^預覽 <script>/ });
    await expect(dialog.getByRole('alert')).toBeVisible();
    expect(await calls(page, 'request')).toEqual([]);
    await page.keyboard.press('Escape');
    // Row 1's preview is same-origin and loads.
    await row(1)
      .getByRole('button', { name: /更多操作/ })
      .focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: /^預覽/ }).click();
    await expect(page.getByText('安全的預覽內容。')).toBeVisible();
  });
});

// ─── 390 px ─────────────────────────────────────────────────────────────────

test.describe('layout at 390 px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('fixed columns are off, the toolbar wraps, and neither page scrolls sideways', async ({
    page,
  }) => {
    await openRoute(page, 'list-layout');
    const grid = page.getByTestId('layout-grid');
    const first = grid.locator('tbody tr').first();
    for (const i of [0, 1, 2, 3])
      expect(
        await first
          .locator('td')
          .nth(i)
          .evaluate((el) => getComputedStyle(el).position),
      ).not.toBe('sticky');
    // The actions column keeps today's behaviour.
    expect(
      await first
        .locator('td')
        .last()
        .evaluate((el) => getComputedStyle(el).position),
    ).toBe('sticky');
    await expect(grid.locator('thead tr')).toHaveCount(2);
    expect(await noHorizontalScroll(page)).toBe(true);

    await openTools(page);
    const main = page.locator('main');
    const tools = [
      main.getByRole('button', { name: '同步金流', exact: true }),
      main.getByRole('button', { name: '更多工具', exact: true }),
      main.getByRole('link', { name: '新增訂單', exact: true }),
      main.getByRole('button', { name: '欄位說明', exact: true }),
      main.getByRole('button', { name: '本月摘要', exact: true }),
      main.getByRole('button', { name: '新增標籤', exact: true }),
      main.getByRole('button', { name: '發票清單', exact: true }),
    ];
    const boxes = await Promise.all(tools.map((t) => t.boundingBox()));
    const tops = new Set(boxes.map((b) => Math.round(b?.y ?? -1)));
    expect(tops.size).toBeGreaterThan(1);
    for (const b of boxes) expect((b?.x ?? 0) + (b?.width ?? 999)).toBeLessThanOrEqual(390);
    expect(await noHorizontalScroll(page)).toBe(true);
    // A row dialog fits as well.
    const menu = await openRowMenu(page, 'LT-1001');
    await chooseFromMenu(page, menu, '發票');
    await expect(dialogNamed(page, '這筆訂單的發票').getByText('LT-1001-001')).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
  });
});

// ─── axe ────────────────────────────────────────────────────────────────────

for (const width of [1440, 390]) {
  test.describe(`axe at ${width} px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const scheme of SCHEMES) {
      test(`list tools Grid tab and a row dialog, ${scheme}`, async ({ page }) => {
        await openTools(page, GRID_TAB, scheme);
        await expectNoViolations(page, `${scheme} ${width} tools`);
        const menu = await openRowMenu(page, 'LT-1001');
        await chooseFromMenu(page, menu, '訂單紀錄');
        await expect(dialogNamed(page, '訂單紀錄').getByText('建立訂單 LT-1001')).toBeVisible();
        await expectNoViolations(page, `${scheme} ${width} row dialog`);
      });

      test(`fixed columns and groups, ${scheme}`, async ({ page }) => {
        await openRoute(page, 'list-layout', scheme);
        await expectNoViolations(page, `${scheme} ${width} layout`);
      });
    }
  });
}

test('axe: the open column menu with groups and the unsafe-strings page (light, 1440)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openRoute(page, 'list-layout');
  await page
    .getByTestId('layout-grid')
    .getByRole('button', { name: '顯示欄位', exact: true })
    .click();
  await expect(page.getByRole('group', { name: '金額', exact: true })).toBeVisible();
  await expectNoViolations(page, 'column menu', {
    exclude: '[aria-hidden="true"], [inert]',
    disableRules: ['landmark-one-main', 'page-has-heading-one', 'region'],
  });
  await openRoute(page, 'list-unsafe');
  await expectNoViolations(page, 'unsafe');
});

// ─── screenshots ────────────────────────────────────────────────────────────

// Linux baselines are generated in CI (update-snapshots workflow); do not commit darwin ones.
const SHOTS: [Scheme, number][] = [
  ['light', 1440],
  ['dark', 390],
];
for (const [scheme, width] of SHOTS) {
  test.describe(`list tools screenshots ${scheme} ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    test(`list tools (${scheme}, ${width})`, async ({ page }) => {
      await openTools(page, GRID_TAB, scheme);
      expect(await noHorizontalScroll(page)).toBe(true);
      await animationsIdle(page);
      await expect(page.getByRole('main')).toHaveScreenshot(`list-tools-${scheme}-${width}.png`);
    });
    test(`list layout (${scheme}, ${width})`, async ({ page }) => {
      await openRoute(page, 'list-layout', scheme);
      expect(await noHorizontalScroll(page)).toBe(true);
      await animationsIdle(page);
      await expect(page.getByRole('main')).toHaveScreenshot(`list-layout-${scheme}-${width}.png`);
    });
  });
}
