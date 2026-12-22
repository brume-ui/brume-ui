import { expect, test } from './support';

const focusedDay = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.activeElement?.getAttribute('aria-label'));

test('calendar: the day grid is one tab stop and is driven by the keyboard', async ({ page }) => {
  await page.goto('/#/form-fields?example=form.field.date');
  const field = page.getByTestId('pg-form-fields').getByLabel('日期時間', { exact: true });
  await expect(field).toHaveValue('2026-11-01');
  await page.getByRole('button', { name: '日曆 · 日期時間' }).click();
  const dialog = page.getByRole('dialog', { name: '日期時間' });
  const grid = dialog.getByRole('grid', { name: '2026年11月' });
  await expect(grid.getByRole('columnheader')).toHaveText([
    '日',
    '一',
    '二',
    '三',
    '四',
    '五',
    '六',
  ]);
  await expect(grid.getByRole('gridcell')).toHaveCount(30);
  await expect(grid.locator('button[tabindex="0"]')).toHaveCount(1);
  await expect(grid.getByRole('gridcell', { selected: true })).toHaveText('1');

  // Tab from the month buttons lands on the selected day; the next Tab leaves the grid.
  await dialog.getByRole('button', { name: '下月' }).focus();
  await page.keyboard.press('Tab');
  expect(await focusedDay(page)).toBe('2026-11-01');
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: '套用' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  expect(await focusedDay(page)).toBe('2026-11-01');

  await page.keyboard.press('ArrowRight');
  expect(await focusedDay(page)).toBe('2026-11-02');
  await page.keyboard.press('ArrowDown');
  expect(await focusedDay(page)).toBe('2026-11-09');
  await page.keyboard.press('End');
  expect(await focusedDay(page)).toBe('2026-11-14');
  await page.keyboard.press('Home');
  expect(await focusedDay(page)).toBe('2026-11-08');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowUp');
  expect(await focusedDay(page)).toBe('2026-10-31');
  await expect(dialog.getByText('2026 / 10')).toBeVisible();
  await page.keyboard.press('PageDown');
  // November has no 31st: paging keeps to the last day of the shorter month.
  expect(await focusedDay(page)).toBe('2026-11-30');
  await page.keyboard.press('PageDown');
  expect(await focusedDay(page)).toBe('2026-12-30');
  await expect(dialog.getByText('2026 / 12')).toBeVisible();
  await page.keyboard.press('PageUp');
  expect(await focusedDay(page)).toBe('2026-11-30');
  await expect(grid.locator('button[tabindex="0"]')).toHaveCount(1);

  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('button', { name: '2026-11-30' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(field).toHaveValue('2026-11-01');
  await dialog.getByRole('button', { name: '套用' }).click();
  await expect(dialog).toBeHidden();
  await expect(field).toHaveValue('2026-11-30');
  await expect(page.getByTestId('form-draft')).toContainText('"value": "2026-11-30"');
});

test('calendar: Escape keeps the value, and a datetime keeps its time', async ({ page }) => {
  await page.goto('/#/form-fields?example=form.field.datetime');
  const field = page.getByTestId('pg-form-fields').getByLabel('日期時間', { exact: true });
  await expect(field).toHaveValue('2026-11-01T09:30');
  const open = page.getByRole('button', { name: '日曆 · 日期時間' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: '日期時間' });
  await dialog.getByRole('button', { name: '2026-11-20' }).click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(field).toHaveValue('2026-11-01T09:30');
  await open.click();
  await expect(dialog.getByLabel('時間')).toHaveValue('09:30');
  await dialog.getByRole('button', { name: '2026-11-20' }).focus();
  await page.keyboard.press('Space');
  await dialog.getByRole('button', { name: '套用' }).click();
  await expect(dialog).toBeHidden();
  await expect(field).toHaveValue('2026-11-20T09:30');
});

test('calendar: each end of a range cannot pass the other', async ({ page }) => {
  await page.goto('/#/form-fields?example=form.field.dateRange');
  const start = page.getByTestId('pg-form-fields').getByLabel('日期時間（起）', { exact: true });
  const end = page.getByTestId('pg-form-fields').getByLabel('日期時間（迄）', { exact: true });
  await expect(start).toHaveValue('2026-11-01');
  await expect(end).toHaveValue('2026-11-02');
  await expect(start).toHaveAttribute('max', '2026-11-02');
  await expect(end).toHaveAttribute('min', '2026-11-01');
  await page.getByRole('button', { name: '日曆 · 日期時間（起）' }).click();
  const dialog = page.getByRole('dialog', { name: '日期時間（起）' });
  const late = dialog.getByRole('button', { name: '2026-11-03' });
  await expect(late).toHaveAttribute('aria-disabled', 'true');
  await late.click({ force: true });
  await expect(late).toHaveAttribute('aria-pressed', 'false');
  await dialog.getByRole('button', { name: '2026-11-02' }).click();
  await dialog.getByRole('button', { name: '套用' }).click();
  await expect(dialog).toBeHidden();
  await expect(start).toHaveValue('2026-11-02');
  await expect(end).toHaveAttribute('min', '2026-11-02');
});
