import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { animationsIdle, expect, type Scheme, storeScheme, test } from './support';

/*
 * The permissions field (PermissionMatrix) through the focused demo #/form-fields?example=
 * form.field.permissions: twelve resources (so the search box shows), locked names in 「管理員」
 * and 「訂單 / 退款」, and a stale name in the loaded value.
 */

const URL = '/#/form-fields?example=form.field.permissions';

async function open(page: Page, scheme?: Scheme) {
  if (scheme) await storeScheme(page, scheme);
  await page.goto(URL);
  await expect(page.getByTestId('pg-form-fields')).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
const wire = async (page: Page): Promise<string[]> =>
  (
    JSON.parse((await page.getByTestId('form-wire').textContent()) ?? '{}') as {
      permissions: string[];
    }
  ).permissions;
const save = (page: Page) =>
  page.getByRole('button', { name: '儲存後繼續編輯', exact: true }).click();
const resource = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const box = (page: Page, name: string, ability: string) =>
  resource(page, name).getByRole('checkbox', { name: ability, exact: true });
const noPageScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

async function axe(page: Page) {
  await animationsIdle(page);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }))).toEqual(
    [],
  );
}

test.describe('permissions field', () => {
  test('loads the value, ticks view with any ability and saves names in catalog order', async ({
    page,
  }) => {
    await open(page);
    await expect(box(page, '商品', '檢視')).toBeChecked();
    await box(page, '商品分類', '修改').click();
    await expect(box(page, '商品分類', '檢視')).toBeChecked();
    await save(page);
    await expect.poll(async () => (await wire(page)).includes('categories.update')).toBe(true);
    // Catalog order, then the stale name the catalog no longer has.
    expect(await wire(page)).toEqual([
      'orders.view',
      'orders.update',
      'products.view',
      'categories.view',
      'categories.update',
      'brume.users.view',
      'legacy.removed.view',
    ]);
  });

  test('unticking view clears the rest of the resource; select-all is tri-state', async ({
    page,
  }) => {
    await open(page);
    const all = box(page, '訂單', '全選');
    await expect(all).toHaveAttribute('aria-checked', 'mixed');
    await box(page, '訂單', '檢視').click();
    await expect(box(page, '訂單', '修改')).not.toBeChecked();
    await expect(all).toHaveAttribute('aria-checked', 'false');
    await all.click();
    await expect(all).toHaveAttribute('aria-checked', 'mixed');
    await expect(box(page, '訂單', '匯出')).toBeChecked();
    // 退款 is locked and stays off.
    await expect(box(page, '訂單', '退款')).not.toBeChecked();
    await expect(box(page, '訂單', '退款')).toBeDisabled();
  });

  test('locked names never change, even through select-all and view', async ({ page }) => {
    await open(page);
    for (const ability of ['檢視', '修改'])
      await expect(box(page, '管理員', ability)).toBeDisabled();
    await expect(box(page, '管理員', '新增')).toBeEnabled();
    await box(page, '管理員', '全選').click();
    await box(page, '管理員', '刪除').click();
    await box(page, '管理員', '全選').click();
    await save(page);
    await expect.poll(async () => (await wire(page)).includes('brume.users.view')).toBe(true);
    const names = await wire(page);
    expect(names).toContain('brume.users.view');
    expect(names).not.toContain('brume.users.update');
    expect(names.filter((n) => n.startsWith('brume.users.'))).toEqual([
      'brume.users.view',
      'brume.users.create',
      'brume.users.delete',
    ]);
  });

  test('search filters resources by label or key without changing the value', async ({ page }) => {
    await open(page);
    const search = page.getByRole('searchbox', { name: '搜尋資源' });
    await search.fill('報表');
    await expect(resource(page, '銷售報表')).toBeVisible();
    await expect(resource(page, '訂單')).toHaveCount(0);
    await search.fill('settings');
    await expect(resource(page, '金流設定')).toBeVisible();
    await search.fill('');
    await save(page);
    await expect.poll(async () => (await wire(page)).length).toBe(5);
    expect(await wire(page)).toContain('legacy.removed.view');
  });

  test('is keyboard operable', async ({ page }) => {
    await open(page);
    await box(page, '商品分類', '全選').focus();
    await page.keyboard.press('Space');
    await expect(box(page, '商品分類', '全選')).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(box(page, '商品分類', '檢視')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(box(page, '商品分類', '新增')).not.toBeChecked();
  });
});

const SHOTS: [Scheme, number][] = [
  ['light', 1440],
  ['dark', 1440],
  ['light', 390],
  ['dark', 390],
];
// Linux baselines are generated in CI (update-snapshots workflow); do not commit darwin ones.
for (const [scheme, width] of SHOTS) {
  test.describe(`permissions ${scheme} ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    test(`axe and screenshot (${scheme}, ${width})`, async ({ page }) => {
      await open(page, scheme);
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      expect(await noPageScroll(page)).toBe(true);
      await axe(page);
      const target: Locator = page.locator('form').first();
      await animationsIdle(page);
      await expect(target).toHaveScreenshot(`permissions-${scheme}-${width}.png`);
    });
  });
}
