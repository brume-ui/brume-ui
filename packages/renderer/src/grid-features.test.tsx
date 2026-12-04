import { ConfirmHost, Toaster } from '@brume-ui/brume-react';
import type { ListPage } from '@brume-ui/brume-schema';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GridFeaturesPage } from '../../../apps/playground/src/pages/grid-features';
import { GridView } from './grid/grid-view';
import { renderWithBrume } from './test-utils';

const mount = (id: string) => {
  window.location.hash = `/grid-features?example=${id}`;
  return renderWithBrume(
    <>
      <GridFeaturesPage />
      <ConfirmHost />
    </>,
  );
};
const output = (id: string) => screen.getByTestId(id).textContent ?? '';
describe('focused Grid through the public renderer', () => {
  it('makes action input visible and supports cancellation, field422 and retry', async () => {
    mount('grid.behavior.action-input');
    const row = screen
      .getAllByRole('row')
      .find((row) => row.textContent?.includes('ORD-2610024')) as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: '註記原因' }));
    let dialog = screen.getByRole('dialog', { name: '註記訂單' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '原因' }), {
      target: { value: '取消草稿' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    expect(output('grid-records')).not.toContain('取消草稿');
    await waitFor(() =>
      expect(
        (within(row).getByRole('button', { name: '註記原因' }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    fireEvent.click(within(row).getByRole('button', { name: '註記原因' }));
    dialog = screen.getByRole('dialog', { name: '註記訂單' });
    expect((within(dialog).getByRole('textbox', { name: '原因' }) as HTMLInputElement).value).toBe(
      '',
    );
    fireEvent.change(within(dialog).getByRole('textbox', { name: '原因' }), {
      target: { value: '短' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '套用註記' }));
    await screen.findByText('原因至少 3 個字。');
    fireEvent.change(within(dialog).getByRole('textbox', { name: '原因' }), {
      target: { value: '客服已確認' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '套用註記' }));
    await waitFor(() => expect(output('grid-records')).toContain('客服已確認'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
  it('applies and clears the actual range through Grid panel controls', async () => {
    mount('grid.input.range-text');
    fireEvent.click(screen.getByRole('button', { name: '篩選' }));
    fireEvent.change(screen.getByLabelText('聚焦篩選（起）'), { target: { value: 'ORD-2610010' } });
    fireEvent.change(screen.getByLabelText('聚焦篩選（迄）'), { target: { value: 'ORD-2610015' } });
    fireEvent.click(screen.getByRole('button', { name: '套用篩選' }));
    await waitFor(() => expect(output('grid-result-count')).toContain('符合 6 筆'));
    fireEvent.click(screen.getByRole('button', { name: '移除篩選：聚焦篩選' }));
    await waitFor(() => expect(output('grid-result-count')).toContain('符合 24 筆'));
  });
  it('navigates resource page and returns to the actual shared Grid record', async () => {
    mount('grid.behavior.resource-page');
    fireEvent.click(screen.getByRole('button', { name: 'ORD-2610024' }));
    await screen.findByRole('button', { name: '返回聚焦列表' });
    fireEvent.change(screen.getByRole('textbox', { name: '客戶' }), {
      target: { value: '獨立頁修改' },
    });
    fireEvent.click(screen.getByRole('button', { name: '返回聚焦列表' }));
    const guard = await screen.findByRole('alertdialog', { name: '放棄未儲存的變更？' });
    expect(screen.getByRole('textbox', { name: '客戶', hidden: true })).toBeTruthy();
    fireEvent.click(within(guard).getByRole('button', { name: '取消' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: '儲存' }));
    await waitFor(() => expect(output('grid-records')).toContain('獨立頁修改'));
    fireEvent.click(screen.getByRole('button', { name: '返回聚焦列表' }));
    await screen.findByRole('button', { name: '編輯客戶：獨立頁修改' });
    fireEvent.click(screen.getByRole('button', { name: '編輯客戶：獨立頁修改' }));
    const customer = screen.getByRole('textbox', { name: '客戶' });
    fireEvent.change(customer, { target: { value: '新的客戶' } });
    fireEvent.keyDown(customer, { key: 'Enter' });
    await waitFor(() => {
      const rows = JSON.parse(output('grid-rows')) as { id: number; customer: string }[];
      expect(rows.find((row) => row.id === 24)?.customer).toBe('新的客戶');
    });
    fireEvent.click(screen.getByRole('button', { name: '重新整理' }));
    await screen.findByRole('button', { name: '編輯客戶：新的客戶' });
    const row = (
      JSON.parse(output('grid-rows')) as {
        id: number;
        customer: string;
        _meta: { raw: Record<string, unknown> };
      }[]
    ).find((row) => row.id === 24);
    expect(row?.customer).toBe('新的客戶');
    expect(row?._meta.raw).not.toHaveProperty('customer');
    expect(
      (JSON.parse(output('grid-records')) as { id: number; customer: string }[]).find(
        (row) => row.id === 24,
      )?.customer,
    ).toBe('新的客戶');
  });
  it('starts the batch demo with visible paid and pending rows and reports partial/all-invalid results', async () => {
    window.location.hash = '/grid-features?example=grid.behavior.batch-errors';
    renderWithBrume(
      <>
        <GridFeaturesPage />
        <Toaster />
      </>,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: '選取 ORD-2610024' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '選取 ORD-2610023' }));
    fireEvent.click(
      within(screen.getByRole('region', { name: '批次操作' })).getByRole('button', {
        name: '標記為已出貨',
      }),
    );
    await screen.findByText(/1 筆尚未付款所以略過/);
    await waitFor(() => {
      const records = JSON.parse(output('grid-records')) as { id: number; status: string }[];
      expect(records.find((row) => row.id === 24)?.status).toBe('shipped');
      expect(records.find((row) => row.id === 23)?.status).toBe('pending');
    });
    fireEvent.click(screen.getByRole('checkbox', { name: '選取 ORD-2610023' }));
    fireEvent.click(
      within(screen.getByRole('region', { name: '批次操作' })).getByRole('button', {
        name: '標記為已出貨',
      }),
    );
    await waitFor(() => expect(output('grid-events')).toContain('422'));
    expect(
      (JSON.parse(output('grid-records')) as { id: number; status: string }[]).find(
        (row) => row.id === 23,
      )?.status,
    ).toBe('pending');
  });
  it('passes the active focused example into the native download bridge', async () => {
    mount('grid.input.range-text');
    fireEvent.click(screen.getByRole('button', { name: '篩選' }));
    fireEvent.change(screen.getByLabelText('聚焦篩選（起）'), { target: { value: 'ORD-2610010' } });
    fireEvent.change(screen.getByLabelText('聚焦篩選（迄）'), { target: { value: 'ORD-2610015' } });
    fireEvent.click(screen.getByRole('button', { name: '套用篩選' }));
    await waitFor(() => expect(output('grid-result-count')).toContain('符合 6 筆'));
    const OriginalURL = URL;
    vi.stubGlobal(
      'URL',
      class extends OriginalURL {
        static createObjectURL() {
          return 'blob:https://demo.invalid/focused-export';
        }
        static revokeObjectURL() {}
      },
    );
    vi.useFakeTimers();
    const link = document.createElement('a');
    link.href =
      '/admin/orders/export?filter[focus][start]=ORD-2610010&filter[focus][end]=ORD-2610015&sort=no&export_scope=all';
    link.download = '';
    link.addEventListener('click', (event) => event.preventDefault());
    document.body.append(link);
    try {
      // Native Grid exports click an anchor outside the React tree; use that exact bridge.
      fireEvent.click(link);
      const events = JSON.parse(output('grid-events')) as { ids?: number[] }[];
      expect(events.at(-1)?.ids).toEqual([10, 11, 12, 13, 14, 15]);
      expect(link.download).toBe('orders-all.csv');
      vi.runOnlyPendingTimers();
    } finally {
      link.remove();
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});

describe('fixed columns and column groups through GridView', () => {
  // fixColumns(2, 1) and two groups, with drag ordering, a tree column, an inline editor,
  // selection (a batch action), row actions and an expandable column all present.
  const page: ListPage = {
    type: 'list',
    title: '訂單',
    gridId: 'fixed-groups',
    columns: [
      { key: 'no', label: '編號', fixed: 'left' },
      { key: 'name', label: '名稱', fixed: 'left', tree: true },
      { key: 'subtotal', label: '小計', numeric: true, editor: { type: 'number', min: 0 } },
      { key: 'total', label: '總計', numeric: true },
      { key: 'receiver', label: '收件人姓名' },
      { key: 'phone', label: '電話' },
      { key: 'detail', label: '明細', display: { type: 'expand', label: '展開' } },
      { key: 'status', label: '狀態', fixed: 'right' },
    ],
    columnGroups: [
      { label: '金額', keys: ['subtotal', 'total'] },
      { label: '收件人', keys: ['receiver', 'phone'] },
    ],
    rows: [
      {
        id: 1,
        no: 'A-1',
        name: '茶葉',
        subtotal: 100,
        total: 90,
        receiver: '王小明',
        phone: '0912',
        status: '已付款',
        _meta: {
          depth: { name: 0 },
          content: { detail: { type: 'text', text: '兩件茶葉' } },
        },
      },
      {
        id: 2,
        no: 'A-2',
        name: '茶杯',
        subtotal: 50,
        total: 50,
        receiver: '林小美',
        phone: '0988',
        status: '待付款',
        _meta: { depth: { name: 1 } },
      },
    ],
    pagination: { page: 1, perPage: 20, total: 2, lastPage: 1 },
    query: { perPage: 20, filters: {} },
    perPageOptions: [20],
    appliedFilters: [],
    actions: {
      row: [{ key: 'ship', label: '出貨', exposed: true }],
      batch: [{ key: 'ship-all', label: '批次出貨' }],
      tools: [],
    },
    ordering: { mode: 'list', column: 'position', direction: 'asc' },
    endpoints: {
      action: '/admin/orders/_brume/action/{action}',
      cell: '/admin/orders/_brume/cell/{id}',
      reorder: '/admin/orders/_brume/reorder',
    },
  };
  const WIDTHS: Record<string, number> = {
    排序: 44,
    全選這一頁: 44,
    操作: 160,
    編號: 100,
    名稱: 120,
    狀態: 90,
  };
  const originalRect = Element.prototype.getBoundingClientRect;
  const observers: Array<() => void> = [];
  beforeEach(() => {
    localStorage.clear();
    observers.length = 0;
    Element.prototype.getBoundingClientRect = function rect(this: Element) {
      const width = WIDTHS[(this.textContent ?? '').trim()] ?? 0;
      return {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        bottom: 40,
        right: width,
        width,
        height: 40,
      } as DOMRect;
    };
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(2000);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private cb: (entries: unknown[], observer: unknown) => void) {
          observers.push(() => this.cb([], this));
        }
        observe() {}
        disconnect() {}
      },
    );
    window.scrollTo = vi.fn() as never;
  });
  afterEach(() => {
    Element.prototype.getBoundingClientRect = originalRect;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const header = (name: string) => screen.queryByRole('columnheader', { name });
  const th = (name: string) => screen.getByRole('columnheader', { name }) as HTMLElement;
  const cell = (text: string) => screen.getByRole('cell', { name: text }) as HTMLElement;
  const sticky = (el: HTMLElement) => el.className.split(/\s+/).includes('br:sticky');
  const leafCount = () =>
    document.querySelectorAll('thead th').length -
    document.querySelectorAll('thead th[scope="colgroup"]').length;

  it('passes column.fixed and page.columnGroups to the table', () => {
    renderWithBrume(<GridView page={page} />, { url: '/admin/orders' });
    expect(document.querySelectorAll('thead tr')).toHaveLength(2);
    expect(th('金額').getAttribute('scope')).toBe('colgroup');
    expect(th('金額').getAttribute('colspan')).toBe('2');
    // handle 44 + checkbox 44, then 編號 100
    expect(th('編號').style.left).toBe('88px');
    expect(th('名稱').style.left).toBe('188px');
    expect(cell('A-1').style.left).toBe('88px');
    expect(th('狀態').style.right).toBe('160px');
    expect(cell('已付款').style.right).toBe('160px');
    expect(sticky(th('收件人姓名'))).toBe(false);
  });

  it('lists grouped columns under their group label, as a plain checkbox list, in the column menu', async () => {
    const user = userEvent.setup();
    renderWithBrume(<GridView page={page} />, { url: '/admin/orders' });
    await user.click(screen.getByRole('button', { name: '顯示欄位' }));
    const menu = await screen.findByRole('group', { name: '顯示欄位' });
    // No tree, no select-all or collapse controls: one checkbox per column, in column order.
    expect(screen.queryByRole('tree')).toBeNull();
    expect(within(menu).queryAllByRole('button')).toEqual([]);
    expect(within(menu).getAllByRole('checkbox')).toEqual(
      ['編號', '名稱', '小計', '總計', '收件人姓名', '電話', '明細', '狀態'].map((name) =>
        within(menu).getByRole('checkbox', { name }),
      ),
    );
    // Each group's members form a group named by its (non-interactive) label.
    const money = within(menu).getByRole('group', { name: '金額' });
    expect(within(money).getAllByRole('checkbox')).toEqual([
      within(menu).getByRole('checkbox', { name: '小計' }),
      within(menu).getByRole('checkbox', { name: '總計' }),
    ]);
    const recipient = within(menu).getByRole('group', { name: '收件人' });
    expect(within(recipient).getAllByRole('checkbox')).toHaveLength(2);
  });

  it('keeps offsets, spans, edges and the expanded row right while columns are hidden and shown (Review Focus 1)', async () => {
    const user = userEvent.setup();
    renderWithBrume(<GridView page={page} />, { url: '/admin/orders' });
    act(() => {
      for (const fn of observers) fn();
    });
    await user.click(within(cell('展開')).getByRole('button', { name: '展開「明細」' }));
    const expansion = () => {
      const td = document.querySelector('tr[data-expansion] td') as HTMLElement;
      expect(td.textContent).toContain('兩件茶葉');
      return td;
    };
    const check = (state: {
      left: Record<string, string>;
      gone: string[];
      spans: Record<string, string>;
    }) => {
      for (const [name, left] of Object.entries(state.left)) expect(th(name).style.left).toBe(left);
      for (const name of state.gone) expect(header(name)).toBeNull();
      for (const [name, span] of Object.entries(state.spans))
        expect(th(name).getAttribute('colspan')).toBe(span);
      // The right-fixed column sits just inside the actions column and carries the edge.
      expect(th('狀態').style.right).toBe('160px');
      expect(cell('待付款').hasAttribute('data-more-columns')).toBe(true);
      const actions = cell('待付款').nextElementSibling as HTMLElement;
      expect(actions.hasAttribute('data-more-columns')).toBe(false);
      // Grouped and ungrouped middle columns never stick.
      expect(sticky(th('收件人姓名'))).toBe(false);
      expect(expansion().getAttribute('colspan')).toBe(String(leafCount()));
    };
    check({ left: { 編號: '88px', 名稱: '188px' }, gone: [], spans: { 金額: '2', 收件人: '2' } });

    await user.click(screen.getByRole('button', { name: '顯示欄位' }));
    await user.click(await screen.findByRole('checkbox', { name: '名稱' }));
    await user.click(screen.getByRole('checkbox', { name: '總計' }));
    check({ left: { 編號: '88px' }, gone: ['名稱', '總計'], spans: { 金額: '1', 收件人: '2' } });
    // The hidden fixed column is not replaced by its neighbour.
    expect(sticky(th('小計'))).toBe(false);
    expect(cell('A-1').hasAttribute('data-more-before')).toBe(false);

    await user.click(screen.getByRole('checkbox', { name: '名稱' }));
    await user.click(screen.getByRole('checkbox', { name: '總計' }));
    check({ left: { 編號: '88px', 名稱: '188px' }, gone: [], spans: { 金額: '2', 收件人: '2' } });
    // The drag handles are still there, and a cell in edit mode leaves the layout alone.
    expect(screen.getAllByRole('button', { name: /^拖曳排序：/ })).toHaveLength(2);
    await user.click(screen.getAllByRole('button', { name: /編輯小計/ })[0] as HTMLElement);
    expect(await screen.findByRole('spinbutton')).toBeTruthy();
    check({ left: { 編號: '88px', 名稱: '188px' }, gone: [], spans: { 金額: '2', 收件人: '2' } });
  });
});
