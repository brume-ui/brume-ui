import { expect, test } from './support';

test('remote tree dialog: paging, search and selections kept across pages', async ({ page }) => {
  await page.goto('/#/form-behaviors?example=form.behavior.remote-tree');
  // Read-only: labels come from the tree endpoint (both ids live on its second page).
  await expect(page.getByText('高雄、花蓮', { exact: true })).toBeVisible();

  const opener = page.getByRole('button', { name: '選擇 配送地區 (1)' });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: '配送地區' });
  const item = (name: string) => dialog.getByRole('treeitem', { name, exact: true });
  await expect(item('北部')).toBeVisible();
  await expect(item('臺北')).toHaveAttribute('aria-checked', 'true');
  await expect(item('南部')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: '上一頁' })).toBeDisabled();

  await dialog.getByRole('button', { name: '下一頁' }).click();
  await expect(item('南部')).toBeVisible();
  await expect(item('北部')).toHaveCount(0);
  await item('高雄').click();
  await expect(item('高雄')).toHaveAttribute('aria-checked', 'true');
  await dialog.getByRole('button', { name: '下一頁' }).click();
  await expect(item('離島')).toBeVisible();
  await expect(dialog.getByRole('button', { name: '下一頁' })).toBeDisabled();

  // Searching asks the endpoint and starts again from its first page.
  await dialog.getByRole('searchbox', { name: '搜尋' }).fill('花蓮');
  await expect(item('東部')).toBeVisible();
  await expect(item('離島')).toHaveCount(0);
  await dialog.getByRole('button', { name: '花蓮', exact: true }).click();
  await expect(item('花蓮')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(item('花蓮')).toHaveAttribute('aria-checked', 'true');
  await dialog.getByRole('searchbox', { name: '搜尋' }).fill('沒有這個地區');
  await expect(dialog.getByText('沒有符合的項目')).toBeVisible();

  await dialog.getByRole('button', { name: '套用' }).click();
  await expect(dialog).toBeHidden();
  // Ids picked on other pages (and the one loaded with the form) are all still there.
  await expect(page.getByRole('button', { name: '選擇 配送地區 (3)' })).toBeVisible();
  const draft = page.getByTestId('form-draft');
  await expect(draft).toContainText('"taipei"');
  await expect(draft).toContainText('"kaohsiung"');
  await expect(draft).toContainText('"hualien"');

  // Escape discards what was ticked in the dialog.
  await page.getByRole('button', { name: '選擇 配送地區 (3)' }).click();
  await item('新北').click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: '選擇 配送地區 (3)' })).toBeFocused();
  await expect(draft).not.toContainText('"newtaipei"');
});

test('remote dual listbox: search, load more, label backfill and ordered selection', async ({
  page,
}) => {
  await page.goto('/#/form-behaviors?example=form.behavior.remote-listbox');
  const available = page.getByRole('listbox', { name: '推薦商品 可選' });
  const selected = page.getByRole('listbox', { name: '推薦商品 已選' });
  // 商品 25 is not on the first page of ten: its label is resolved on its own.
  await expect(selected.getByRole('option')).toHaveText(['商品 25']);
  await expect(available.getByRole('option')).toHaveCount(10);
  await expect(available.getByRole('option', { name: '商品 25', exact: true })).toHaveCount(0);

  const more = page.getByRole('button', { name: '載入更多' });
  await more.click();
  await expect(available.getByRole('option')).toHaveCount(20);

  await page.getByRole('textbox', { name: '篩選推薦商品 可選' }).fill('商品 4');
  await expect(available.getByRole('option')).toHaveCount(10);
  await expect(available.getByRole('option').first()).toHaveText('商品 4');
  await expect(available.getByRole('option', { name: '商品 49', exact: true })).toHaveCount(0);
  await more.click();
  await expect(available.getByRole('option', { name: '商品 49', exact: true })).toBeVisible();
  await expect(more).toHaveCount(0);

  const add = page.getByRole('button', { name: '加入選取項目' });
  await available.getByRole('option', { name: '商品 49', exact: true }).click();
  await add.click();
  await available.getByRole('option', { name: '商品 4', exact: true }).click();
  await add.click();
  // The value keeps the order the options were added in, not the options' own order.
  await expect(selected.getByRole('option')).toHaveText(['商品 25', '商品 49', '商品 4']);
  await expect(page.getByTestId('form-draft')).toContainText(
    /"products": \[\s*"25",\s*"49",\s*"4"\s*\]/,
  );
  await expect(available.getByRole('option', { name: '商品 49', exact: true })).toHaveCount(0);
});
