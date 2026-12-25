import { expect, type Page, test } from '@playwright/test';

/** Lists and forms where space runs out: phones, long menus, a list longer than the window. */
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

async function open(page: Page, route: string) {
  await page.goto(`/#/${route}`);
  await expect(page.getByTestId(`pg-${route}`)).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
const box = async (page: Page, selector: ReturnType<Page['locator']>) => {
  const b = await selector.boundingBox();
  if (!b) throw new Error('not rendered');
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  return { ...b, right: b.x + b.width, bottom: b.y + b.height, vw: width, vh: height };
};

test('the batch bar is in view for any row and moves no row', async ({ page }) => {
  await open(page, 'grid');
  const boxes = page.getByRole('checkbox', { name: /^選取 / });
  const first = boxes.first();
  await first.scrollIntoViewIfNeeded();
  const before = await box(page, first);
  await first.click();
  const bar = page.getByRole('region', { name: '批次操作' });
  await expect(bar).toBeInViewport({ ratio: 1 });
  expect((await box(page, first)).y).toBe(before.y);
  await boxes.last().click();
  await expect(bar).toBeInViewport({ ratio: 1 });
  await bar.getByRole('button', { name: '取消選取' }).click();
  await expect(bar).toBeHidden();
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.tagName ?? 'BODY'))
    .not.toBe('BODY');
});

test('deleting a row moves focus to the row that takes its place', async ({ page }) => {
  await open(page, 'grid');
  const menus = page.locator('tbody tr').getByRole('button', { name: /更多操作/ });
  const gone = await menus.first().getAttribute('aria-label');
  await menus.first().click();
  await page.getByRole('menuitem', { name: /^刪除/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: /^刪除/ }).click();
  await expect(menus.first()).not.toHaveAttribute('aria-label', gone ?? '');
  await expect(menus.first()).toBeFocused();
});

for (const height of [900, 600]) {
  test(`the column menu stays inside a ${height}px window and scrolls`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height });
    await open(page, 'grid');
    await page.getByRole('button', { name: '顯示欄位', exact: true }).click();
    const panel = page.getByRole('dialog', { name: '顯示欄位', exact: true });
    const b = await box(page, panel);
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.bottom).toBeLessThanOrEqual(b.vh);
    for (const end of ['first', 'last'] as const) {
      const item = panel.getByRole('checkbox')[end]();
      await item.scrollIntoViewIfNeeded();
      await expect(item).toBeInViewport({ ratio: 1 });
    }
  });
}

for (const width of [390, 768, 1024, 1280, 1440, 1920]) {
  test(`calendar buttons stay inside their field at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, 'form-page');
    const over = await page.getByRole('button', { name: /日曆/ }).evaluateAll((buttons) =>
      buttons.map((button) => {
        const row = button.parentElement as HTMLElement;
        return Math.round(button.getBoundingClientRect().right - row.getBoundingClientRect().right);
      }),
    );
    expect(over.length).toBeGreaterThan(0);
    for (const px of over) expect(px).toBeLessThanOrEqual(0);
  });
}

test.describe('on a phone', () => {
  test.use(PHONE);

  test('opening the filters brings the panel into view and moves focus to it', async ({ page }) => {
    await open(page, 'grid');
    await page.getByRole('button', { name: '篩選', exact: true }).click();
    const panel = page.getByRole('region', { name: '篩選', exact: true });
    await expect(panel).toBeFocused();
    const b = await box(page, panel);
    expect(b.y).toBeGreaterThanOrEqual(56);
    expect(b.y).toBeLessThan(b.vh / 2);
  });

  test('a row keeps only its ⋯, whose menu lists the exposed actions', async ({ page }) => {
    await open(page, 'grid');
    const cell = page.locator('tbody tr').first().locator('td').last();
    await expect(cell.getByRole('button')).toHaveCount(1);
    expect((await box(page, cell)).width).toBeLessThan(80);
    await cell.getByRole('button').click();
    // 出貨 is the button this row shows on a wide screen.
    await expect(page.getByRole('menuitem', { name: /^出貨/ })).toBeVisible();
  });

  for (const route of [
    'form-page',
    'inputs',
    'grid',
    'text-input',
    'form-fields',
    'form-composition',
    'structural-fields',
  ]) {
    test(`text fields on ${route} are 16px, so iOS does not zoom in`, async ({ page }) => {
      await open(page, route);
      const small = await page
        .locator('input, textarea, select, [contenteditable="true"]')
        .evaluateAll((fields) =>
          fields
            .filter(
              (f) =>
                f.getClientRects().length > 0 &&
                !/^(checkbox|radio|range|color|file|hidden)$/.test(f.getAttribute('type') ?? ''),
            )
            .filter((f) => Number.parseFloat(getComputedStyle(f).fontSize) < 16)
            .map((f) => f.outerHTML.slice(0, 160)),
        );
      expect(small).toEqual([]);
    });
  }
});
