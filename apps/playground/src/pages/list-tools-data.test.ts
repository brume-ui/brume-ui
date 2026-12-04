import {
  FORM_HEADER,
  FRAGMENT_HEADER,
  type FragmentResponse,
  SCHEMA_VERSION,
  validateEnvelope,
  validateFragmentResponse,
} from '@brume-ui/brume-schema';
import { describe, expect, it } from 'vitest';
import {
  buildLayoutPage,
  buildToolsGrid,
  buildToolsPage,
  buildUnsafePage,
  createLayoutDb,
  createToolsDb,
  LAYOUT_URL,
  orderFormUrl,
  TAG_FORM_URL,
  TOOLS_FRAGMENTS,
  TOOLS_PAGE_URL,
} from './list-tools-data';
import { createLayoutResponder, createToolsResponder } from './list-tools-mock';

const frag = { [FRAGMENT_HEADER]: '1' };

describe('list tools demo schemas', () => {
  it('are valid envelopes that follow the list rules', () => {
    const page = buildToolsPage(TOOLS_PAGE_URL, createToolsDb());
    expect(validateEnvelope({ schemaVersion: SCHEMA_VERSION, page })).toEqual({ ok: true });
    const layout = buildLayoutPage(LAYOUT_URL, createLayoutDb());
    expect(validateEnvelope({ schemaVersion: SCHEMA_VERSION, page: layout })).toEqual({
      ok: true,
    });
    // The unsafe schema is hand-written on purpose: its URLs are refused by the renderer, not the
    // schema (which only checks shapes and the list rules).
    expect(validateEnvelope({ schemaVersion: SCHEMA_VERSION, page: buildUnsafePage() })).toEqual({
      ok: true,
    });
  });

  it('uses every toolbar node kind and every row tool kind', () => {
    const grid = buildToolsGrid(TOOLS_PAGE_URL, createToolsDb());
    expect(new Set(grid.toolbar?.map((tool) => tool.type))).toEqual(
      new Set(['action', 'dropdown', 'button', 'modal', 'dialogForm', 'dialogTable']),
    );
    expect(new Set(grid.rowTools?.map((tool) => tool.kind))).toEqual(
      new Set(['link', 'modal', 'dialogForm', 'dialogTable']),
    );
  });

  it('has a filtered, sorted page 3 with one row, and clamps to the last page after it leaves', () => {
    const db = createToolsDb();
    const url = `${TOOLS_PAGE_URL}?filter[status]=paid&sort=-amount&page=3#tabs=second`;
    const before = buildToolsGrid(url, db);
    expect(before.pagination).toMatchObject({ page: 3, total: 21, lastPage: 3 });
    expect(before.rows).toHaveLength(1);
    const id = before.rows[0]?.id;
    const order = db.orders.find((o) => o.id === id);
    if (order) order.status = 'pending';
    expect(buildToolsGrid(url, db).pagination).toMatchObject({ page: 2, total: 20, lastPage: 2 });
  });

  it('leaves out tools a row does not have', () => {
    const rows = buildToolsGrid(TOOLS_PAGE_URL, createToolsDb()).rows;
    const pending = rows.find((row) => row.status === 'pending');
    const refunded = rows.find((row) => row.status === 'refunded');
    expect(pending?._meta?.tools).not.toHaveProperty('receipt');
    expect(refunded?._meta?.tools).not.toHaveProperty('edit');
  });
});

describe('list tools fake server', () => {
  it('answers fragments only with the fragment header, and pages the invoices', async () => {
    const respond = createToolsResponder(createToolsDb());
    const bare = await respond({ method: 'get', url: TOOLS_FRAGMENTS.summary });
    expect(bare.status).toBe(404);
    const page2 = await respond({
      method: 'get',
      url: `${TOOLS_FRAGMENTS.invoices}?page=2`,
      headers: frag,
    });
    const body = page2.data as FragmentResponse;
    expect(validateFragmentResponse(body)).toEqual({ ok: true });
    expect(body).toMatchObject({ page: 2, hasMore: true });
  });

  it('serves the row form and saves it; the refreshed cell row keeps its tools', async () => {
    const db = createToolsDb();
    const respond = createToolsResponder(db);
    const form = await respond({
      method: 'get',
      url: orderFormUrl(2),
      headers: { [FORM_HEADER]: '1' },
    });
    expect(validateEnvelope(form.data)).toEqual({ ok: true });
    const save = await respond({
      method: 'put',
      url: orderFormUrl(2),
      body: { values: { status: 'pending', note: '改期' } },
    });
    expect(save.status).toBe(200);
    expect(db.orders[1]).toMatchObject({ status: 'pending', note: '改期' });
    const cell = await respond({
      method: 'patch',
      url: '/admin/list-tools/_brume/cells/2',
      body: { column: 'note', value: '已聯絡' },
    });
    expect((cell.data as { row: { _meta: { tools: object } } }).row._meta.tools).toHaveProperty(
      'detail',
    );
    const tag = await respond({
      method: 'post',
      url: TAG_FORM_URL,
      body: { values: { label: 'error' } },
    });
    expect(tag.status).toBe(422);
  });

  it('moves a shipment and keeps tools on an edited row', async () => {
    const db = createLayoutDb();
    const respond = createLayoutResponder(db);
    const first = db.shipments[0]?.id;
    const moved = await respond({
      method: 'post',
      url: `${LAYOUT_URL}/_brume/reorder`,
      body: { id: first, after: db.shipments[2]?.id },
    });
    expect(moved.status).toBe(200);
    expect(db.shipments[2]?.id).toBe(first);
    const cell = await respond({
      method: 'patch',
      url: `${LAYOUT_URL}/_brume/cells/${first}`,
      body: { column: 'subtotal', value: 999 },
    });
    expect((cell.data as { row: { _meta: { tools: object } } }).row._meta.tools).toHaveProperty(
      'track',
    );
  });
});
