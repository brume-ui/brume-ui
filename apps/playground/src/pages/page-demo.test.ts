import {
  FORM_HEADER,
  FRAGMENT_HEADER,
  type FragmentResponse,
  SCHEMA_VERSION,
  validateEnvelope,
  validateFragmentResponse,
} from '@brume-ui/brume-schema';
import { describe, expect, it } from 'vitest';
import { createOrderDb } from './grid-data';
import {
  BIG_TABLE_ROWS,
  buildPageDemo,
  CREATE_FORM_URL,
  createPageDemoState,
  DIALOG_FORM_URL,
  EDIT_FORM_URL,
  FOLLOW_FORM_URL,
  FRAGMENT_URLS,
  PAGE_DEMO_URL,
} from './page-demo-data';
import { createPageDemoResponder } from './page-demo-mock';

const setup = () => {
  const db = createOrderDb();
  const state = createPageDemoState();
  return { db, state, respond: createPageDemoResponder(db, state) };
};
const frag = { [FRAGMENT_HEADER]: '1' };

/** Every node `type` anywhere in a page body (rows, cards and their tools, tabs, modals). */
function typesIn(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const item of value) typesIn(item, out);
  else if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (typeof record.type === 'string' && 'type' in record) out.add(record.type);
    for (const [key, child] of Object.entries(record)) if (key !== 'form') typesIn(child, out);
  }
  return out;
}

describe('page demo schema', () => {
  const { db, state } = setup();
  const page = buildPageDemo(PAGE_DEMO_URL, db, state);

  it('is a valid envelope that follows the cross-node page rules', () => {
    expect(validateEnvelope({ schemaVersion: SCHEMA_VERSION, page })).toEqual({ ok: true });
  });

  it('uses every page node type', () => {
    const used = typesIn(page.body);
    for (const type of [
      'row',
      'card',
      'alert',
      'callout',
      'tabs',
      'table',
      'markdown',
      'code',
      'text',
      'dropdown',
      'modal',
      'dialogForm',
      'dialogTable',
      'html',
      'button',
      'divider',
      'component',
      'grid',
      'form',
    ])
      expect(used.has(type), `missing node type ${type}`).toBe(true);
  });

  it('keeps the Grid in the second content tab and a 500-row table out of the first paint', () => {
    const tabs = page.body.find((node) => node.type === 'tabs');
    if (tabs?.type !== 'tabs') throw new Error('no tabs');
    expect(tabs.tabs[1]?.children).toEqual([{ type: 'grid' }]);
    expect(tabs.tabs.some((tab) => tab.href !== undefined)).toBe(true);
    const big = JSON.stringify(tabs.tabs[2]);
    expect(big.match(/示範品項 \d+/g)).toHaveLength(BIG_TABLE_ROWS);
  });

  it('draws the Grid for the query only, never for the tab hash', () => {
    const filtered = buildPageDemo(`${PAGE_DEMO_URL}?page=2#tabs=second`, db, state);
    expect(filtered.grid?.pagination?.page).toBe(2);
  });
});

describe('page demo fake server', () => {
  it('answers fragments only with the fragment header', async () => {
    const { respond } = setup();
    expect((await respond({ method: 'get', url: FRAGMENT_URLS.notice })).status).toBe(404);
    const ok = await respond({ method: 'get', url: FRAGMENT_URLS.notice, headers: frag });
    expect(ok.status).toBe(200);
    expect(validateFragmentResponse(ok.data)).toMatchObject({ ok: true });
    const empty = await respond({ method: 'get', url: FRAGMENT_URLS.empty, headers: frag });
    expect((empty.data as FragmentResponse).nodes).toEqual([]);
    expect(
      (await respond({ method: 'get', url: FRAGMENT_URLS.broken, headers: frag })).status,
    ).toBe(500);
  });

  it('answers 404 with the header, serves an invalid fragment, and hangs until aborted', async () => {
    const lines: string[] = [];
    const db = createOrderDb();
    const respond = createPageDemoResponder(db, createPageDemoState(), (line) => lines.push(line));
    expect(
      (await respond({ method: 'get', url: FRAGMENT_URLS.missing, headers: frag })).status,
    ).toBe(404);
    const invalid = await respond({ method: 'get', url: FRAGMENT_URLS.invalid, headers: frag });
    expect(validateFragmentResponse(invalid.data).ok).toBe(false);
    const controller = new AbortController();
    const pending = respond({
      method: 'get',
      url: FRAGMENT_URLS.hang,
      headers: frag,
      signal: controller.signal,
    });
    controller.abort();
    expect((await pending).status).toBe(0);
    expect(lines).toEqual([`abort ${FRAGMENT_URLS.hang}`]);
  });

  it('pages the invoices in three pages and fails page 3 once', async () => {
    const { respond } = setup();
    const get = (page: number) =>
      respond({ method: 'get', url: `${FRAGMENT_URLS.invoices}?page=${page}`, headers: frag });
    const first = await get(1);
    expect(first.data).toMatchObject({ page: 1, hasMore: true });
    expect((await get(2)).data).toMatchObject({ page: 2, hasMore: true });
    expect((await get(3)).status).toBe(500);
    const third = await get(3);
    expect(third.status).toBe(200);
    expect(third.data).toMatchObject({ page: 3, hasMore: false });
    expect(validateFragmentResponse(third.data)).toMatchObject({ ok: true });
  });

  it('rejects the name "error" in each form on its own and saves valid values', async () => {
    const { respond, state } = setup();
    const submit = (method: 'post' | 'put', url: string, name: string) =>
      respond({ method, url, body: { values: { name, note: '' }, after: 'edit' } });
    for (const [method, url] of [
      ['post', CREATE_FORM_URL],
      ['put', EDIT_FORM_URL],
    ] as const) {
      const res = await submit(method, url, 'error');
      expect(res.status).toBe(422);
      expect(res.data).toMatchObject({ errors: { name: ['此名稱已被使用。'] } });
    }
    expect(state.categories).toEqual([]);
    expect(state.edit.name).toBe('季節限定');
    expect((await submit('post', CREATE_FORM_URL, '新分類')).status).toBe(200);
    expect((await submit('put', EDIT_FORM_URL, '改過的名稱')).status).toBe(200);
    expect(state.categories).toEqual(['新分類']);
    expect(state.edit.name).toBe('改過的名稱');
  });

  it('the followAfter form answers with an edit URL on this page, which the page then shows', async () => {
    const { db, respond, state } = setup();
    const node = JSON.stringify(buildPageDemo(PAGE_DEMO_URL, db, state).body);
    expect(node).toContain('"formId":"page-demo-follow"');
    expect(node).toMatch(/"followAfter":true/);
    const res = await respond({
      method: 'post',
      url: FOLLOW_FORM_URL,
      body: { values: { name: '冬季' }, after: 'edit' },
    });
    expect(res.data).toMatchObject({ urls: { edit: `${PAGE_DEMO_URL}?category=101` } });
    expect(state.categories).toEqual(['冬季']);
    const followed = buildPageDemo(`${PAGE_DEMO_URL}?category=101`, db, state);
    expect(validateEnvelope({ schemaVersion: SCHEMA_VERSION, page: followed })).toEqual({
      ok: true,
    });
    expect(JSON.stringify(followed.body)).toContain('已前往分類 #101 的編輯位址');
  });

  it('opens the dialog form with the form header and rejects its taken label', async () => {
    const { respond } = setup();
    const form = await respond({
      method: 'get',
      url: DIALOG_FORM_URL,
      headers: { [FORM_HEADER]: '1' },
    });
    expect(form.data).toMatchObject({ page: { presentation: 'modal' } });
    const taken = await respond({
      method: 'post',
      url: DIALOG_FORM_URL,
      body: { values: { label: 'error' }, after: 'list' },
    });
    expect(taken.status).toBe(422);
  });
});
