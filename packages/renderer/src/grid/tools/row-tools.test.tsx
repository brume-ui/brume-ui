import { type HttpRequest, type HttpResponse, toast } from '@brume-ui/brume-react';
import type { ActionDef, GridRow, ListPage, PageNode, RowToolDef } from '@brume-ui/brume-schema';
import { FRAGMENT_HEADER, SCHEMA_VERSION } from '@brume-ui/brume-schema';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithBrume } from '../../test-utils';
import { GridView } from '../grid-view';

const ship: ActionDef = { key: 'ship', label: '標記出貨', exposed: true };
const del: ActionDef = { key: 'delete', label: '刪除', tone: 'danger' };
const tools: RowToolDef[] = [
  { key: 'view', kind: 'link', label: '查看訂單', icon: 'eye' },
  { key: 'track', kind: 'link', label: '物流追蹤', newTab: true },
  { key: 'sort', kind: 'modal', label: '排序商品', title: '排序商品清單' },
  { key: 'stock', kind: 'dialogForm', label: '調整庫存', size: 'sm' },
  { key: 'history', kind: 'dialogTable', label: '異動紀錄', title: '異動紀錄表' },
];
const allTools = (id: number) => ({
  view: `/admin/orders/${id}`,
  track: `https://track.example.com/${id}`,
  sort: `/admin/orders/${id}/sort`,
  stock: `/admin/orders/${id}/stock`,
  history: `/admin/orders/${id}/history`,
});
const rows: GridRow[] = [
  { id: 1, no: 'ORD-1', customer: 'Ada', _meta: { tools: allTools(1) } },
  { id: 2, no: 'ORD-2', customer: 'Bo', _meta: { tools: { view: '/admin/orders/2' } } },
  {
    id: 3,
    no: 'ORD-3',
    customer: 'Cy',
    _meta: { tools: { view: 'javascript:alert(1)', track: '//evil.example/x' } },
  },
];

const orders: ListPage = {
  type: 'list',
  title: '訂單',
  gridId: 'orders',
  columns: [
    { key: 'no', label: '編號', primary: true },
    { key: 'customer', label: '客戶' },
  ],
  rows,
  pagination: { page: 3, perPage: 20, total: 60, lastPage: 3 },
  query: { perPage: 20, filters: {} },
  perPageOptions: [20],
  appliedFilters: [],
  actions: { row: [ship, del], batch: [], tools: [] },
  rowTools: tools,
  endpoints: { action: '/admin/orders/_brume/actions/{action}' },
};

const formPage = {
  type: 'form',
  title: '調整庫存',
  name: 'Stock',
  formId: 'stock',
  mode: 'edit',
  form: {
    layout: 'stacked',
    nodes: [{ type: 'field', field: { type: 'text', name: 'qty', label: '數量' } }],
  },
  values: {},
  submit: { method: 'put', url: '/admin/orders/1/stock', label: '儲存' },
  after: { options: ['list'], default: 'list' },
  presentation: 'modal',
  size: 'md',
};
const fragment = (nodes: PageNode[]): HttpResponse => ({
  status: 200,
  data: { schemaVersion: SCHEMA_VERSION, nodes },
});

function defaultRespond(req: HttpRequest): HttpResponse {
  if (req.url.endsWith('/stock') && req.method === 'get')
    return { status: 200, data: { schemaVersion: SCHEMA_VERSION, page: formPage } };
  if (req.url.endsWith('/stock')) return { status: 200, data: { id: 1, urls: {} } };
  if (req.url.includes('/sort')) return fragment([{ type: 'text', text: '商品排序內容' }]);
  if (req.url.includes('/history')) return fragment([{ type: 'text', text: '第一筆異動' }]);
  return { status: 200, data: {} };
}

type Adapter = ReturnType<typeof renderWithBrume>['adapter'];
const requests = (adapter: Adapter) =>
  adapter.calls.filter((c) => c.fn === 'request').map((c) => c.args[0] as HttpRequest);

const URL_NOW = '/admin/orders?filter[status]=paid&sort=-no&page=3#tabs=second';

function setup(
  page: ListPage = orders,
  respond: (req: HttpRequest) => HttpResponse | Promise<HttpResponse> = defaultRespond,
) {
  const user = userEvent.setup();
  const result = renderWithBrume(<GridView page={page} />, { url: URL_NOW, respond });
  return {
    user,
    ...result,
    rerenderPage: (p: ListPage) => result.rerender(<GridView page={p} />),
  };
}

const row = (name: string) => screen.getByRole('row', { name: new RegExp(name) });
const more = (name: string) => screen.getByRole('button', { name: `${name} 的更多操作` });
const menuItems = () => screen.getAllByRole('menuitem').map((el) => el.textContent);

async function openMenu(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(more(name));
  await screen.findByRole('menu');
}

beforeEach(() => {
  vi.spyOn(toast, 'success').mockImplementation(() => {});
  vi.spyOn(toast, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('row tools in the menus', () => {
  it('without rowOrder: actions, then tools; the right-click menu is the same', async () => {
    const { user } = setup();
    await openMenu(user, 'ORD-1');
    const dropdown = menuItems();
    expect(dropdown).toEqual([
      '標記出貨',
      '查看訂單',
      '物流追蹤',
      '排序商品',
      '調整庫存',
      '異動紀錄',
      '刪除',
    ]);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    fireEvent.contextMenu(within(row('ORD-1')).getByText('Ada'));
    expect(menuItems()).toEqual(dropdown);
  });

  it('follows rowOrder, actions and tools mixed', async () => {
    const { user } = setup({
      ...orders,
      rowOrder: ['view', 'ship', 'stock', 'delete', 'sort', 'track', 'history'],
    });
    await openMenu(user, 'ORD-1');
    expect(menuItems()).toEqual([
      '查看訂單',
      '標記出貨',
      '調整庫存',
      '排序商品',
      '物流追蹤',
      '異動紀錄',
      '刪除',
    ]);
  });

  it('a tool missing from the row’s _meta.tools, or with an unsafe URL, is absent for that row', async () => {
    const { user } = setup();
    await openMenu(user, 'ORD-2');
    expect(menuItems()).toEqual(['標記出貨', '查看訂單', '刪除']);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await openMenu(user, 'ORD-3');
    expect(menuItems()).toEqual(['標記出貨', '刪除']);
    expect(document.querySelector('a[href^="javascript"], a[href^="//"]')).toBeNull();
  });

  it('tools work without an action endpoint (the row actions are left out)', async () => {
    const { user } = setup({ ...orders, endpoints: {} });
    await openMenu(user, 'ORD-2');
    expect(menuItems()).toEqual(['查看訂單']);
  });

  it('a link tool is a real link; newTab opens natively; a plain click visits in-app', async () => {
    const { user, adapter } = setup();
    await openMenu(user, 'ORD-1');
    const view = screen.getByRole('menuitem', { name: '查看訂單' });
    expect(view.getAttribute('href')).toBe('/admin/orders/1');
    const track = screen.getByRole('menuitem', { name: '物流追蹤' });
    expect(track.getAttribute('href')).toBe('https://track.example.com/1');
    expect(track.getAttribute('target')).toBe('_blank');
    expect(track.getAttribute('rel')).toBe('noopener noreferrer');
    await user.click(view);
    await waitFor(() =>
      expect(adapter.calls.filter((c) => c.fn === 'visit').map((c) => c.args[0])).toEqual([
        '/admin/orders/1',
      ]),
    );
  });
});

describe('exposed row tools', () => {
  const exposed = (keys: string[]) => ({
    ...orders,
    rowTools: tools.map((t) => (keys.includes(t.key) ? { ...t, exposed: true } : t)),
  });

  it('exposed tools are buttons on the row; at most 2 exposed, actions and tools together', () => {
    setup(exposed(['view', 'stock']));
    const first = row('ORD-1');
    expect(within(first).getByRole('button', { name: '標記出貨' })).toBeTruthy();
    const view = within(first).getByRole('link', { name: '查看訂單' });
    expect(view.getAttribute('href')).toBe('/admin/orders/1');
    expect(within(first).queryByRole('button', { name: '調整庫存' })).toBeNull();
  });

  it('rowOrder decides which exposed ones come first', () => {
    setup({
      ...exposed(['view', 'stock']),
      rowOrder: ['stock', 'history', 'sort', 'track', 'view', 'ship', 'delete'],
    });
    const first = row('ORD-1');
    expect(
      within(first).getByRole('button', { name: '調整庫存' }).getAttribute('aria-haspopup'),
    ).toBe('dialog');
    expect(within(first).getByRole('link', { name: '查看訂單' })).toBeTruthy();
    expect(within(first).queryByRole('button', { name: '標記出貨' })).toBeNull();
    // A row without the stock URL exposes the next ones.
    const second = row('ORD-2');
    expect(within(second).getByRole('link', { name: '查看訂單' })).toBeTruthy();
    expect(within(second).getByRole('button', { name: '標記出貨' })).toBeTruthy();
  });

  it('closing a dialog opened from an exposed button returns focus to that button', async () => {
    const { user } = setup(exposed(['history']));
    const button = within(row('ORD-1')).getByRole('button', { name: '異動紀錄' });
    await user.click(button);
    expect((await screen.findByRole('dialog', { name: '異動紀錄表' })).textContent).toContain(
      '第一筆異動',
    );
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(button);
  });
});

describe('row dialogs', () => {
  it('a modal fetches its row URL only on opening; closing returns focus to the row’s ⋯', async () => {
    const { user, adapter } = setup();
    expect(requests(adapter)).toHaveLength(0);
    await openMenu(user, 'ORD-1');
    await user.click(screen.getByRole('menuitem', { name: '排序商品' }));
    const dialog = await screen.findByRole('dialog', { name: '排序商品清單' });
    await within(dialog).findByText('商品排序內容');
    expect(requests(adapter)).toEqual([
      expect.objectContaining({ method: 'get', url: '/admin/orders/1/sort' }),
    ]);
    expect(requests(adapter)[0]?.headers?.[FRAGMENT_HEADER]).toBe('1');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(more('ORD-1'));
  });

  it('opened from the right-click menu, closing also returns focus to that row’s ⋯', async () => {
    const { user } = setup();
    fireEvent.contextMenu(within(row('ORD-1')).getByText('Ada'));
    await user.click(screen.getByRole('menuitem', { name: '異動紀錄' }));
    await screen.findByText('第一筆異動');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(more('ORD-1')));
  });

  it('one dialog at a time, each opening fetches afresh', async () => {
    const { user, adapter } = setup();
    await openMenu(user, 'ORD-1');
    await user.click(screen.getByRole('menuitem', { name: '異動紀錄' }));
    await screen.findByText('第一筆異動');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await openMenu(user, 'ORD-1');
    await user.click(screen.getByRole('menuitem', { name: '排序商品' }));
    await screen.findByText('商品排序內容');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.queryByText('第一筆異動')).toBeNull();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await openMenu(user, 'ORD-1');
    await user.click(screen.getByRole('menuitem', { name: '排序商品' }));
    await screen.findByText('商品排序內容');
    expect(requests(adapter).map((r) => r.url)).toEqual([
      '/admin/orders/1/history?page=1',
      '/admin/orders/1/sort',
      '/admin/orders/1/sort',
    ]);
  });

  it('a fetch error shows the error with retry, and the dialog stays closable', async () => {
    let fail = true;
    const { user, adapter } = setup(orders, (req) => {
      if (req.url.includes('/sort') && fail) {
        fail = false;
        return { status: 500, data: {} };
      }
      return defaultRespond(req);
    });
    await openMenu(user, 'ORD-1');
    await user.click(screen.getByRole('menuitem', { name: '排序商品' }));
    const dialog = await screen.findByRole('dialog', { name: '排序商品清單' });
    await within(dialog).findByRole('button', { name: '重試' });
    expect(within(dialog).getByRole('alert')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: '重試' }));
    await within(dialog).findByText('商品排序內容');
    expect(requests(adapter)).toHaveLength(2);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('a dialog form saves, reloads the list in place, and keeps focus on the row', async () => {
    const { user, adapter } = setup();
    await openMenu(user, 'ORD-1');
    await user.click(screen.getByRole('menuitem', { name: '調整庫存' }));
    await user.type(await screen.findByLabelText('數量'), '5');
    await user.click(screen.getByRole('button', { name: '儲存' }));
    await waitFor(() =>
      expect(adapter.calls.filter((c) => c.fn === 'reload').map((c) => c.args)).toEqual([
        [{ only: ['envelope'] }],
      ]),
    );
    expect(requests(adapter).map((r) => [r.method, r.url])).toEqual([
      ['get', '/admin/orders/1/stock'],
      ['put', '/admin/orders/1/stock'],
    ]);
    // The reload is of the current address: query (filter, sort, page 3) and hash untouched.
    expect(adapter.calls.some((c) => c.fn === 'visit')).toBe(false);
    expect(adapter.currentUrl()).toBe(URL_NOW);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(more('ORD-1')));
  });

  it('when the saved row is gone from the reloaded rows, focus moves to the table', async () => {
    const { user, rerenderPage } = setup();
    await openMenu(user, 'ORD-1');
    await user.click(screen.getByRole('menuitem', { name: '調整庫存' }));
    await user.type(await screen.findByLabelText('數量'), '5');
    await user.click(screen.getByRole('button', { name: '儲存' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(more('ORD-1')));
    // The reload answers: the row no longer matches the filter.
    rerenderPage({ ...orders, rows: rows.slice(1) });
    const table = screen.getByRole('table');
    await waitFor(() =>
      expect(
        document.activeElement === table || document.activeElement?.contains(table) === true,
      ).toBe(true),
    );
    expect(document.activeElement).not.toBe(document.body);
  });

  it('a reload that never changed the rows leaves no claim on focus once the user moved on', async () => {
    const { user, rerenderPage } = setup();
    await openMenu(user, 'ORD-1');
    await user.click(screen.getByRole('menuitem', { name: '調整庫存' }));
    await user.type(await screen.findByLabelText('數量'), '5');
    await user.click(screen.getByRole('button', { name: '儲存' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(more('ORD-1')));
    // The reload never answers with new rows; the user clicks elsewhere and goes on.
    await user.click(document.body);
    expect(document.activeElement).toBe(document.body);
    // Much later the rows change for another reason (the row is gone): focus is left alone.
    rerenderPage({ ...orders, rows: rows.slice(1) });
    await new Promise((r) => setTimeout(r, 20));
    expect(document.activeElement).toBe(document.body);
  });
});
