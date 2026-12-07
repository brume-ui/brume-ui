import type { PermissionCatalog } from '@brume-ui/brume-schema';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter } from '../memory-adapter';
import { BrumeProvider } from '../provider';
import { PermissionMatrix, type PermissionMatrixProps } from './permission-matrix';

const CATALOG: PermissionCatalog = {
  resources: [
    {
      key: 'orders',
      label: '訂單',
      abilities: [
        { key: 'view' },
        { key: 'create' },
        { key: 'update' },
        { key: 'delete' },
        { key: 'refund', label: '退款' },
      ],
    },
    { key: 'shop.products', label: '商品', abilities: [{ key: 'view' }, { key: 'update' }] },
  ],
};

function Harness(props: Partial<PermissionMatrixProps> & { onSpy?(v: string[]): void }) {
  const { onSpy, value: initial, ...rest } = props;
  const [value, setValue] = useState<string[]>(initial ?? []);
  return (
    <PermissionMatrix
      catalog={CATALOG}
      {...rest}
      value={value}
      onChange={(v) => {
        onSpy?.(v);
        setValue(v);
      }}
    />
  );
}
function setup(props: Parameters<typeof Harness>[0] = {}) {
  return render(
    <BrumeProvider adapter={createMemoryAdapter()}>
      <Harness {...props} />
    </BrumeProvider>,
  );
}
const box = (resource: string, name: string) =>
  within(screen.getByRole('group', { name: resource })).getByRole('checkbox', { name });
const last = (spy: ReturnType<typeof vi.fn>) => spy.mock.calls.at(-1)?.[0];

describe('PermissionMatrix', () => {
  it('renders one fieldset per resource with select-all and one checkbox per ability', () => {
    setup();
    expect(screen.getAllByRole('group').map((g) => g.tagName)).toEqual([
      'DIV',
      'FIELDSET',
      'FIELDSET',
    ]);
    const orders = within(screen.getByRole('group', { name: '訂單' }));
    expect(orders.getAllByRole('checkbox')).toHaveLength(6);
    for (const name of ['全選', '檢視', '新增', '修改', '刪除', '退款'])
      expect(orders.getByRole('checkbox', { name })).toBeTruthy();
    // Built-in labels come from i18n; custom ones stay as given.
    expect(box('商品', '檢視')).toBeTruthy();
  });

  it('ticks view when a non-view ability is ticked', () => {
    const spy = vi.fn();
    setup({ onSpy: spy });
    fireEvent.click(box('訂單', '修改'));
    expect(last(spy)).toEqual(['orders.view', 'orders.update']);
    expect(box('訂單', '檢視').getAttribute('aria-checked')).toBe('true');
  });

  it('unticking view unticks the other abilities of that resource only', () => {
    const spy = vi.fn();
    setup({
      onSpy: spy,
      value: ['orders.view', 'orders.update', 'orders.refund', 'shop.products.view'],
    });
    fireEvent.click(box('訂單', '檢視'));
    expect(last(spy)).toEqual(['shop.products.view']);
  });

  it('keeps view when another ability is unticked', () => {
    const spy = vi.fn();
    setup({ onSpy: spy, value: ['orders.view', 'orders.update'] });
    fireEvent.click(box('訂單', '修改'));
    expect(last(spy)).toEqual(['orders.view']);
  });

  it('select-all is mixed when partial, ticks everything, then clears', () => {
    const spy = vi.fn();
    setup({ onSpy: spy, value: ['orders.view'] });
    expect(box('訂單', '全選').getAttribute('aria-checked')).toBe('mixed');
    expect(box('商品', '全選').getAttribute('aria-checked')).toBe('false');
    fireEvent.click(box('訂單', '全選'));
    expect(last(spy)).toEqual([
      'orders.view',
      'orders.create',
      'orders.update',
      'orders.delete',
      'orders.refund',
    ]);
    expect(box('訂單', '全選').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(box('訂單', '全選'));
    expect(last(spy)).toEqual([]);
  });

  it('locked names never change, even through select-all and the view cascade', () => {
    const spy = vi.fn();
    setup({
      onSpy: spy,
      value: ['orders.view', 'orders.delete'],
      locked: ['orders.view', 'orders.delete', 'orders.refund'],
    });
    for (const name of ['檢視', '刪除', '退款'])
      expect(box('訂單', name).hasAttribute('disabled')).toBe(true);
    expect(box('訂單', '新增').hasAttribute('disabled')).toBe(false);
    // 全選 ticks the unlocked abilities and leaves locked ones as they are (refund stays off).
    fireEvent.click(box('訂單', '全選'));
    expect(last(spy)).toEqual(['orders.view', 'orders.create', 'orders.update', 'orders.delete']);
    // Clearing keeps the locked ones that are on.
    fireEvent.click(box('訂單', '全選'));
    expect(last(spy)).toEqual(['orders.view', 'orders.delete']);
  });

  it('the view cascade leaves locked abilities alone', () => {
    const spy = vi.fn();
    setup({
      onSpy: spy,
      value: ['orders.view', 'orders.update', 'orders.refund'],
      locked: ['orders.refund'],
    });
    fireEvent.click(box('訂單', '檢視'));
    expect(last(spy)).toEqual(['orders.refund']);
  });

  it('a locked view is not ticked by a cascade', () => {
    const spy = vi.fn();
    setup({ onSpy: spy, locked: ['orders.view'] });
    fireEvent.click(box('訂單', '修改'));
    expect(last(spy)).toEqual(['orders.update']);
  });

  it('keeps unknown names after the catalog-ordered ones', () => {
    const spy = vi.fn();
    setup({ onSpy: spy, value: ['legacy.gone', 'shop.products.view'] });
    fireEvent.click(box('訂單', '檢視'));
    expect(last(spy)).toEqual(['orders.view', 'shop.products.view', 'legacy.gone']);
  });

  it('disabled and readOnly disable every checkbox', () => {
    for (const flag of [{ disabled: true }, { readOnly: true }]) {
      const { unmount } = setup(flag);
      for (const c of screen.getAllByRole('checkbox'))
        expect(c.hasAttribute('disabled')).toBe(true);
      unmount();
    }
  });

  it('shows the search box only above eight resources and filters without changing the value', () => {
    const small = setup();
    expect(screen.queryByRole('searchbox')).toBeNull();
    small.unmount();
    const many: PermissionCatalog = {
      resources: Array.from({ length: 9 }, (_, i) => ({
        key: `res${i}`,
        label: `資源${i}`,
        abilities: [{ key: 'view' }],
      })),
    };
    const spy = vi.fn();
    const { container } = render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <PermissionMatrix catalog={many} value={['res3.view']} onChange={spy} />
      </BrumeProvider>,
    );
    const search = screen.getByRole('searchbox', { name: '搜尋資源' });
    fireEvent.change(search, { target: { value: '資源3' } });
    expect(container.querySelectorAll('fieldset')).toHaveLength(1);
    expect(screen.getByRole('group', { name: '資源3' })).toBeTruthy();
    fireEvent.change(search, { target: { value: 'RES7' } });
    expect(screen.getByRole('group', { name: '資源7' })).toBeTruthy();
    expect(spy).not.toHaveBeenCalled();
  });
});
