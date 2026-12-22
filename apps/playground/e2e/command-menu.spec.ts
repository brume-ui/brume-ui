import { expect, openPage, test } from './support';

const TITLE = '搜尋頁面與操作';

test('command menu: shortcut, filter, arrows, Enter runs the command', async ({ page }) => {
  await openPage(page, 'shell', 'light');
  await page.keyboard.press('Control+k');
  const menu = page.getByRole('dialog', { name: TITLE });
  const input = menu.getByRole('combobox', { name: TITLE });
  await expect(input).toBeFocused();
  const list = menu.getByRole('listbox', { name: TITLE });
  await expect(input).toHaveAttribute('aria-controls', (await list.getAttribute('id')) ?? '');
  const options = list.getByRole('option');
  await expect(options.first()).toHaveText('儀表板');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  // Arrow keys move the active option while focus stays in the field.
  await page.keyboard.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(input).toHaveAttribute(
    'aria-activedescendant',
    (await options.nth(1).getAttribute('id')) ?? '',
  );
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(options.last()).toHaveAttribute('aria-selected', 'true');
  await expect(input).toBeFocused();
  // Results are not tab stops: Tab leaves the field for the dialog's close button.
  await page.keyboard.press('Tab');
  await expect(menu.getByRole('button', { name: '關閉' })).toBeFocused();
  await input.focus();

  await input.fill('zzz');
  await expect(options).toHaveCount(0);
  await expect(menu.getByRole('status')).toHaveText('沒有符合的項目');
  await input.fill('指令');
  await expect(options).toHaveText(['新增使用者（指令）']);
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  const created = page.getByRole('dialog', { name: '新增使用者' });
  await expect(created).toBeVisible();

  // Another dialog is showing: the shortcut does not stack the menu on top of it.
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await created.getByRole('button', { name: '取消' }).click();
  await expect(created).toBeHidden();
});

test('command menu: Escape closes without running anything', async ({ page }) => {
  await openPage(page, 'shell', 'light');
  await page.keyboard.press('Control+k');
  const menu = page.getByRole('dialog', { name: TITLE });
  await menu.getByRole('combobox').fill('指令');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

for (const width of [1280, 390]) {
  test(`command menu: the header button opens it without a keyboard (${width})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await openPage(page, 'shell', 'light');
    const button = page.getByRole('banner').getByRole('button', { name: TITLE });
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute('title', /K）$/);
    await button.click();
    const menu = page.getByRole('dialog', { name: TITLE });
    await expect(menu.getByRole('combobox')).toBeFocused();
    await menu.getByRole('option', { name: '新增使用者（指令）' }).click();
    await expect(page.getByRole('dialog', { name: '新增使用者' })).toBeVisible();
    await page.keyboard.press('Escape');
    await button.click();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
}
