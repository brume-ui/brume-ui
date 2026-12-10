import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { animationsIdle, expect, SCHEMES, type Scheme, storeScheme, test } from './support';

/*
 * Real-browser tests of #/step-form (phase 5-1): a 合作申請 form in steps with drafts. The demo's
 * fake server answers the step checks, drafts, uploads and the submit in the page; 請求紀錄 lists
 * what the page asked for.
 */

type Example = 'form.steps' | 'form.steps.edit' | 'form.drafts';

async function open(page: Page, example: Example = 'form.steps', scheme: Scheme = 'light') {
  await storeScheme(page, scheme);
  await page.goto(`/#/step-form?example=${example}`);
  await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
  await expect(page.getByTestId('pg-step-form')).toBeVisible();
  await expect(page.locator('[data-form-step]:not([hidden])')).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await animationsIdle(page);
}

const main = (page: Page) => page.getByRole('main');
/** The wide stepper list (hidden below `sm`). */
const stepper = (page: Page) => main(page).locator('ol:has(> li[data-state])').first();
const step = (page: Page, title: string): Locator =>
  stepper(page).locator('li[data-state]').filter({ hasText: title });
const currentStep = (page: Page) => stepper(page).locator('[aria-current="step"]');
const logOf = async (page: Page): Promise<string[]> =>
  (await page.getByTestId('step-form-log').locator('li').allTextContents()).map((l) => l.trim());
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });

async function noHorizontalScroll(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
}

async function expectNoViolations(page: Page, label: string): Promise<void> {
  await animationsIdle(page);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map((v) => ({
      id: v.id,
      help: v.help,
      nodes: v.nodes.map((n) => `${n.target.join(' ')} — ${n.failureSummary}`),
    })),
    label,
  ).toEqual([]);
}

async function passFirstStep(page: Page, kind: '個人' | '企業', name = '林予晴') {
  await main(page).getByRole('radio', { name: kind }).click();
  await main(page).getByLabel('聯絡人').fill(name);
  await button(page, '下一步').click();
}

/** Edit mode: change the e-mail to one the final submit rejects, from the 確認 step. */
async function failFinalSubmitFromLastStep(page: Page) {
  await step(page, '聯絡方式').getByRole('button').click();
  await main(page).getByLabel('電子郵件').fill('taken@example.test');
  await step(page, '確認').getByRole('button').click();
  await expect(currentStep(page)).toContainText('確認');
  await button(page, '儲存').click();
  await expect(currentStep(page)).toContainText('申請類型');
}

test.describe('create mode', () => {
  test('client rules, a server rejection, and moving on with an autosave', async ({ page }) => {
    await open(page);
    await expect(currentStep(page)).toContainText('申請類型');
    await expect(step(page, '公司資料')).toHaveCount(0);
    await expect(step(page, '聯絡方式').locator('[aria-disabled="true"]')).toHaveCount(1);
    await expect(button(page, '上一步')).toHaveCount(0);
    await expect(button(page, '送出申請')).toHaveCount(0);

    await button(page, '下一步').click();
    await expect(main(page).getByText('請選擇申請身分。').first()).toBeVisible();
    expect(await logOf(page)).toEqual([]);

    await passFirstStep(page, '企業', 'error');
    await expect(main(page).getByText('這位聯絡人已經申請過了。').first()).toBeVisible();
    await expect(currentStep(page)).toContainText('申請類型');
    // Focus moves to the errored field once the controls are enabled again.
    await expect(main(page).getByLabel('聯絡人')).toBeFocused();

    await main(page).getByLabel('聯絡人').fill('林予晴');
    await button(page, '下一步').click();
    await expect(currentStep(page)).toContainText('公司資料');
    await expect(page.getByRole('heading', { name: '公司資料' })).toBeFocused();
    await expect
      .poll(() => logOf(page))
      .toContain('request PUT /admin/partners/_brume/draft step=company');
    await expect(page.getByText('草稿已儲存')).toBeVisible();
  });

  test('a flipped condition removes its step and its values are not sent (Review Focus 1)', async ({
    page,
  }) => {
    await open(page);
    await passFirstStep(page, '企業');
    await expect(currentStep(page)).toContainText('公司資料');
    await main(page).getByLabel('公司名稱').fill('晨霧設計有限公司');
    await button(page, '上一步').click();
    await expect(main(page).getByLabel('聯絡人')).toHaveValue('林予晴');
    await main(page).getByRole('radio', { name: '個人' }).click();
    await expect(step(page, '公司資料')).toHaveCount(0);
    await button(page, '下一步').click();
    await expect(currentStep(page)).toContainText('聯絡方式');
    await main(page).getByLabel('電子郵件').fill('yuqing@morningmist.example');
    await button(page, '下一步').click();
    await expect(currentStep(page)).toContainText('確認');
    await expect(button(page, '下一步')).toHaveCount(0);
    await expect(main(page).getByLabel('儲存後')).toBeVisible();
    await button(page, '送出申請').click();
    // The demo logs the value keys a submit sent: no 公司資料 values.
    await expect
      .poll(async () =>
        (await logOf(page)).find((line) => line.startsWith('request POST /admin/partners values=')),
      )
      .toBe('request POST /admin/partners values=email, kind, name, note, password, phone');
    await expect(page.getByText('已送出合作申請。')).toBeVisible();
  });

  test('the stepper jumps back without an autosave, and forward only through 下一步', async ({
    page,
  }) => {
    await open(page);
    await passFirstStep(page, '個人');
    await expect(currentStep(page)).toContainText('聯絡方式');
    const saves = (await logOf(page)).filter((line) => line.startsWith('request PUT')).length;
    await step(page, '申請類型').getByRole('button').click();
    await expect(currentStep(page)).toContainText('申請類型');
    await expect(step(page, '聯絡方式').getByRole('button')).toHaveCount(0);
    expect((await logOf(page)).filter((line) => line.startsWith('request PUT'))).toHaveLength(
      saves,
    );
  });
});

test.describe('edit mode', () => {
  test('every step is reachable and has the submit button', async ({ page }) => {
    await open(page, 'form.steps.edit');
    await expect(stepper(page).getByRole('button')).toHaveCount(4);
    await expect(button(page, '儲存')).toBeVisible();
    await step(page, '確認').getByRole('button').click();
    await expect(currentStep(page)).toContainText('確認');
    await expect(button(page, '儲存')).toBeVisible();
    expect(await logOf(page)).toEqual([]);
  });

  test('a final 422 on an earlier step jumps there and marks every errored step (Review Focus 5)', async ({
    page,
  }) => {
    await open(page, 'form.steps.edit');
    await failFinalSubmitFromLastStep(page);
    await expect(step(page, '申請類型')).toHaveAttribute('data-error', 'true');
    await expect(step(page, '聯絡方式')).toHaveAttribute('data-error', 'true');
    await expect(step(page, '確認')).not.toHaveAttribute('data-error', 'true');
    await expect(main(page).getByLabel('聯絡人')).toBeFocused();
    await expect(main(page).getByLabel('聯絡人')).toHaveValue('林予晴');
    await expect(main(page).getByText('這位聯絡人剛被另一位同事登記了。').first()).toBeVisible();
  });
});

test.describe('drafts', () => {
  test('繼續填寫 restores the values, the step and the attachment name', async ({ page }) => {
    await open(page, 'form.drafts');
    await expect(main(page).getByText('你在 12/09 14:30 存了一份草稿')).toBeVisible();
    await expect(main(page).getByText('密碼欄位不會存進草稿，請重新輸入。')).toBeVisible();
    await button(page, '繼續填寫').click();
    await expect(currentStep(page)).toContainText('聯絡方式');
    await expect(main(page).getByText(/存了一份草稿/)).toHaveCount(0);
    await step(page, '公司資料').getByRole('button').click();
    await expect(main(page).getByLabel('公司名稱')).toHaveValue('山嵐咖啡工作室');
    await expect(main(page).getByText('營業登記證明.pdf', { exact: true })).toBeVisible();
  });

  test('捨棄草稿 sends DELETE and hides the banner', async ({ page }) => {
    await open(page, 'form.drafts');
    await button(page, '捨棄草稿').click();
    await expect(main(page).getByText(/存了一份草稿/)).toHaveCount(0);
    expect(await logOf(page)).toEqual(['request DELETE /admin/partners/_brume/draft']);
    await expect(main(page).getByLabel('聯絡人')).toHaveValue('');
  });

  test('存草稿 asks before replacing the saved draft; 取消 keeps it, 取代草稿 replaces it', async ({
    page,
  }) => {
    await open(page, 'form.drafts');
    await main(page).getByLabel('聯絡人').fill('王小明');
    await button(page, '存草稿').click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('取代先前的草稿？');
    await expect(dialog).toContainText('你在 12/09 14:30 存的草稿會被目前的內容取代。');
    await dialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(await logOf(page)).toEqual([]);
    await expect(main(page).getByText('你在 12/09 14:30 存了一份草稿')).toBeVisible();
    await button(page, '存草稿').click();
    await dialog.getByRole('button', { name: '取代草稿', exact: true }).click();
    await expect(page.getByText('草稿已儲存')).toBeVisible();
    expect(await logOf(page)).toEqual(['request PUT /admin/partners/_brume/draft step=type']);
    await expect(main(page).getByText(/存了一份草稿/)).toHaveCount(0);
  });

  test('a failed save says so and keeps the values', async ({ page }) => {
    await open(page);
    await main(page).getByLabel('聯絡人').fill('草稿失敗');
    await button(page, '存草稿').click();
    await expect(page.getByText('草稿儲存失敗，畫面上的資料仍保留')).toBeVisible();
    await expect(main(page).getByLabel('聯絡人')).toHaveValue('草稿失敗');
  });
});

test.describe('narrow screen (390 px)', () => {
  test.use({ viewport: { width: 390, height: 900 } });
  test('the stepper collapses to one line that lists every step', async ({ page }) => {
    await open(page, 'form.steps.edit');
    await expect(stepper(page)).toBeHidden();
    const toggle = main(page).getByRole('button', { name: /第 1／4 步：申請類型/ });
    await expect(toggle).toBeVisible();
    await toggle.click();
    const list = main(page).locator(`#${await toggle.getAttribute('aria-controls')}`);
    await expect(list.locator('li')).toHaveCount(4);
    await list.getByRole('button', { name: /確認/ }).click();
    await expect(main(page).getByRole('button', { name: /第 4／4 步：確認/ })).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
  });
});

for (const scheme of SCHEMES) {
  for (const width of [1440, 390]) {
    test.describe(`step form ${scheme} ${width}px`, () => {
      // Tall enough for the whole page, so the sticky footer sits after the form, not over it.
      test.use({ viewport: { width, height: 1600 } });
      test(`axe and screenshots (${scheme}, ${width})`, async ({ page }) => {
        await open(page, 'form.drafts', scheme);
        expect(await noHorizontalScroll(page)).toBe(true);
        await expectNoViolations(page, `draft banner ${scheme} ${width}`);
        await expect(main(page)).toHaveScreenshot(`steps-draft-${scheme}-${width}.png`);

        await open(page, 'form.steps.edit', scheme);
        if (width < 640) {
          // Narrow: open the compact list and reach the steps from there.
          const toggle = () => main(page).getByRole('button', { name: /^第 \d／4 步/ });
          await toggle().click();
          await main(page)
            .getByRole('button', { name: /聯絡方式/ })
            .click();
          await main(page).getByLabel('電子郵件').fill('taken@example.test');
          await toggle().click();
          await main(page).getByRole('button', { name: /確認/ }).click();
          await button(page, '儲存').click();
          await expect(toggle()).toContainText('申請類型');
        } else {
          await failFinalSubmitFromLastStep(page);
        }
        await expect(
          main(page).getByText('這位聯絡人剛被另一位同事登記了。').first(),
        ).toBeVisible();
        expect(await noHorizontalScroll(page)).toBe(true);
        await expectNoViolations(page, `final 422 ${scheme} ${width}`);
        await expect(main(page)).toHaveScreenshot(`steps-error-${scheme}-${width}.png`);
      });
    });
  }
}
