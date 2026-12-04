import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createMemoryAdapter } from '../memory-adapter';
import { BrumeProvider } from '../provider';
import { StaticTable } from './static-table';

function wrap(node: React.ReactNode) {
  return render(<BrumeProvider adapter={createMemoryAdapter()}>{node}</BrumeProvider>);
}

const COLUMNS = [
  { key: 'a', label: 'A' },
  { key: 'b', label: 'B', align: 'end' as const },
];

describe('StaticTable', () => {
  it('scrolls in a named, focusable group, not a landmark, so several tables stay distinguishable', () => {
    wrap(
      <>
        <StaticTable columns={COLUMNS} rows={[]} />
        <StaticTable columns={COLUMNS} rows={[]} caption="訂單" />
        <StaticTable columns={COLUMNS} rows={[]} />
      </>,
    );
    expect(screen.queryAllByRole('region')).toHaveLength(0);
    expect(screen.getAllByRole('group', { name: '表格' })).toHaveLength(2);
    const named = screen.getByRole('group', { name: '訂單' });
    expect(named.tabIndex).toBe(0);
  });

  it('renders text, badge and link cells; alignment applies', () => {
    wrap(
      <StaticTable
        columns={COLUMNS}
        rows={[
          {
            a: { type: 'badge', text: '已付款', tone: 'success' },
            b: { type: 'link', text: '詳情', href: '/o/1' },
          },
          { a: '純文字', b: { type: 'link', text: '外部', href: 'https://e.com', newTab: true } },
        ]}
      />,
    );
    expect(screen.getByText('已付款').closest('[data-tone]')?.getAttribute('data-tone')).toBe(
      'success',
    );
    expect(screen.getByRole('link', { name: '詳情' }).getAttribute('href')).toBe('/o/1');
    expect(screen.getByRole('link', { name: /外部/ }).getAttribute('target')).toBe('_blank');
    expect(screen.getAllByRole('cell')[1]?.className).toContain('br:text-end');
  });

  it('a link cell with an unsafe URL is plain text, not a link', () => {
    wrap(
      <StaticTable
        columns={COLUMNS}
        rows={[
          { a: { type: 'link', text: '點我', href: 'javascript:alert(1)' }, b: '<img onerror=x>' },
        ]}
      />,
    );
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('點我')).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();
  });

  it('shows the empty text across all columns when there are no rows', () => {
    wrap(<StaticTable columns={COLUMNS} rows={[]} empty="沒有資料" />);
    const cell = screen.getByText('沒有資料');
    expect(cell.getAttribute('colspan')).toBe('2');
  });

  it('striped marks the table; missing cells are empty', () => {
    wrap(<StaticTable columns={COLUMNS} rows={[{ a: 'x' }]} striped caption="明細" />);
    expect(screen.getByRole('table', { name: '明細' }).getAttribute('data-striped')).toBe('true');
    expect(within(screen.getByRole('table')).getAllByRole('cell')[1]?.textContent).toBe('');
  });

  it('scrolls horizontally inside its own focusable box', () => {
    const { container } = wrap(<StaticTable columns={COLUMNS} rows={[{ a: 'x', b: 'y' }]} />);
    const box = container.firstElementChild as HTMLElement;
    expect(box.className).toContain('br:overflow-x-auto');
    expect(box.tabIndex).toBe(0);
  });

  it('a header tooltip is reachable from the keyboard', () => {
    wrap(<StaticTable columns={[{ key: 'a', label: 'A', tooltip: '提示' }]} rows={[{ a: 'x' }]} />);
    expect(screen.getByText('A').tabIndex).toBe(0);
  });

  it('renders 500 rows in one pass', () => {
    const rows = Array.from({ length: 500 }, (_, i) => ({ a: `r${i}`, b: String(i) }));
    wrap(<StaticTable columns={COLUMNS} rows={rows} />);
    expect(screen.getAllByRole('row')).toHaveLength(501);
  });
});
