import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { animationsIdle, test as base, expect, type Scheme, storeScheme } from './support';

/*
 * Real-browser tests of the markdown and map fields through the focused demos
 * #/form-fields?example=form.field.markdown and form.field.map. Values are read from the form itself
 * (「目前草稿」/「實際請求值」/「記憶體接受值」), not only from the DOM.
 *
 * Nothing leaves the origin: tile requests are fulfilled with one fixed PNG, Google is aborted, and
 * the geocoder is the demo's in-page mock. A request to any other host fails the test.
 */

const FIELD = (type: string) => `/#/form-fields?example=form.field.${type}`;
const TILE_HOST = 'tile.openstreetmap.org';
/** Every host a Google Maps load could contact. */
const GOOGLE_HOSTS =
  /^https?:\/\/([a-z0-9-]+\.)*(googleapis|gstatic|google|googleusercontent)\.com\//i;
/** One 1x1 PNG answers every tile (it is scaled to the tile size). */
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const PNG_BYTES = [...TILE_PNG];
const COORDINATE = /^-?\d+(\.\d{1,7})?$/;

interface Net {
  /** Tile URLs requested, in order. */
  tiles: string[];
  google: string[];
  /** Replace the default tile answer (e.g. abort them all). */
  tilesMode: { current: 'png' | 'abort' };
  /** Console errors that this test expects (a blocked tile or chunk logs one). */
  allowFailedLoads(): void;
}

const test = base.extend<{ net: Net }>({
  net: [
    async ({ page, consoleErrors, baseURL }, use) => {
      const tiles: string[] = [];
      const google: string[] = [];
      const external: string[] = [];
      const tilesMode: Net['tilesMode'] = { current: 'png' };
      await page.route(`**/${TILE_HOST}/**`, (route) => {
        tiles.push(route.request().url());
        return tilesMode.current === 'abort'
          ? route.abort('failed')
          : route.fulfill({
              status: 200,
              contentType: 'image/png',
              headers: { 'cache-control': 'no-store' },
              body: TILE_PNG,
            });
      });
      await page.route(GOOGLE_HOSTS, (route) => {
        google.push(route.request().url());
        return route.abort('blockedbyclient');
      });
      page.on('request', (request) => {
        const url = request.url();
        if (/^(data|blob|about):/.test(url)) return;
        const { origin, hostname } = new URL(url);
        if (
          origin === new URL(baseURL ?? '').origin ||
          hostname === TILE_HOST ||
          GOOGLE_HOSTS.test(url)
        )
          return;
        external.push(url);
      });
      await use({
        tiles,
        google,
        tilesMode,
        allowFailedLoads: () => {
          // A blocked resource logs one console error per request; nothing else may be in there.
          const stray = consoleErrors.filter(
            (line) =>
              !/Failed to load resource|ERR_FAILED|ERR_BLOCKED|Unable to preload CSS|dynamically imported module/i.test(
                line,
              ),
          );
          consoleErrors.length = 0;
          expect(stray, 'unexpected console errors').toEqual([]);
        },
      });
      expect(external, 'requests left the origin').toEqual([]);
    },
    { auto: true },
  ],
});

async function open(page: Page, type: 'markdown' | 'map', scheme?: Scheme) {
  if (scheme) await storeScheme(page, scheme);
  await page.goto(FIELD(type));
  await expect(page.getByTestId('pg-form-fields')).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

const json = async (page: Page, id: string): Promise<Record<string, unknown>> =>
  JSON.parse((await page.getByTestId(id).textContent()) ?? '{}');
const draft = (page: Page) => json(page, 'form-draft');
const wire = (page: Page) => json(page, 'form-wire');
const saved = (page: Page) => json(page, 'form-saved');
const save = (page: Page) =>
  page.getByRole('button', { name: '儲存後繼續編輯', exact: true }).click();
const requests = (page: Page) => page.getByTestId('request-count');
const noPageScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

async function axe(page: Page) {
  await animationsIdle(page);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }))).toEqual(
    [],
  );
}

// ---------------------------------------------------------------------------------------------
// markdown
// ---------------------------------------------------------------------------------------------

const EDITOR_PATH: Record<string, string> = {
  商品說明: '[data-field-path="description"]',
  '品牌故事（可貼圖）': '[data-field-path="story"]',
  段落內容: '[data-field-path^="sections."]',
};

/**
 * The editor of a field by its label: root, textarea, toolbar and preview. Located by the field's
 * path, not by role: the textarea is `hidden` while the narrow layout shows the preview tab.
 */
function editor(page: Page, label: string) {
  const root = page.locator(`${EDITOR_PATH[label]} .br-markdown-editor`);
  return {
    root,
    text: root.locator('textarea'),
    toolbar: root.getByRole('toolbar'),
    preview: root.locator('.br-markdown'),
    tool: (name: string | RegExp) => root.getByRole('button', { name }),
  };
}

const HOSTILE = [
  '<script>window.__xss = 1</script>',
  '',
  '<img src=x onerror="window.__xss = 1">',
  '',
  '[惡意連結](javascript:alert(1))',
  '',
  '![惡意圖片](data:text/html,<script>window.__xss=1</script>)',
  '',
  '<vbscript:msgbox(1)>',
  '',
  '[實體編碼連結](&#106;avascript&#58;alert(1))',
  '',
  '[正常連結](https://example.test/ok)',
  '',
].join('\n');

/** The rendered DOM below `root` carries no executable markup and no unsafe URL. */
async function expectInert(root: Locator) {
  const found = await root.evaluate((el) => ({
    executable: el.querySelectorAll('script, iframe, object, embed, style, form').length,
    handlers: [...el.querySelectorAll('*')].flatMap((node) =>
      node.getAttributeNames().filter((name) => /^on/i.test(name)),
    ),
    urls: [...el.querySelectorAll('[href], [src], [action], [formaction]')].map(
      (node) => node.getAttribute('href') ?? node.getAttribute('src') ?? '',
    ),
    anchors: [...el.querySelectorAll('a[href]')].map((a) => ({
      href: a.getAttribute('href'),
      rel: a.getAttribute('rel'),
      target: a.getAttribute('target'),
    })),
    xss: (window as unknown as { __xss?: number }).__xss ?? null,
  }));
  expect(found.executable).toBe(0);
  expect(found.handlers).toEqual([]);
  for (const url of found.urls)
    expect(url, 'unsafe URL kept').not.toMatch(/^[\s\p{Cc}]*(javascript|vbscript|data):/iu);
  for (const a of found.anchors) {
    expect(a.rel).toBe('noopener noreferrer');
    expect(a.target).toBe('_blank');
  }
  expect(found.xss).toBeNull();
}

test.describe('markdown: safety (Review Focus 1)', () => {
  test('typed hostile source renders as inert text in the preview and is stored unchanged', async ({
    page,
  }) => {
    await open(page, 'markdown');
    const description = editor(page, '商品說明');
    await description.text.fill(HOSTILE);
    await expect(description.preview.locator('a[href="https://example.test/ok"]')).toBeVisible();
    await expectInert(description.preview);
    // The script and the image are shown as text, not dropped silently.
    await expect(description.preview).toContainText('<script>window.__xss = 1</script>');
    await expect(description.preview).toContainText('<img src=x onerror=');
    // The stored text is the typed text, untouched.
    await save(page);
    await expect.poll(async () => (await saved(page)).description).toBe(HOSTILE);
    expect((await wire(page)).description).toBe(HOSTILE);
  });

  test('the read-only view holds the same hostile samples and renders them inertly', async ({
    page,
  }) => {
    await open(page, 'markdown');
    const published = page.locator('[data-field-path="published"] .br-markdown');
    await expect(published.locator('h3')).toHaveText('安全示範（以下都不會執行）');
    await expect(published).toContainText('<script>window.__xss = 1</script>');
    await expectInert(published);
    // The sample the view shows is the sample the form sends, byte for byte.
    const shown = (await draft(page)).published;
    await save(page);
    await expect.poll(async () => (await wire(page)).published).toBe(shown);
  });
});

test.describe('markdown: toolbar, undo, IME, Tab (Review Focus 2)', () => {
  test('a toolbar action is undone by the native Ctrl/Cmd+Z', async ({ page }) => {
    await open(page, 'markdown');
    const { text, tool } = editor(page, '商品說明');
    await text.fill('');
    await text.focus();
    await page.keyboard.type('hello');
    await page.keyboard.press('ControlOrMeta+a');
    await tool(/^粗體/).click();
    await expect(text).toHaveValue('**hello**');
    await expect(text).toBeFocused();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(text).toHaveValue('hello');
    // The form state followed the undo.
    await expect.poll(async () => (await draft(page)).description).toBe('hello');
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(text).toHaveValue('**hello**');
  });

  test('a list action and the keyboard shortcut are undone one step at a time', async ({
    page,
  }) => {
    await open(page, 'markdown');
    const { text, tool } = editor(page, '商品說明');
    await text.fill('');
    await text.focus();
    await page.keyboard.type('項目');
    await tool('項目清單').click();
    await expect(text).toHaveValue('- 項目');
    await page.keyboard.press('ControlOrMeta+b');
    await expect(text).toHaveValue(/\*\*/);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(text).toHaveValue('- 項目');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(text).toHaveValue('項目');
  });

  test('no toolbar action, shortcut or list continuation fires during an IME composition', async ({
    page,
  }) => {
    await open(page, 'markdown');
    const { text, tool } = editor(page, '商品說明');
    await text.fill('- 注音');
    await text.focus();
    await page.keyboard.press('ControlOrMeta+a');
    const result = await text.evaluate((el) => {
      const area = el as HTMLTextAreaElement;
      area.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      const key = (init: KeyboardEventInit) =>
        area.dispatchEvent(
          new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
        );
      // true = nobody called preventDefault, i.e. the editor left the key alone.
      const shortcut = key({ key: 'b', ctrlKey: true, metaKey: true, isComposing: true });
      area.setSelectionRange(area.value.length, area.value.length);
      const enter = key({ key: 'Enter', isComposing: true });
      const legacy = key({ key: 'Enter', keyCode: 229 });
      return { shortcut, enter, legacy, value: area.value };
    });
    expect(result).toEqual({ shortcut: true, enter: true, legacy: true, value: '- 注音' });
    // The toolbar is inert too while composing.
    await page.keyboard.press('ControlOrMeta+a');
    await tool(/^粗體/).click();
    await expect(text).toHaveValue('- 注音');
    // After the composition the same actions work again (the selection is still everything).
    await text.evaluate((el) =>
      el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })),
    );
    await tool(/^粗體/).click();
    await expect(text).toHaveValue('**- 注音**');
    // ...and Enter continues a list again.
    await text.fill('- 注音');
    await text.focus();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await expect(text).toHaveValue('- 注音\n- ');
  });

  test('Tab leaves the editor, in both directions, without inserting a tab', async ({ page }) => {
    await open(page, 'markdown');
    const { text, toolbar } = editor(page, '商品說明');
    await text.fill('abc');
    await text.focus();
    await page.keyboard.press('Tab');
    await expect(text).not.toBeFocused();
    await expect(text).toHaveValue('abc');
    await page.keyboard.press('Shift+Tab');
    await expect(text).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(toolbar.getByRole('button').first()).toBeFocused();
    // The toolbar is one tab stop with arrow-key movement.
    await page.keyboard.press('ArrowRight');
    await expect(toolbar.getByRole('button').nth(1)).toBeFocused();
  });

  test('an image inserted from the toolbar keeps native undo and lands at the caret', async ({
    page,
  }) => {
    await open(page, 'markdown');
    const { text, tool } = editor(page, '品牌故事（可貼圖）');
    await text.fill('');
    await text.focus();
    await page.keyboard.type('前文後文');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    const chooser = page.waitForEvent('filechooser');
    await tool('插入圖片').click();
    await (await chooser).setFiles({
      name: 'tea shop.png',
      mimeType: 'image/png',
      buffer: TILE_PNG,
    });
    await expect(text).toHaveValue('前文![tea shop](/demo/rich-text/uploaded.svg?upload=1)後文');
    await expect(text).toBeFocused();
    // Undo restores the text before the insertion: the placeholder first, then the original text.
    await page.keyboard.press('ControlOrMeta+z');
    await expect(text).toHaveValue('前文![上傳中… 1]()後文');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(text).toHaveValue('前文後文');
  });
});

test.describe('markdown: images and uploads', () => {
  test('a failed upload leaves no placeholder and shows the reply', async ({ page }) => {
    await open(page, 'markdown');
    const { text, root } = editor(page, '品牌故事（可貼圖）');
    await page.getByLabel('模擬上傳失敗').check();
    await text.fill('文字');
    const chooser = page.waitForEvent('filechooser');
    await root.getByRole('button', { name: '插入圖片' }).click();
    await (await chooser).setFiles({ name: 'a.png', mimeType: 'image/png', buffer: TILE_PNG });
    await expect(root.getByRole('alert')).toContainText(
      '模擬伺服器拒絕：圖片未通過檢查，請換一張。',
    );
    await expect(text).toHaveValue('文字');
    await expect(root).not.toHaveAttribute('data-uploading', /.+/);
  });

  test('a dropped image uploads; a PDF or an SVG is refused before any request', async ({
    page,
  }) => {
    await open(page, 'markdown');
    const { text, root } = editor(page, '品牌故事（可貼圖）');
    await text.fill('');
    const dropFile = (name: string, type: string) =>
      root.evaluate(
        (el, { name, type, bytes }) => {
          const dt = new DataTransfer();
          dt.items.add(new File([new Uint8Array(bytes)], name, { type }));
          const event = new DragEvent('drop', {
            dataTransfer: dt,
            bubbles: true,
            cancelable: true,
          });
          el.querySelector('textarea')?.dispatchEvent(event);
          return event.defaultPrevented;
        },
        { name, type, bytes: PNG_BYTES },
      );
    // A dropped file never reaches the browser's default (it would replace the page).
    expect(await dropFile('doc.pdf', 'application/pdf')).toBe(true);
    await expect(text).toHaveValue('');
    expect(await dropFile('logo.svg', 'image/svg+xml')).toBe(true);
    await expect(root.getByRole('alert')).toContainText('不支援這種檔案格式');
    await expect(text).toHaveValue('');
    await expect(requests(page)).toContainText('上傳：0');
    expect(await dropFile('drop.png', 'image/png')).toBe(true);
    await expect(text).toHaveValue('![drop](/demo/rich-text/uploaded.svg?upload=1)');
    await expect(requests(page)).toContainText('上傳：1');
    // A field without `images` has no image button and nothing uploads there.
    await expect(
      editor(page, '商品說明').root.getByRole('button', { name: '插入圖片' }),
    ).toHaveCount(0);
  });
});

test.describe('markdown: layout', () => {
  test('at 1440 px the preview sits beside the text and follows it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, 'markdown');
    const { root, text, preview } = editor(page, '商品說明');
    await expect(root.getByRole('tablist')).toHaveCount(0);
    const a = await text.boundingBox();
    const b = await preview.boundingBox();
    expect(a && b && b.x > a.x + a.width - 1).toBe(true);
    await expect(preview.locator('h1')).toHaveText('高山烏龍茶禮盒');
    await expect(preview.locator('table')).toBeVisible();
    await expect(preview.locator('input[type="checkbox"]')).toHaveCount(3);
    // Task-list boxes in a preview are read-only: none can be toggled.
    expect(
      await preview
        .locator('input[type="checkbox"]')
        .evaluateAll((boxes) => boxes.map((box) => (box as HTMLInputElement).disabled)),
    ).toEqual([true, true, true]);
    await text.fill('# 新標題');
    await expect(preview.locator('h1')).toHaveText('新標題');
    expect(await noPageScroll(page)).toBe(true);
  });

  test('at 390 px there are two tabs and no horizontal scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await open(page, 'markdown');
    const { root, text } = editor(page, '商品說明');
    const tabs = root.getByRole('tablist', { name: '編輯與預覽' });
    await expect(tabs).toBeVisible();
    await expect(text).toBeVisible();
    await tabs.getByRole('tab', { name: '預覽' }).click();
    await expect(text).toBeHidden();
    await expect(root.locator('.br-markdown h1')).toHaveText('高山烏龍茶禮盒');
    expect(await noPageScroll(page)).toBe(true);
    await tabs.getByRole('tab', { name: '預覽' }).press('ArrowLeft');
    await expect(text).toBeVisible();
  });

  test('the counter appears near the limit and the editor never truncates', async ({ page }) => {
    await open(page, 'markdown');
    const { text, root } = editor(page, '商品說明');
    await text.fill('字'.repeat(1850));
    await expect(root.getByText('1850 / 2000 字')).toBeVisible();
    await text.fill('字'.repeat(2005));
    await expect(root.getByText('2005 / 2000 字')).toBeVisible();
    await expect(text).toHaveValue('字'.repeat(2005));
  });

  test('read-only shows the rendered text without a textarea; repeater rows each hold an editor', async ({
    page,
  }) => {
    await open(page, 'markdown');
    const published = page.locator('[data-field-path="published"]');
    await expect(published.locator('textarea')).toHaveCount(0);
    await expect(published.locator('li').first()).toHaveText('本品由山嵐茶行出貨');
    const first = editor(page, '段落內容').text.first();
    await expect(editor(page, '段落內容').text).toHaveCount(2);
    await first.fill('第一段（改）');
    await expect
      .poll(async () => ((await draft(page)).sections as { body: string }[])[0]?.body)
      .toBe('第一段（改）');
    await save(page);
    await expect.poll(async () => (await saved(page)).sections).toBeTruthy();
    expect(((await saved(page)).sections as { body: string }[]).map((x) => x.body)).toEqual([
      '第一段（改）',
      '第二段：*保存方式*，請置於陰涼處。',
    ]);
  });
});

// ---------------------------------------------------------------------------------------------
// map
// ---------------------------------------------------------------------------------------------

/** A map field's group, its map region, marker and coordinate inputs. */
function mapField(page: Page, label: string) {
  const group = page.getByRole('group', { name: label, exact: true });
  const region = group.getByRole('region', { name: `地圖：${label}` });
  return {
    group,
    region,
    marker: region.locator('.leaflet-marker-icon'),
    lat: group.getByRole('textbox', { name: '緯度', exact: true }),
    lng: group.getByRole('textbox', { name: '經度', exact: true }),
    search: group.getByRole('combobox', { name: '搜尋地點' }),
    searchButton: group.getByRole('button', { name: '搜尋', exact: true }),
    status: group.getByRole('status'),
  };
}

async function mapReady(region: Locator) {
  await expect(region.locator('.leaflet-tile-loaded').first()).toBeAttached();
}

const centre = async (locator: Locator) => {
  // Mouse coordinates are viewport coordinates: bring the element into view first.
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error('element has no box');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
};

function expectFormat(...values: string[]) {
  for (const value of values) {
    expect(value).toMatch(COORDINATE);
    // At most 7 fraction digits and no trailing zero.
    expect(value).not.toMatch(/\.\d*0$/);
  }
}

test.describe('map: picking a point (Review Focus 6)', () => {
  test('clicking the map writes both coordinates in the stored format', async ({ page }) => {
    await open(page, 'map');
    const store = mapField(page, '門市位置');
    await mapReady(store.region);
    const start = { lat: await store.lat.inputValue(), lng: await store.lng.inputValue() };
    expect(start).toEqual({ lat: '25.0478', lng: '121.517' });
    const { x, y } = await centre(store.region);
    await page.mouse.click(x + 90, y + 60);
    await expect(store.lat).not.toHaveValue(start.lat);
    const lat = await store.lat.inputValue();
    const lng = await store.lng.inputValue();
    expectFormat(lat, lng);
    // Down and to the right: south of and east of the start.
    expect(Number(lat)).toBeLessThan(25.0478);
    expect(Number(lng)).toBeGreaterThan(121.517);
    await save(page);
    await expect.poll(async () => (await saved(page)).store).toEqual({ lat, lng });
  });

  test('dragging the marker ends in the same format', async ({ page }) => {
    await open(page, 'map');
    const store = mapField(page, '門市位置');
    await mapReady(store.region);
    const before = { lat: await store.lat.inputValue(), lng: await store.lng.inputValue() };
    const { x, y } = await centre(store.marker);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 40, y + 20, { steps: 6 });
    await page.mouse.move(x - 70, y - 50, { steps: 10 });
    await page.mouse.up();
    await expect(store.lat).not.toHaveValue(before.lat);
    const lat = await store.lat.inputValue();
    const lng = await store.lng.inputValue();
    expectFormat(lat, lng);
    // Up and to the left of where it started.
    expect(Number(lat)).toBeGreaterThan(25.0478);
    expect(Number(lng)).toBeLessThan(121.517);
    expect(await draft(page)).toMatchObject({ store: { lat, lng } });
  });

  test('typing coordinates moves the marker to the typed point', async ({ page }) => {
    await open(page, 'map');
    const store = mapField(page, '門市位置');
    await mapReady(store.region);
    // Park the marker away from the centre first, so that following the typed point is visible.
    const middle = await centre(store.region);
    await page.mouse.click(middle.x + 120, middle.y + 70);
    await expect(store.lat).not.toHaveValue('25.0478');
    const parked = await centre(store.marker);
    expect(Math.abs(parked.x - middle.x)).toBeGreaterThan(60);
    await store.lat.fill('25.06');
    await store.lng.fill('121.53');
    // The marker's anchor is its bottom centre: its tip sits on the map's centre.
    const tipOffset = async () =>
      store.region.evaluate((region) => {
        const map = region.getBoundingClientRect();
        const marker = region.querySelector('.leaflet-marker-icon')?.getBoundingClientRect();
        if (!marker) return null;
        return {
          dx: marker.x + marker.width / 2 - (map.x + map.width / 2),
          dy: marker.y + marker.height - (map.y + map.height / 2),
        };
      });
    await expect
      .poll(async () => {
        const offset = await tipOffset();
        return offset ? Math.max(Math.abs(offset.dx), Math.abs(offset.dy)) : 999;
      })
      .toBeLessThan(6);
    expect(await draft(page)).toMatchObject({ store: { lat: '25.06', lng: '121.53' } });
  });

  test('coordinates typed into the inputs are sent exactly as typed, and the marker follows', async ({
    page,
  }) => {
    await open(page, 'map');
    const store = mapField(page, '門市位置');
    await mapReady(store.region);
    await store.lat.fill('25.060');
    await store.lng.fill('121.50');
    await expect(store.lat).toHaveValue('25.060');
    await expect(store.lng).toHaveValue('121.50');
    await save(page);
    await expect
      .poll(async () => (await wire(page)).store)
      .toEqual({ lat: '25.060', lng: '121.50' });
    await expect
      .poll(async () => (await saved(page)).store)
      .toEqual({ lat: '25.060', lng: '121.50' });
    // The marker is at the typed point: the tip on the map centre.
    await expect
      .poll(async () =>
        store.region.evaluate((region) => {
          const map = region.getBoundingClientRect();
          const marker = region.querySelector('.leaflet-marker-icon')?.getBoundingClientRect();
          if (!marker) return 999;
          return Math.max(
            Math.abs(marker.x + marker.width / 2 - (map.x + map.width / 2)),
            Math.abs(marker.y + marker.height - (map.y + map.height / 2)),
          );
        }),
      )
      .toBeLessThan(6);
  });

  test('a latitude out of range with a blank longitude marks both inputs and lists both in the summary', async ({
    page,
  }) => {
    await open(page, 'map');
    const store = mapField(page, '門市位置');
    await store.lat.fill('91');
    await store.lng.fill('');
    await save(page);
    await expect(requests(page)).toContainText('儲存請求：0');
    await expect(store.lat).toHaveAttribute('aria-invalid', 'true');
    await expect(store.lng).toHaveAttribute('aria-invalid', 'true');
    await expect(store.group.getByText('緯度須介於 -90 到 90 之間')).toBeVisible();
    await expect(store.group.getByText('請輸入經度')).toBeVisible();
    const summary = page.locator('[id$="-summary"][role="alert"]');
    await expect(summary).toContainText('緯度須介於 -90 到 90 之間');
    await expect(summary).toContainText('請輸入經度');
  });

  test('clearing both coordinates stores null; one coordinate alone is an error and nothing is sent', async ({
    page,
  }) => {
    await open(page, 'map');
    const store = mapField(page, '門市位置');
    await mapReady(store.region);
    await store.group.getByRole('button', { name: '清除' }).click();
    await expect(store.lat).toHaveValue('');
    await expect(store.marker).toHaveCount(0);
    await expect.poll(async () => (await draft(page)).store).toBeNull();
    await store.lat.fill('25.1');
    await store.lng.fill('');
    await page.getByRole('button', { name: '儲存後繼續編輯', exact: true }).click();
    await expect(requests(page)).toContainText('儲存請求：0');
    await expect(store.lng).toHaveAttribute('aria-invalid', 'true');
    await expect(store.lat).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('a required point that is cleared blocks the save with its own message', async ({
    page,
  }) => {
    await open(page, 'map');
    const required = mapField(page, '必填位置');
    await required.group.getByRole('button', { name: '清除' }).click();
    await save(page);
    await expect(requests(page)).toContainText('儲存請求：0');
    await expect(page.getByText('請設定位置。').first()).toBeVisible();
    await required.lat.fill('25.1');
    await required.lng.fill('121.5');
    await save(page);
    await expect
      .poll(async () => (await saved(page)).required)
      .toEqual({ lat: '25.1', lng: '121.5' });
  });

  test('an out-of-range or malformed value is an error on its own input', async ({ page }) => {
    await open(page, 'map');
    const store = mapField(page, '門市位置');
    // Each coordinate is judged on its own: only the bad one is marked.
    await store.lat.fill('91');
    await store.lng.fill('25');
    await save(page);
    await expect(requests(page)).toContainText('儲存請求：0');
    await expect(store.lat).toHaveAttribute('aria-invalid', 'true');
    await expect(store.lng).not.toHaveAttribute('aria-invalid', 'true');
    await store.lat.fill('25');
    await store.lng.fill('1e2');
    await save(page);
    await expect(requests(page)).toContainText('儲存請求：0');
    await expect(store.lng).toHaveAttribute('aria-invalid', 'true');
    await expect(store.lat).not.toHaveAttribute('aria-invalid', 'true');
    await store.lng.fill('181');
    await save(page);
    await expect(requests(page)).toContainText('儲存請求：0');
    // The bounds themselves are valid.
    await store.lat.fill('90');
    await store.lng.fill('180');
    await save(page);
    await expect.poll(async () => (await saved(page)).store).toEqual({ lat: '90', lng: '180' });
  });

  test('an empty map starts at its own centre and zoom, with no marker', async ({ page, net }) => {
    await open(page, 'map');
    const warehouse = mapField(page, '倉庫位置（空白，自訂中心）');
    await mapReady(warehouse.region);
    await expect(warehouse.marker).toHaveCount(0);
    await expect(warehouse.lat).toHaveValue('');
    // Tiles at zoom 12 around Kaohsiung (22.6273, 120.3014).
    const n = 2 ** 12;
    const tx = Math.floor(((120.3014 + 180) / 360) * n);
    const rad = (22.6273 * Math.PI) / 180;
    const ty = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
    expect(net.tiles.some((url) => url.includes(`/12/${tx}/${ty}.png`))).toBe(true);
    // Clicking it sets the point.
    const { x, y } = await centre(warehouse.region);
    await page.mouse.click(x, y);
    await expect(warehouse.lat).not.toHaveValue('');
    expectFormat(await warehouse.lat.inputValue(), await warehouse.lng.inputValue());
    await expect(warehouse.marker).toHaveCount(1);
  });

  test('read-only shows a fixed map with the coordinates as text and no inputs', async ({
    page,
  }) => {
    await open(page, 'map');
    const published = page.locator('[data-field-path="published"]');
    await expect(published.getByText('緯度 25.034，經度 121.5645')).toBeVisible();
    await expect(published.getByRole('textbox')).toHaveCount(0);
    await expect(published.locator('.leaflet-marker-icon')).toHaveCount(1);
    await expect(published.locator('.leaflet-marker-draggable')).toHaveCount(0);
    // A click on a read-only map does not change the value.
    const { x, y } = await centre(published.getByRole('region'));
    await page.mouse.click(x + 40, y + 20);
    expect(((await draft(page)).published as Record<string, string>).lat).toBe('25.034');
  });
});

test.describe('map: search and picking a result', () => {
  test('search runs on Enter or the button only, then a result sets the point', async ({
    page,
  }) => {
    await open(page, 'map');
    const store = mapField(page, '門市位置');
    await mapReady(store.region);
    await store.search.click();
    await store.search.pressSequentially('西門');
    await expect(page.getByTestId('geocode-count')).toContainText('地名搜尋請求：0');
    await expect(store.group.getByRole('listbox')).toHaveCount(0);
    await store.search.press('Enter');
    await expect(page.getByTestId('geocode-count')).toContainText('地名搜尋請求：1');
    const options = store.group.getByRole('option');
    await expect(options).toHaveCount(3);
    // Keyboard: arrow to the second result, Enter picks it (西門町).
    await store.search.press('ArrowDown');
    await store.search.press('ArrowDown');
    await store.search.press('Enter');
    await expect(store.lat).toHaveValue('25.0421');
    await expect(store.lng).toHaveValue('121.5081');
    await expect(store.group.getByRole('listbox')).toHaveCount(0);
    expectFormat(await store.lat.inputValue(), await store.lng.inputValue());
    // The marker follows the pick; the button searches too, and a click picks.
    await store.search.fill('松山');
    await store.searchButton.click();
    await expect(page.getByTestId('geocode-count')).toContainText('地名搜尋請求：2');
    await store.group.getByRole('option', { name: /松山文創園區/ }).click();
    await expect(store.lat).toHaveValue('25.0439');
    await expect(store.lng).toHaveValue('121.5606');
    const middle = await centre(store.region);
    const tip = await centre(store.marker);
    expect(Math.abs(tip.x - middle.x)).toBeLessThan(16);
    await save(page);
    await expect
      .poll(async () => (await saved(page)).store)
      .toEqual({ lat: '25.0439', lng: '121.5606' });
  });

  test('Escape closes the results and a query shorter than two characters is not sent', async ({
    page,
  }) => {
    await open(page, 'map');
    const store = mapField(page, '門市位置');
    await store.search.fill('車站');
    await store.search.press('Enter');
    await expect(store.group.getByRole('listbox')).toBeVisible();
    await store.search.press('Escape');
    await expect(store.group.getByRole('listbox')).toHaveCount(0);
    await store.search.fill('台');
    await store.search.press('Enter');
    await expect(store.status.filter({ hasText: '請輸入至少 2 個字再搜尋。' })).toBeVisible();
    await expect(page.getByTestId('geocode-count')).toContainText('地名搜尋請求：1');
  });

  test('a composing Enter in the search box searches nothing', async ({ page }) => {
    await open(page, 'map');
    const store = mapField(page, '門市位置');
    await store.search.fill('車站');
    const prevented = await store.search.evaluate((el) => {
      el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        isComposing: true,
        bubbles: true,
        cancelable: true,
      });
      el.dispatchEvent(event);
      el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
      return event.defaultPrevented;
    });
    // The search box is never a submit control; it just does nothing while composing.
    expect(prevented).toBe(true);
    await expect(page.getByTestId('geocode-count')).toContainText('地名搜尋請求：0');
  });
});

test.describe('map: failures leave the inputs working (Review Focus 5)', () => {
  const failures: [string, string, string][] = [
    ['沒有結果', '查無此地', '找不到符合的地點。'],
    ['429 太頻繁', '太頻繁', '搜尋太頻繁，請稍後再試。'],
    ['502 上游失敗', '上游故障', '搜尋失敗，請稍後再試。'],
  ];
  for (const [name, query, message] of failures) {
    test(`the geocoder answers ${name}: a visible notice, no list, inputs still work`, async ({
      page,
    }) => {
      await open(page, 'map');
      const store = mapField(page, '門市位置');
      await mapReady(store.region);
      await store.search.fill(query);
      await store.search.press('Enter');
      await expect(store.status.filter({ hasText: message })).toBeVisible();
      await expect(store.group.getByRole('listbox')).toHaveCount(0);
      await store.lat.fill('25.1');
      await store.lng.fill('121.6');
      await save(page);
      await expect
        .poll(async () => (await saved(page)).store)
        .toEqual({ lat: '25.1', lng: '121.6' });
      // A good query afterwards works again.
      await store.search.fill('車站');
      await store.search.press('Enter');
      await expect(store.group.getByRole('option')).toHaveCount(3);
    });
  }

  test('blocked tiles show the tiles notice and the inputs still accept, validate and save', async ({
    page,
    net,
  }) => {
    net.tilesMode.current = 'abort';
    await open(page, 'map');
    const store = mapField(page, '門市位置');
    await expect(
      store.group.getByRole('status').filter({ hasText: '地圖圖磚載入失敗，仍可直接輸入座標。' }),
    ).toBeVisible();
    expect(net.tiles.length).toBeGreaterThan(0);
    // The inputs, the marker and picking still work with no tiles.
    await store.lat.fill('25.2');
    await store.lng.fill('121.7');
    await expect(store.marker).toHaveCount(1);
    await store.lat.fill('95');
    await save(page);
    await expect(requests(page)).toContainText('儲存請求：0');
    await expect(store.lat).toHaveAttribute('aria-invalid', 'true');
    await store.lat.fill('25.2');
    await save(page);
    await expect.poll(async () => (await saved(page)).store).toEqual({ lat: '25.2', lng: '121.7' });
    net.allowFailedLoads();
  });

  test('the Leaflet chunk failing shows the load notice with a retry that recovers', async ({
    page,
    net,
  }) => {
    let blocked = true;
    await page.route(/\/assets\/leaflet-canvas-[^/]*\.(js|css)$/, (route) =>
      blocked ? route.abort('failed') : route.continue(),
    );
    await open(page, 'map');
    const store = mapField(page, '門市位置');
    const alert = store.group
      .getByRole('alert')
      .filter({ hasText: '地圖載入失敗，仍可直接輸入座標。' });
    await expect(alert).toBeVisible();
    await expect(store.region).toHaveCount(0);
    // The coordinates are still a working form field.
    await store.lat.fill('25.3');
    await store.lng.fill('121.8');
    await save(page);
    await expect.poll(async () => (await saved(page)).store).toEqual({ lat: '25.3', lng: '121.8' });
    blocked = false;
    await alert.getByRole('button', { name: '重試' }).click();
    await expect(store.region).toBeVisible();
    await mapReady(store.region);
    await expect(store.marker).toHaveCount(1);
    expect(net.tiles.length).toBeGreaterThan(0);
    net.allowFailedLoads();
  });

  test('Google is never contacted until the visitor supplies a key and asks for it', async ({
    page,
    net,
  }) => {
    await open(page, 'map');
    const setup = page.getByTestId('map-google-setup');
    await expect(setup).toContainText('Brume 不會儲存金鑰');
    const load = setup.getByRole('button', { name: '載入 Google 地圖' });
    // Nothing yet: the page, its maps and the empty key box asked Google for nothing.
    await expect(load).toBeDisabled();
    await page.waitForTimeout(300);
    expect(net.google).toEqual([]);
    await setup.getByRole('textbox', { name: 'Google Maps API 金鑰' }).fill('fake-key-for-test');
    await page.waitForTimeout(300);
    expect(net.google, 'typing a key must not load Google').toEqual([]);
    await expect(page.getByTestId('map-google-demo')).toHaveCount(0);
    await load.click();
    const google = page.getByTestId('map-google-demo');
    await expect(
      google.getByRole('status').filter({ hasText: 'Google 地圖載入失敗，仍可直接輸入座標。' }),
    ).toBeVisible();
    expect(net.google.length).toBeGreaterThan(0);
    expect(net.google[0]).toContain('key=fake-key-for-test');
    const lat = google.getByRole('textbox', { name: '緯度' });
    await lat.fill('25.05');
    await google.getByRole('textbox', { name: '經度' }).fill('121.55');
    await expect(lat).toHaveValue('25.05');
    // The key is neither stored nor put in the address.
    expect(page.url()).not.toContain('fake-key-for-test');
    expect(
      await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }])),
    ).not.toContain('fake-key-for-test');
    net.allowFailedLoads();
  });
});

test.describe('map: inside a dialog', () => {
  test('the map is laid out at full size when the dialog opens, and tiles load', async ({
    page,
    net,
  }) => {
    await open(page, 'map');
    const store = mapField(page, '門市位置');
    await mapReady(store.region);
    const requestedBefore = net.tiles.length;
    await page.getByRole('button', { name: '在彈窗中編輯' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const region = dialog.getByRole('region', { name: '地圖：彈窗門市位置' });
    await mapReady(region);
    // Opening the dialog asked for its own tiles.
    expect(net.tiles.length).toBeGreaterThan(requestedBefore);
    const box = await region.boundingBox();
    const dialogBox = await dialog.boundingBox();
    if (!box || !dialogBox) throw new Error('the map or the dialog has no box');
    expect(box.height).toBeGreaterThanOrEqual(298);
    expect(box.height).toBeLessThanOrEqual(302);
    expect(box.width).toBeGreaterThan(300);
    expect(box.width).toBeGreaterThan(dialogBox.width * 0.7);
    // Leaflet laid its panes out at the same size (not a grey box measured while hidden).
    const pane = await region.locator('.leaflet-map-pane').evaluate((el) => {
      const parent = el.parentElement?.getBoundingClientRect();
      return { width: parent?.width ?? 0, height: parent?.height ?? 0 };
    });
    expect(Math.round(pane.width)).toBe(Math.round(box.width));
    const tiles = await region.locator('.leaflet-tile-loaded').count();
    expect(tiles).toBeGreaterThan(4);
    const loaded = await region
      .locator('.leaflet-tile-loaded')
      .first()
      .evaluate((img) => (img as HTMLImageElement).naturalWidth);
    expect(loaded).toBeGreaterThan(0);
    // It is interactive: a click sets the dialog field.
    const { x, y } = await centre(region);
    await page.mouse.click(x + 50, y + 30);
    const lat = dialog.getByRole('textbox', { name: '緯度' });
    expectFormat(await lat.inputValue());
    await expect(lat).not.toHaveValue('25.0478');
  });
});

// ---------------------------------------------------------------------------------------------
// axe
// ---------------------------------------------------------------------------------------------

test.describe('axe', () => {
  test('markdown demo, side by side', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, 'markdown');
    await expect(page.locator('.br-markdown h1').first()).toBeVisible();
    await axe(page);
  });
  test('markdown demo at 390 px with the preview tab shown', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await open(page, 'markdown');
    const { root } = editor(page, '商品說明');
    await root.getByRole('tab', { name: '預覽' }).click();
    await expect(root.locator('.br-markdown h1')).toBeVisible();
    await axe(page);
  });
  test('markdown demo with an image error showing', async ({ page }) => {
    await open(page, 'markdown');
    await page.getByLabel('模擬上傳失敗').check();
    const { root } = editor(page, '品牌故事（可貼圖）');
    const chooser = page.waitForEvent('filechooser');
    await root.getByRole('button', { name: '插入圖片' }).click();
    await (await chooser).setFiles({ name: 'a.png', mimeType: 'image/png', buffer: TILE_PNG });
    await expect(root.getByRole('alert')).toBeVisible();
    await axe(page);
  });
  test('map demo', async ({ page }) => {
    await open(page, 'map');
    await mapReady(mapField(page, '門市位置').region);
    await axe(page);
  });
  test('map demo with the search results open', async ({ page }) => {
    await open(page, 'map');
    const store = mapField(page, '門市位置');
    await mapReady(store.region);
    await store.search.fill('車站');
    await store.search.press('Enter');
    await expect(store.group.getByRole('listbox')).toBeVisible();
    await store.search.press('ArrowDown');
    await axe(page);
  });
  test('map demo at 390 px with a tiles notice and an error', async ({ page, net }) => {
    net.tilesMode.current = 'abort';
    await page.setViewportSize({ width: 390, height: 900 });
    await open(page, 'map');
    const store = mapField(page, '門市位置');
    await expect(store.group.getByRole('status').filter({ hasText: '圖磚載入失敗' })).toBeVisible();
    await store.lat.fill('95');
    await save(page);
    await expect(store.lat).toHaveAttribute('aria-invalid', 'true');
    expect(await noPageScroll(page)).toBe(true);
    await axe(page);
    net.allowFailedLoads();
  });
  test('map in a dialog', async ({ page }) => {
    await open(page, 'map');
    await page.getByRole('button', { name: '在彈窗中編輯' }).click();
    await mapReady(page.getByRole('dialog').getByRole('region', { name: '地圖：彈窗門市位置' }));
    await axe(page);
  });
  test('Google notice', async ({ page, net }) => {
    await open(page, 'map');
    await page.getByRole('textbox', { name: 'Google Maps API 金鑰' }).fill('fake-key-for-test');
    await page.getByRole('button', { name: '載入 Google 地圖' }).click();
    await expect(
      page.getByTestId('map-google-demo').getByRole('status').filter({ hasText: 'Google' }),
    ).toBeVisible();
    await axe(page);
    net.allowFailedLoads();
  });
});

// Linux baselines are generated in CI (update-snapshots workflow); do not commit darwin ones.
const SHOTS: [Scheme, number][] = [
  ['light', 1440],
  ['dark', 390],
];
for (const [scheme, width] of SHOTS) {
  test.describe(`fields-6 screenshots ${scheme} ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    const shoot = async (page: Page, name: string) => {
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      expect(await noPageScroll(page)).toBe(true);
      await animationsIdle(page);
      await expect(page.locator('form').first()).toHaveScreenshot(`${name}-${scheme}-${width}.png`);
    };
    test(`markdown form (${scheme}, ${width})`, async ({ page }) => {
      await open(page, 'markdown', scheme);
      // The read-only view is always rendered (the editors show a tab at 390 px).
      await expect(page.locator('[data-field-path="published"] .br-markdown h2')).toBeVisible();
      await shoot(page, 'markdown');
    });
    test(`map form (${scheme}, ${width})`, async ({ page }) => {
      await open(page, 'map', scheme);
      for (const region of await page.locator('form section.leaflet-container').all())
        await mapReady(region);
      await shoot(page, 'map');
    });
  });
}
