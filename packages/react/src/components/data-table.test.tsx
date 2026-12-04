import {
  act,
  fireEvent,
  render as rtlRender,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { cloneElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Card } from '../layout/card';
import { createMemoryAdapter } from '../memory-adapter';
import { BrumeProvider } from '../provider';
import { type DataColumn, DataTable, type DataTableProps } from './data-table';
import { RowContextMenu } from './row-context-menu';

const render = (ui: ReactNode) =>
  rtlRender(<BrumeProvider adapter={createMemoryAdapter()}>{ui}</BrumeProvider>);

interface Row {
  id: string;
  name: string;
  count: number;
}
const columns: DataColumn<Row>[] = [
  { key: 'name', header: '名稱' },
  { key: 'count', header: '數量', numeric: true },
];
const [nameCol, countCol] = columns as [DataColumn<Row>, DataColumn<Row>];
const empty = { title: '還沒有資料', description: '新增第一筆資料後會顯示在這裡。' };

describe('DataTable', () => {
  it('shows the empty title and description when rows is empty', () => {
    render(<DataTable<Row> columns={columns} rows={[]} getRowId={(r) => r.id} empty={empty} />);
    expect(screen.getByText('還沒有資料')).toBeTruthy();
    expect(screen.getByText('新增第一筆資料後會顯示在這裡。')).toBeTruthy();
  });

  it('renders rows as table semantics with numeric columns right-aligned and tabular', () => {
    render(
      <DataTable<Row>
        columns={columns}
        rows={[{ id: 'a', name: '甲', count: 3 }]}
        getRowId={(r) => r.id}
        empty={empty}
        caption="項目清單"
      />,
    );
    expect(screen.getByRole('table', { name: '項目清單' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: '數量' }).className).toContain('br:text-right');
    const cell = screen.getByRole('cell', { name: '3' });
    expect(cell.className).toContain('br:tabular-nums');
    expect(cell.className).toContain('br:text-right');
  });

  it('uses the cell renderer when given', () => {
    render(
      <DataTable<Row>
        columns={[{ key: 'name', header: '名稱', cell: (r) => <b>{`#${r.name}`}</b> }]}
        rows={[{ id: 'a', name: '甲', count: 1 }]}
        getRowId={(r) => r.id}
        empty={empty}
      />,
    );
    expect(screen.getByText('#甲').tagName).toBe('B');
  });

  it('loading shows 5 skeleton rows, no data rows and no empty state', () => {
    render(
      <DataTable<Row>
        columns={columns}
        rows={[{ id: 'a', name: '甲', count: 3 }]}
        getRowId={(r) => r.id}
        empty={empty}
        loading
      />,
    );
    const table = screen.getByRole('table');
    expect(table.getAttribute('aria-busy')).toBe('true');
    const body = table.querySelectorAll('tbody tr');
    expect(body.length).toBe(5);
    expect(within(table).queryByText('甲')).toBeNull();
    expect(screen.queryByText('還沒有資料')).toBeNull();
    expect(table.querySelector('.br\\:motion-reduce\\:animate-none')).toBeTruthy();
    // header stays so column widths do not jump
    expect(screen.getByRole('columnheader', { name: '名稱' })).toBeTruthy();
  });

  it('uses the same fixed layout and col widths when loading and loaded', () => {
    const cols = [
      { key: 'name', header: '名稱', width: '12rem' },
      { key: 'count', header: '數量', numeric: true },
    ];
    const rows = [{ id: 'a', name: '甲', count: 3 }];
    const widths = (el: HTMLElement) =>
      Array.from(el.querySelectorAll('col')).map((c) => c.style.width);
    const { unmount } = render(
      <DataTable<Row> columns={cols} rows={rows} getRowId={(r) => r.id} empty={empty} loading />,
    );
    const loadingTable = screen.getByRole('table');
    expect(loadingTable.className).toContain('br:table-fixed');
    const loadingWidths = widths(loadingTable);
    unmount();
    render(<DataTable<Row> columns={cols} rows={rows} getRowId={(r) => r.id} empty={empty} />);
    const table = screen.getByRole('table');
    expect(table.className).toContain('br:table-fixed');
    expect(widths(table)).toEqual(loadingWidths);
    expect(loadingWidths).toEqual(['12rem', '']);
  });

  it('keeps a minimum width from the columns and scrolls horizontally instead of squeezing', () => {
    render(
      <DataTable<Row>
        columns={[
          { key: 'name', header: '名稱', width: '6rem' },
          { key: 'count', header: '數量', numeric: true },
          { key: 'pct', header: '比例', width: '20%' },
        ]}
        rows={[{ id: 'a', name: '甲', count: 3 }]}
        getRowId={(r) => r.id}
        empty={empty}
      />,
    );
    const table = screen.getByRole('table');
    expect(table.style.minWidth).toBe('calc(26rem)');
    expect(table.parentElement?.className).toContain('br:overflow-x-auto');
    expect(screen.getByRole('cell', { name: '甲' }).className).toContain('br:truncate');
  });

  describe('when the table is wider than its container', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('becomes a focusable, labelled scroll region', () => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          observe() {}
          disconnect() {}
        },
      );
      const scrollWidth = vi
        .spyOn(HTMLElement.prototype, 'scrollWidth', 'get')
        .mockReturnValue(600);
      const clientWidth = vi
        .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
        .mockReturnValue(300);
      const { container } = render(
        <DataTable<Row>
          columns={columns}
          rows={[{ id: 'a', name: '甲', count: 3 }]}
          getRowId={(r) => r.id}
          empty={empty}
          rowActions={() => null}
        />,
      );
      const region = screen.getByRole('region', { name: '資料表格（可左右捲動）' });
      expect(region.tabIndex).toBe(0);
      // Columns scrolling under the sticky actions fade out instead of showing a cut glyph.
      const sticky = container.querySelector('tbody td:last-child') as HTMLElement;
      expect(sticky.className).toContain('-12px_0_4px_-6px_var(--br-surface)');
      // More columns wait on the right: a hairline on the sticky column's edge says so.
      expect(sticky.hasAttribute('data-more-columns')).toBe(true);
      const scrollLeft = vi.spyOn(HTMLElement.prototype, 'scrollLeft', 'get').mockReturnValue(300);
      fireEvent.scroll(region);
      expect(sticky.hasAttribute('data-more-columns')).toBe(false);
      scrollLeft.mockRestore();
      scrollWidth.mockRestore();
      clientWidth.mockRestore();
    });

    it('is not a tab stop when nothing overflows', () => {
      render(
        <DataTable<Row>
          columns={columns}
          rows={[{ id: 'a', name: '甲', count: 3 }]}
          getRowId={(r) => r.id}
          empty={empty}
        />,
      );
      expect(screen.queryByRole('region')).toBeNull();
    });

    it('has no fade on the actions column when nothing scrolls under it', () => {
      const { container } = render(
        <DataTable<Row>
          columns={columns}
          rows={[{ id: 'a', name: '甲', count: 3 }]}
          getRowId={(r) => r.id}
          empty={empty}
          rowActions={() => null}
        />,
      );
      const sticky = container.querySelector('tbody td:last-child') as HTMLElement;
      expect(sticky.className).not.toContain('-12px_0_4px_-6px_var(--br-surface)');
    });
  });

  it('shows data rows at once, without a per-row enter animation', () => {
    rtlRender(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <DataTable
          columns={[{ key: 'name', header: '名稱' }]}
          rows={[{ name: 'a' }, { name: 'b' }]}
          getRowId={(r) => r.name}
          empty={{ title: '空', description: '沒有資料' }}
        />
      </BrumeProvider>,
    );
    const rows = screen.getAllByRole('row').slice(1);
    for (const row of rows) {
      expect(row.className).not.toContain('animate-');
      expect(row.getAttribute('style')).toBeNull();
    }
  });
  describe('extensions', () => {
    const rows: Row[] = [
      { id: 'a', name: '甲', count: 1 },
      { id: 'b', name: '乙', count: 2 },
    ];
    const base = { rows, getRowId: (r: Row) => r.id, empty };

    it('aria-sort reflects the sort direction', () => {
      const onToggle = vi.fn();
      const make = (direction: 'asc' | 'desc' | null) => (
        <DataTable<Row>
          {...base}
          columns={[{ key: 'name', header: '名稱', sort: { direction, onToggle } }, countCol]}
        />
      );
      const { rerender } = render(make('asc'));
      const th = () => screen.getByRole('columnheader', { name: /名稱/ });
      expect(th().getAttribute('aria-sort')).toBe('ascending');
      rerender(<BrumeProvider adapter={createMemoryAdapter()}>{make('desc')}</BrumeProvider>);
      expect(th().getAttribute('aria-sort')).toBe('descending');
      rerender(<BrumeProvider adapter={createMemoryAdapter()}>{make(null)}</BrumeProvider>);
      expect(th().getAttribute('aria-sort')).toBe('none');
      expect(screen.getByRole('columnheader', { name: '數量' }).hasAttribute('aria-sort')).toBe(
        false,
      );
      fireEvent.click(within(th()).getByRole('button'));
      expect(onToggle).toHaveBeenCalledTimes(1);
    });

    it('selects the whole page and shows mixed state when partially selected', () => {
      const onChange = vi.fn();
      const sel = (selected: string[]) => ({
        selected: new Set(selected),
        onChange,
        rowLabel: (r: Row) => r.name,
      });
      const { rerender } = render(
        <DataTable<Row> {...base} columns={columns} selection={sel(['z'])} />,
      );
      fireEvent.click(screen.getByRole('checkbox', { name: '全選這一頁' }));
      expect([...(onChange.mock.calls[0]?.[0] ?? [])].sort()).toEqual(['a', 'b', 'z']);
      expect(screen.getByRole('checkbox', { name: '選取 甲' })).toBeTruthy();
      rerender(
        <BrumeProvider adapter={createMemoryAdapter()}>
          <DataTable<Row> {...base} columns={columns} selection={sel(['a'])} />
        </BrumeProvider>,
      );
      expect(
        screen.getByRole('checkbox', { name: '全選這一頁' }).getAttribute('aria-checked'),
      ).toBe('mixed');
      fireEvent.click(screen.getByRole('checkbox', { name: '選取 乙' }));
      expect([...(onChange.mock.lastCall?.[0] ?? [])].sort()).toEqual(['a', 'b']);
    });

    it('marks selected rows with aria-selected and centres the checkbox column', () => {
      render(
        <DataTable<Row>
          {...base}
          columns={columns}
          selection={{ selected: new Set(['b']), onChange: () => {}, rowLabel: (r) => r.name }}
        />,
      );
      const [, rowA, rowB] = screen.getAllByRole('row') as HTMLElement[];
      expect(rowA?.getAttribute('aria-selected')).toBe('false');
      expect(rowB?.getAttribute('aria-selected')).toBe('true');
      // 44px column, 20px checkbox: 12px either side.
      const selectTh = screen.getAllByRole('columnheader')[0] as HTMLElement;
      expect(selectTh.className).toContain('br:px-3');
      const selectTd = within(rowB as HTMLElement).getAllByRole('cell')[0] as HTMLElement;
      expect(selectTd.className).toContain('br:px-3');
      expect(selectTd.className).not.toContain('br:px-4');
      expect(selectTd.className).toContain('br:group-aria-selected/row:bg-surface-selected');
      // No gap after the box (its label is screen-reader only), so nothing overflows the cell.
      expect((selectTd.firstElementChild as HTMLElement).className).toContain('br:gap-0');
      expect((selectTd.firstElementChild as HTMLElement).className).not.toContain('br:gap-2');
    });

    it('keeps the actions column sticky with a background in header and skeleton rows', () => {
      const { container } = render(
        <DataTable<Row> {...base} columns={columns} rowActions={() => null} loading />,
      );
      const th = container.querySelector('thead th:last-child') as HTMLElement;
      expect(th.className).toContain('br:sticky');
      // The canvas by default; a Card or Dialog sets --br-table-header-bg to its own surface.
      expect(th.className).toContain('br:bg-[var(--br-table-header-bg,var(--br-surface-canvas))]');
      const td = container.querySelector('tbody tr td:last-child') as HTMLElement;
      expect(td.className).toContain('br:sticky');
      expect(td.className).toContain('br:right-0');
    });

    it('Card and Dialog set the sticky header background to their own surface', () => {
      const { container } = render(
        <Card>
          <DataTable<Row> {...base} columns={columns} rowActions={() => null} />
        </Card>,
      );
      expect(container.querySelector('section')?.className).toContain(
        'br:[--br-table-header-bg:var(--br-surface)]',
      );
    });

    it('does not render hidden columns', () => {
      render(<DataTable<Row> {...base} columns={[nameCol, { ...countCol, hidden: true }]} />);
      expect(screen.queryByRole('columnheader', { name: '數量' })).toBeNull();
      expect(screen.getAllByRole('columnheader')).toHaveLength(1);
    });

    it('caption is the first child of table', () => {
      render(<DataTable<Row> {...base} columns={columns} caption="項目清單" />);
      expect(screen.getByRole('table').firstElementChild?.tagName).toBe('CAPTION');
    });

    it('puts rowActions in the last cell of each row and wraps rows with rowWrapper', () => {
      render(
        <DataTable<Row>
          {...base}
          columns={columns}
          rowActions={(r) => <button type="button">操作{r.name}</button>}
          rowWrapper={(r, tr) => cloneElement(tr, { 'data-wrapped': r.id } as never)}
        />,
      );
      const rowEls = screen.getAllByRole('row').slice(1);
      expect(rowEls).toHaveLength(2);
      expect(rowEls.map((tr) => tr.getAttribute('data-wrapped'))).toEqual(['a', 'b']);
      const cells = within(rowEls[0] as HTMLElement).getAllByRole('cell');
      expect(
        within(cells[cells.length - 1] as HTMLElement).getByRole('button', { name: '操作甲' }),
      ).toBeTruthy();
    });
  });

  describe('rowExpansion', () => {
    it('adds a full-width row under rows that return content', () => {
      render(
        <DataTable<Row>
          columns={columns}
          rows={[
            { id: 'a', name: '甲', count: 1 },
            { id: 'b', name: '乙', count: 2 },
          ]}
          getRowId={(r) => r.id}
          empty={empty}
          selection={{ selected: new Set(), onChange: () => {}, rowLabel: (r) => r.name }}
          rowActions={() => null}
          rowExpansion={(r) => (r.id === 'a' ? <p>甲的明細</p> : null)}
        />,
      );
      const rowEls = screen.getAllByRole('row').slice(1);
      expect(rowEls).toHaveLength(3);
      const detail = within(rowEls[1] as HTMLElement).getByRole('cell');
      // select + 2 data columns + actions
      expect(detail.getAttribute('colspan')).toBe('4');
      expect(detail.textContent).toBe('甲的明細');
    });
  });
});

/** innerHTML with React's generated ids (their counter depends on test order) blanked out. */
const stableHtml = (el: Element) =>
  el.innerHTML.replace(
    /_r_[0-9a-z]+_|«[^»]*»|:r[0-9a-z]+:|DndDescribedBy-\d+|DndLiveRegion-\d+/g,
    'ID',
  );

describe('DataTable without fixed columns or column groups', () => {
  // Recorded before fixed columns and column groups existed: a table that uses neither must keep
  // exactly this DOM (classes, attributes and structure).
  const rows: Row[] = [
    { id: 'a', name: '甲', count: 1 },
    { id: 'b', name: '乙', count: 2 },
  ];
  const richColumns: DataColumn<Row>[] = [
    {
      key: 'name',
      header: '名稱',
      width: '12rem',
      sort: { direction: 'asc', onToggle: () => {} },
      headerAccessory: <button type="button">篩選</button>,
    },
    { key: 'count', header: '數量', numeric: true },
    { key: 'note', header: '備註', hidden: true },
  ];
  const ui = (extra: Partial<DataTableProps<Row>> = {}) => (
    <DataTable<Row>
      columns={richColumns}
      rows={rows}
      getRowId={(r) => r.id}
      empty={empty}
      caption="項目清單"
      selection={{ selected: new Set(['b']), onChange: () => {}, rowLabel: (r) => r.name }}
      rowActions={(r) => <button type="button">操作{r.name}</button>}
      rowExpansion={(r) => (r.id === 'a' ? <p>甲的明細</p> : null)}
      {...extra}
    />
  );
  afterEach(() => vi.unstubAllGlobals());

  it('keeps its DOM when loaded', () => {
    const { container } = render(ui());
    expect(stableHtml(container)).toMatchSnapshot();
  });

  it('keeps its DOM when loading', () => {
    const { container } = render(ui({ loading: true }));
    expect(stableHtml(container)).toMatchSnapshot();
  });

  it('keeps its DOM with drag reorder', () => {
    const { container } = render(ui({ reorder: { enabled: true, onMove: () => {} } }));
    expect(stableHtml(container.querySelector('table') as Element)).toMatchSnapshot();
  });

  it('keeps its DOM when it scrolls horizontally', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    const scrollWidth = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(600);
    const clientWidth = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    const { container } = render(ui());
    expect(stableHtml(container)).toMatchSnapshot();
    scrollWidth.mockRestore();
    clientWidth.mockRestore();
  });
});

describe('DataTable reorder', () => {
  const rows: Row[] = [
    { id: '1', name: '甲', count: 1 },
    { id: '2', name: '乙', count: 2 },
    { id: '3', name: '丙', count: 3 },
  ];
  const originalRect = Element.prototype.getBoundingClientRect;
  beforeEach(() => {
    // jsdom lays nothing out: give each body row its own 40px slot so dnd-kit can step between them.
    Element.prototype.getBoundingClientRect = function rect(this: Element) {
      const parent = this.parentElement;
      const index =
        this.tagName === 'TR' && parent?.tagName === 'TBODY'
          ? Array.from(parent.children).indexOf(this)
          : 0;
      return {
        x: 0,
        y: index * 40,
        top: index * 40,
        bottom: index * 40 + 40,
        left: 0,
        right: 400,
        width: 400,
        height: 40,
        toJSON: () => ({}),
      } as DOMRect;
    };
    window.scrollTo = vi.fn() as never;
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => {
    Element.prototype.getBoundingClientRect = originalRect;
  });

  const mount = (
    onMove = vi.fn(),
    reorder?: Partial<NonNullable<DataTableProps<Row>['reorder']>>,
  ) => {
    render(
      <DataTable<Row>
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        empty={empty}
        reorder={{ enabled: true, onMove, ...reorder }}
      />,
    );
    return onMove;
  };
  const handle = (name: string) => screen.getByRole('button', { name: `拖曳排序：${name}` });
  const names = () =>
    screen
      .getAllByRole('row')
      .slice(1)
      .map((r) => r.querySelectorAll('td')[1]?.textContent);

  it('renders a drag handle per row when reorder is set', () => {
    mount();
    expect(screen.getAllByRole('button', { name: /^拖曳排序：/ })).toHaveLength(3);
    expect(handle('甲')).toBeTruthy();
  });

  it('renders no handles without reorder', () => {
    render(<DataTable<Row> columns={columns} rows={rows} getRowId={(r) => r.id} empty={empty} />);
    expect(screen.queryAllByRole('button', { name: /^拖曳排序：/ })).toHaveLength(0);
  });

  it('keyboard move calls onMove with the row it now sits after', async () => {
    const user = userEvent.setup();
    const onMove = mount();
    handle('甲').focus();
    await user.keyboard(' ');
    await user.keyboard('{ArrowDown}');
    await user.keyboard(' ');
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith({ id: '1', after: '2' });
    expect(names()).toEqual(['乙', '甲', '丙']);
  });

  it('announces positions in the whole list when the rows are a later page', async () => {
    const user = userEvent.setup();
    mount(vi.fn(), { positionOffset: 20 });
    handle('甲').focus();
    await user.keyboard(' ');
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(document.body.textContent).toContain('甲 移到第 22 位'));
    await user.keyboard('{Escape}');
  });

  it('moving to the top reports before the first row', async () => {
    const user = userEvent.setup();
    const onMove = mount();
    handle('乙').focus();
    await user.keyboard(' ');
    await user.keyboard('{ArrowUp}');
    await user.keyboard(' ');
    expect(onMove).toHaveBeenCalledWith({ id: '2', before: '1' });
  });

  it('Esc cancels without calling onMove', async () => {
    const user = userEvent.setup();
    const onMove = mount();
    handle('甲').focus();
    await user.keyboard(' ');
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Escape}');
    expect(onMove).not.toHaveBeenCalled();
    expect(names()).toEqual(['甲', '乙', '丙']);
  });

  it('dropping on its own position does not call onMove', async () => {
    const user = userEvent.setup();
    const onMove = mount();
    handle('甲').focus();
    await user.keyboard(' ');
    await user.keyboard(' ');
    expect(onMove).not.toHaveBeenCalled();
  });

  it('disabled handles expose the reason and do not move', async () => {
    const user = userEvent.setup();
    const onMove = mount(vi.fn(), { enabled: false, disabledReason: '請先清除排序' });
    const h = handle('甲');
    expect(h.getAttribute('aria-disabled')).toBe('true');
    expect(h.getAttribute('aria-describedby')).toBeTruthy();
    expect(document.getElementById(h.getAttribute('aria-describedby') as string)?.textContent).toBe(
      '請先清除排序',
    );
    h.focus();
    await user.keyboard(' ');
    await user.keyboard('{ArrowDown}');
    await user.keyboard(' ');
    expect(onMove).not.toHaveBeenCalled();
    expect(names()).toEqual(['甲', '乙', '丙']);
  });

  it('reorders rows that sit under the real row context menu, which still opens', async () => {
    const user = userEvent.setup();
    const onMove = vi.fn();
    render(
      <DataTable<Row>
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        empty={empty}
        reorder={{ enabled: true, onMove }}
        rowWrapper={(r, tr) => (
          <RowContextMenu items={[{ key: 'edit', label: `編輯${r.name}`, onSelect: () => {} }]}>
            {tr}
          </RowContextMenu>
        )}
      />,
    );
    handle('甲').focus();
    await user.keyboard(' ');
    await user.keyboard('{ArrowDown}');
    await user.keyboard(' ');
    expect(onMove).toHaveBeenCalledWith({ id: '1', after: '2' });
    expect(names()).toEqual(['乙', '甲', '丙']);
    fireEvent.contextMenu(screen.getAllByRole('row')[1] as HTMLElement);
    expect(await screen.findByRole('menuitem', { name: /編輯乙/ })).toBeTruthy();
  });

  it('goes back to the old order when the promise from onMove rejects', async () => {
    const user = userEvent.setup();
    let fail: (e: Error) => void = () => {};
    mount(
      vi.fn(
        () =>
          new Promise<void>((_, reject) => {
            fail = reject;
          }),
      ),
    );
    handle('甲').focus();
    await user.keyboard(' ');
    await user.keyboard('{ArrowDown}');
    await user.keyboard(' ');
    expect(names()).toEqual(['乙', '甲', '丙']);
    await act(async () => fail(new Error('衝突')));
    expect(names()).toEqual(['甲', '乙', '丙']);
  });

  it('keeps the moved order when the promise from onMove resolves', async () => {
    const user = userEvent.setup();
    mount(vi.fn(() => Promise.resolve()));
    handle('甲').focus();
    await user.keyboard(' ');
    await user.keyboard('{ArrowDown}');
    await user.keyboard(' ');
    await act(async () => {});
    expect(names()).toEqual(['乙', '甲', '丙']);
  });

  it('lets a changed rows prop win over the optimistic order', async () => {
    const user = userEvent.setup();
    const onMove = vi.fn();
    const ui = (r: Row[]) => (
      <BrumeProvider adapter={createMemoryAdapter()}>
        <DataTable<Row>
          columns={columns}
          rows={r}
          getRowId={(x) => x.id}
          empty={empty}
          reorder={{ enabled: true, onMove }}
        />
      </BrumeProvider>
    );
    const { rerender } = rtlRender(ui(rows));
    handle('甲').focus();
    await user.keyboard(' ');
    await user.keyboard('{ArrowDown}');
    await user.keyboard(' ');
    expect(names()).toEqual(['乙', '甲', '丙']);
    rerender(ui([rows[2] as Row, rows[0] as Row, rows[1] as Row]));
    expect(names()).toEqual(['丙', '甲', '乙']);
  });
});

describe('DataTable fixed columns', () => {
  interface Wide {
    id: string;
    a: string;
    b: string;
    c: string;
    d: string;
    e: string;
  }
  const wideRows: Wide[] = [
    { id: '1', a: 'A1', b: 'B1', c: 'C1', d: 'D1', e: 'E1' },
    { id: '2', a: 'A2', b: 'B2', c: 'C2', d: 'D2', e: 'E2' },
  ];
  // Header widths by label; the handle, checkbox and actions columns by their hidden label.
  const WIDTHS: Record<string, number> = {
    排序: 44,
    全選這一頁: 44,
    操作: 160,
    甲: 100,
    乙: 120,
    丙: 150,
    丁: 90,
    戊: 80,
  };
  const wideColumns = (over: Partial<Record<string, Partial<DataColumn<Wide>>>> = {}) =>
    (
      [
        { key: 'a', header: '甲', fixed: 'left' },
        { key: 'b', header: '乙', fixed: 'left' },
        { key: 'c', header: '丙' },
        { key: 'd', header: '丁', fixed: 'right' },
        { key: 'e', header: '戊', fixed: 'right' },
      ] as DataColumn<Wide>[]
    ).map((c) => ({ ...c, ...over[c.key] }));

  let containerWidth = 1000;
  let scrollWidth = 1000;
  let scrollLeft = 0;
  let wide = true;
  const mediaListeners = new Set<() => void>();
  const observers: Array<() => void> = [];
  const originalRect = Element.prototype.getBoundingClientRect;

  beforeEach(() => {
    containerWidth = 1000;
    scrollWidth = 1000;
    scrollLeft = 0;
    wide = true;
    mediaListeners.clear();
    observers.length = 0;
    Element.prototype.getBoundingClientRect = function rect(this: Element) {
      // A detached cell has no box.
      const width = this.isConnected ? (WIDTHS[(this.textContent ?? '').trim()] ?? 0) : 0;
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
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => containerWidth);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(() => scrollWidth);
    vi.spyOn(HTMLElement.prototype, 'scrollLeft', 'get').mockImplementation(() => scrollLeft);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private cb: () => void) {
          observers.push(() => this.cb());
        }
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() {
        return query === '(min-width: 640px)' ? wide : false;
      },
      media: query,
      addEventListener: (_: string, fn: () => void) => mediaListeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => mediaListeners.delete(fn),
    }));
  });
  afterEach(() => {
    Element.prototype.getBoundingClientRect = originalRect;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  const resize = () =>
    act(() => {
      for (const fn of observers) fn();
    });

  const mount = (props: Partial<DataTableProps<Wide>> = {}) =>
    render(
      <DataTable<Wide>
        columns={wideColumns()}
        rows={wideRows}
        getRowId={(r) => r.id}
        empty={empty}
        rowActions={() => <button type="button">更多</button>}
        {...props}
      />,
    );
  const th = (name: string) => screen.getByRole('columnheader', { name }) as HTMLElement;
  const td = (text: string) => screen.getByRole('cell', { name: text }) as HTMLElement;
  const isSticky = (el: HTMLElement) => el.className.split(/\s+/).includes('br:sticky');

  it('sticks left-fixed columns after the handle and checkbox, with cumulative offsets', () => {
    const { container } = mount({
      reorder: { enabled: true, onMove: () => {} },
      selection: { selected: new Set(), onChange: () => {}, rowLabel: (r) => r.a },
    });
    const [handleTh, selectTh] = Array.from(
      container.querySelectorAll('thead th'),
    ) as HTMLElement[];
    expect(isSticky(handleTh as HTMLElement)).toBe(true);
    expect(handleTh?.style.left).toBe('0px');
    expect(selectTh?.style.left).toBe('44px');
    expect(isSticky(th('甲'))).toBe(true);
    expect(th('甲').style.left).toBe('88px');
    expect(th('乙').style.left).toBe('188px');
    expect(td('A1').style.left).toBe('88px');
    expect(td('B2').style.left).toBe('188px');
    const firstRow = container.querySelectorAll('tbody tr')[0] as HTMLElement;
    const [handleTd, selectTd] = Array.from(firstRow.querySelectorAll('td')) as HTMLElement[];
    expect(handleTd?.style.left).toBe('0px');
    expect(selectTd?.style.left).toBe('44px');
    expect(isSticky(th('丙'))).toBe(false);
    expect(td('C1').style.left).toBe('');
  });

  it('sticks right-fixed columns before the actions column, with cumulative offsets', () => {
    mount();
    expect(th('戊').style.right).toBe('160px');
    expect(th('丁').style.right).toBe('240px');
    expect(td('E1').style.right).toBe('160px');
    expect(td('D2').style.right).toBe('240px');
    expect(isSticky(td('D1'))).toBe(true);
  });

  it('starts right offsets at 0 without an actions column', () => {
    mount({ rowActions: undefined });
    expect(td('E1').style.right).toBe('0px');
    expect(td('D1').style.right).toBe('80px');
  });

  it('gives sticky cells an opaque surface in every row state', () => {
    mount({ selection: { selected: new Set(['1']), onChange: () => {}, rowLabel: (r) => r.a } });
    for (const cell of [td('A1'), td('E1')]) {
      expect(cell.className).toContain('br:bg-surface');
      expect(cell.className).toContain('br:group-hover/row:bg-(--br-row-hover)');
      expect(cell.className).toContain('br:group-aria-selected/row:bg-surface-selected');
    }
    // The header cells take the surface behind the table, like the actions header.
    expect(th('甲').className).toContain(
      'br:bg-[var(--br-table-header-bg,var(--br-surface-canvas))]',
    );
  });

  it('recomputes offsets when a fixed column is hidden; its neighbour does not become fixed', () => {
    const { rerender } = mount();
    const hiddenA = (
      <BrumeProvider adapter={createMemoryAdapter()}>
        <DataTable<Wide>
          columns={wideColumns({ a: { hidden: true }, e: { hidden: true } })}
          rows={wideRows}
          getRowId={(r) => r.id}
          empty={empty}
          rowActions={() => null}
        />
      </BrumeProvider>
    );
    rerender(hiddenA);
    expect(th('乙').style.left).toBe('0px');
    expect(td('B1').style.left).toBe('0px');
    expect(th('丁').style.right).toBe('160px');
    expect(isSticky(th('丙'))).toBe(false);
    expect(td('C1').style.left).toBe('');
    expect(td('C1').style.right).toBe('');
  });

  it('re-measures when the header switches to two rows and remounts its cells', () => {
    const groupOf = [{ label: '中組', keys: ['c'] }];
    const ui = (hidden: boolean) => (
      <BrumeProvider adapter={createMemoryAdapter()}>
        <DataTable<Wide>
          columns={wideColumns({ c: { hidden } })}
          columnGroups={groupOf}
          rows={wideRows}
          getRowId={(r) => r.id}
          empty={empty}
        />
      </BrumeProvider>
    );
    const { rerender, container } = rtlRender(ui(true));
    expect(th('乙').style.left).toBe('100px');
    rerender(ui(false));
    expect(container.querySelectorAll('thead tr')).toHaveLength(2);
    // A later resize reads the new cells, not the detached ones.
    resize();
    expect(th('乙').style.left).toBe('100px');
    expect(td('E1').style.right).toBe('0px');
    expect(td('D1').style.right).toBe('80px');
  });

  it('turns sticky data columns off below 640px and back on when widened', () => {
    wide = false;
    mount();
    expect(isSticky(th('甲'))).toBe(false);
    expect(td('A1').style.left).toBe('');
    expect(isSticky(td('E1'))).toBe(false);
    // The actions column keeps today's behaviour.
    expect(isSticky(th('操作'))).toBe(true);
    wide = true;
    act(() => {
      for (const fn of mediaListeners) fn();
    });
    expect(isSticky(th('甲'))).toBe(true);
    expect(td('E1').style.right).toBe('160px');
  });

  it('turns sticky data columns off while they are wider than half the visible width', () => {
    // 甲 100 + 乙 120 + 丁 90 + 戊 80 = 390 > 700 / 2
    containerWidth = 700;
    mount();
    expect(isSticky(th('甲'))).toBe(false);
    expect(isSticky(td('D1'))).toBe(false);
    containerWidth = 800;
    resize();
    expect(isSticky(th('甲'))).toBe(true);
    expect(td('D1').style.right).toBe('240px');
  });

  it('turns sticky data columns off while the fixed side would reach the actions column', () => {
    // Only 乙 (120) is fixed: under half of 250, but 120 + the 160px actions column is wider.
    containerWidth = 250;
    mount({
      columns: wideColumns({
        a: { hidden: true },
        d: { fixed: undefined },
        e: { fixed: undefined },
      }),
    });
    expect(isSticky(th('乙'))).toBe(false);
    expect(td('B1').style.left).toBe('');
    // The actions column keeps today's behaviour.
    expect(isSticky(th('操作'))).toBe(true);
    containerWidth = 280;
    resize();
    expect(isSticky(th('乙'))).toBe(true);
    expect(td('B1').style.left).toBe('0px');
  });

  it('shows no hairline or fade on fixed edges when nothing overflows', () => {
    mount();
    expect(td('B1').className).not.toContain('12px_0_4px_-6px');
    expect(td('D1').className).not.toContain('-12px_0_4px_-6px');
    expect(td('B1').hasAttribute('data-more-before')).toBe(false);
    expect(td('D1').hasAttribute('data-more-columns')).toBe(false);
  });

  it('sticks a fixed group header where its columns stick', () => {
    scrollWidth = 1400;
    mount({
      columnGroups: [
        { label: '左組', keys: ['a', 'b'] },
        { label: '右組', keys: ['d', 'e'] },
      ],
    });
    resize();
    const leftGroup = screen.getByRole('columnheader', { name: '左組' });
    expect(isSticky(leftGroup)).toBe(true);
    expect(leftGroup.style.left).toBe('0px');
    // Its far edge is the left-fixed edge: it fades like the column under it.
    expect(leftGroup.className).toContain('br:shadow-[12px_0_4px_-6px');
    const rightGroup = screen.getByRole('columnheader', { name: '右組' });
    expect(rightGroup.style.right).toBe('160px');
    expect(rightGroup.className).toContain('br:shadow-[-12px_0_4px_-6px');
    expect(th('甲').style.left).toBe('0px');
    expect(th('乙').style.left).toBe('100px');
    expect(isSticky(th('丙'))).toBe(false);
  });

  it('puts the hairline and fade on the innermost fixed edges when the table overflows', () => {
    scrollWidth = 1400;
    scrollLeft = 100;
    const { container } = mount();
    resize();
    // Left: the last left-fixed column fades and draws its hairline on the right edge.
    expect(td('B1').className).toContain('12px_0_4px_-6px_var(--br-surface)');
    expect(td('B1').hasAttribute('data-more-before')).toBe(true);
    expect(td('A1').className).not.toContain('12px_0_4px_-6px');
    // Right: the hairline moves from the actions column to the leftmost right-fixed column.
    expect(td('D1').className).toContain('-12px_0_4px_-6px_var(--br-surface)');
    expect(td('D1').hasAttribute('data-more-columns')).toBe(true);
    expect(td('E1').className).not.toContain('-12px_0_4px_-6px');
    const actions = container.querySelector('tbody tr td:last-child') as HTMLElement;
    expect(actions.className).not.toContain('-12px_0_4px_-6px');
    expect(actions.hasAttribute('data-more-columns')).toBe(false);
    expect(th('丁').className).toContain('-12px_0_4px_-6px');
    expect(th('乙').className).toContain('12px_0_4px_-6px');
    // Scrolled back to the start: nothing waits on the left.
    scrollLeft = 0;
    fireEvent.scroll(screen.getByRole('region'));
    expect(td('B1').hasAttribute('data-more-before')).toBe(false);
  });
});

describe('DataTable column groups', () => {
  interface Order {
    id: string;
    no: string;
    subtotal: number;
    discount: number;
    total: number;
    name: string;
    phone: string;
  }
  const orders: Order[] = [
    { id: '1', no: 'A-1', subtotal: 100, discount: 10, total: 90, name: '王小明', phone: '0912' },
  ];
  const orderColumns = (hidden: string[] = []): DataColumn<Order>[] =>
    [
      { key: 'no', header: '編號' },
      {
        key: 'subtotal',
        header: '小計',
        numeric: true,
        sort: { direction: null, onToggle: () => {} },
        headerAccessory: <button type="button">篩選小計</button>,
      },
      { key: 'discount', header: '折扣', numeric: true },
      { key: 'total', header: '總計', numeric: true },
      { key: 'name', header: '姓名' },
      { key: 'phone', header: '電話' },
    ].map((c) => ({ ...c, hidden: hidden.includes(c.key) }));
  const groups = [
    { label: '金額', keys: ['subtotal', 'discount', 'total'] },
    { label: '收件人', keys: ['name', 'phone'] },
  ];
  const ui = (props: Partial<DataTableProps<Order>> = {}) => (
    <DataTable<Order>
      columns={orderColumns()}
      rows={orders}
      getRowId={(r) => r.id}
      empty={empty}
      columnGroups={groups}
      {...props}
    />
  );
  const headRows = (c: HTMLElement) => Array.from(c.querySelectorAll('thead tr')) as HTMLElement[];

  it('renders two header rows: group headers span their visible members', () => {
    const { container } = render(ui({ rowActions: () => null }));
    const [top, bottom] = headRows(container);
    expect(headRows(container)).toHaveLength(2);
    const money = screen.getByRole('columnheader', { name: '金額' });
    expect(money.getAttribute('scope')).toBe('colgroup');
    expect(money.getAttribute('colspan')).toBe('3');
    expect(screen.getByRole('columnheader', { name: '收件人' }).getAttribute('colspan')).toBe('2');
    // Ungrouped headers (and the actions header) take both rows.
    const no = screen.getByRole('columnheader', { name: '編號' });
    expect(no.parentElement).toBe(top);
    expect(no.getAttribute('rowspan')).toBe('2');
    expect((top as HTMLElement).lastElementChild?.getAttribute('rowspan')).toBe('2');
    expect(
      within(bottom as HTMLElement)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['小計篩選小計', '折扣', '總計', '姓名', '電話']);
  });

  it('keeps the sort button and header accessory on the leaf header', () => {
    render(ui());
    const leaf = screen.getByRole('columnheader', { name: /小計/ });
    expect(leaf.getAttribute('aria-sort')).toBe('none');
    expect(within(leaf).getByRole('button', { name: '小計' })).toBeTruthy();
    expect(within(leaf).getByRole('button', { name: '篩選小計' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: '金額' }).querySelector('button')).toBeNull();
  });

  it('shrinks a group as its members are hidden and drops it when all are hidden', () => {
    const { container, rerender } = render(ui({ columns: orderColumns(['discount']) }));
    expect(screen.getByRole('columnheader', { name: '金額' }).getAttribute('colspan')).toBe('2');
    rerender(
      <BrumeProvider adapter={createMemoryAdapter()}>
        {ui({ columns: orderColumns(['name', 'phone']) })}
      </BrumeProvider>,
    );
    expect(screen.queryByRole('columnheader', { name: '收件人' })).toBeNull();
    expect(headRows(container)).toHaveLength(2);
    rerender(
      <BrumeProvider adapter={createMemoryAdapter()}>
        {ui({ columns: orderColumns(['subtotal', 'discount', 'total', 'name', 'phone']) })}
      </BrumeProvider>,
    );
    // No group left to show: back to a single header row.
    expect(headRows(container)).toHaveLength(1);
    expect(screen.getByRole('columnheader', { name: '編號' }).hasAttribute('rowspan')).toBe(false);
  });

  it('associates each grouped data cell with its group and column headers', () => {
    render(ui());
    const cell = screen.getByRole('cell', { name: '90' });
    const ids = (cell.getAttribute('headers') ?? '').split(' ');
    expect(ids.map((id) => document.getElementById(id)?.textContent)).toEqual(['金額', '總計']);
    expect(screen.getByRole('cell', { name: '0912' }).getAttribute('headers')).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'A-1' }).hasAttribute('headers')).toBe(false);
  });

  it('gives each group, and each run of ungrouped columns, its own colgroup', () => {
    const { container } = render(
      ui({
        selection: { selected: new Set(), onChange: () => {}, rowLabel: (r) => r.no },
        rowActions: () => null,
      }),
    );
    // [select, 編號] [小計, 折扣, 總計] [姓名, 電話] [actions]
    const sizes = Array.from(container.querySelectorAll('table > colgroup')).map(
      (g) => g.querySelectorAll('col').length,
    );
    expect(sizes).toEqual([2, 3, 2, 1]);
  });

  it('keeps a single colgroup when no group shows', () => {
    const { container } = render(
      ui({ columns: orderColumns(['subtotal', 'discount', 'total', 'name', 'phone']) }),
    );
    expect(container.querySelectorAll('table > colgroup')).toHaveLength(1);
  });

  it('keeps a full-width expanded row', () => {
    render(
      ui({
        columns: orderColumns(['phone']),
        selection: { selected: new Set(), onChange: () => {}, rowLabel: (r) => r.no },
        rowActions: () => null,
        rowExpansion: () => <p>明細</p>,
      }),
    );
    // select + 5 visible columns + actions
    expect(screen.getByRole('cell', { name: '明細' }).getAttribute('colspan')).toBe('7');
  });

  describe('with fixed columns, when empty or loading (Review Focus 6)', () => {
    const fixedColumns = () =>
      orderColumns(['discount']).map((c) => ({
        ...c,
        fixed:
          c.key === 'no' ? ('left' as const) : c.key === 'phone' ? ('right' as const) : undefined,
      }));

    it('keeps both header rows and shows the empty state under them when there are no rows', () => {
      const { container } = render(
        ui({
          columns: fixedColumns(),
          columnGroups: [{ label: '金額', keys: ['subtotal', 'discount', 'total'] }],
          rows: [],
          selection: { selected: new Set(), onChange: () => {}, rowLabel: (r) => r.no },
          rowActions: () => null,
        }),
      );
      expect(headRows(container)).toHaveLength(2);
      expect(screen.getByRole('columnheader', { name: '金額' }).getAttribute('colspan')).toBe('2');
      expect(screen.getByText('還沒有資料')).toBeTruthy();
      expect(container.querySelectorAll('tbody tr')).toHaveLength(0);
    });

    it('fills every visible column of the skeleton rows while loading', () => {
      const { container } = render(
        ui({
          columns: fixedColumns(),
          loading: true,
          selection: { selected: new Set(), onChange: () => {}, rowLabel: (r) => r.no },
          rowActions: () => null,
        }),
      );
      expect(headRows(container)).toHaveLength(2);
      const leafCount = container.querySelectorAll('thead th').length - groups.length; // minus the group cells
      for (const tr of Array.from(container.querySelectorAll('tbody tr'))) {
        const span = Array.from(tr.querySelectorAll('td')).reduce(
          (n, cell) => n + (cell as HTMLTableCellElement).colSpan,
          0,
        );
        // select + 5 visible columns + actions
        expect(span).toBe(7);
        expect(span).toBe(leafCount);
      }
    });
  });
});

describe('DataTable actions column width', () => {
  const rows: Row[] = [
    { id: 'a', name: '甲', count: 1 },
    { id: 'b', name: '乙', count: 2 },
  ];
  const originalRect = Element.prototype.getBoundingClientRect;
  beforeEach(() => {
    // Content boxes report the width in their data-w; everything else has no box.
    Element.prototype.getBoundingClientRect = function rect(this: Element) {
      const width = Number((this as HTMLElement).dataset?.w ?? 0);
      return {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        bottom: 20,
        right: width,
        width,
        height: 20,
      } as DOMRect;
    };
  });
  afterEach(() => {
    Element.prototype.getBoundingClientRect = originalRect;
  });
  const ui = (widths: Record<string, number>) => (
    <BrumeProvider adapter={createMemoryAdapter()}>
      <DataTable<Row>
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        empty={empty}
        rowActions={(r) => (
          <span data-w={widths[r.id]}>
            <button type="button">操作{r.name}</button>
          </span>
        )}
      />
    </BrumeProvider>
  );
  const actionsCol = (c: HTMLElement) =>
    c.querySelector('colgroup col:last-child') as HTMLTableColElement;

  it('keeps 10rem while every row’s actions fit', () => {
    const { container } = rtlRender(ui({ a: 120, b: 90 }));
    expect(actionsCol(container).style.width).toBe('10rem');
    // Two fluid 10rem columns plus the 10rem actions column.
    expect(container.querySelector('table')?.style.minWidth).toBe('calc(30rem)');
  });

  it('grows to the widest row’s actions plus the cell padding when they do not fit', () => {
    const { container, rerender } = rtlRender(ui({ a: 120, b: 283.4 }));
    // 283.4 of content + jsdom's default 1px td padding on each side, rounded up.
    expect(actionsCol(container).style.width).toBe('286px');
    expect(container.querySelector('table')?.style.minWidth).toContain('286px');
    expect(container.querySelector('table')?.style.minWidth).not.toBe('calc(30rem)');
    // The wide row's content shrinks back: so does the column.
    rerender(ui({ a: 120, b: 100 }));
    expect(actionsCol(container).style.width).toBe('10rem');
  });
});
