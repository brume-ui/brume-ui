import type { FieldDef } from '@brume-ui/brume-schema';
import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { resolveField } from '../../index';
import { setup } from './test-utils';

const def = {
  type: 'permissions',
  name: 'permissions',
  label: '權限',
  catalog: {
    resources: [
      { key: 'orders', label: '訂單', abilities: [{ key: 'view' }, { key: 'update' }] },
      { key: 'shop.products', label: '商品', abilities: [{ key: 'view' }] },
    ],
  },
  locked: ['shop.products.view'],
} satisfies FieldDef;

const box = (resource: string, name: string) =>
  within(screen.getByRole('group', { name: resource })).getByRole('checkbox', { name });

describe('permissions field', () => {
  it('is registered', () => {
    expect(resolveField('permissions')).toBeTruthy();
  });
  it('round-trips a string[] wire value in catalog order', () => {
    const { onChange } = setup(def, { value: ['legacy.gone', 'shop.products.view'] });
    expect(box('商品', '檢視').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(box('訂單', '修改'));
    expect(onChange).toHaveBeenLastCalledWith([
      'orders.view',
      'orders.update',
      'shop.products.view',
      'legacy.gone',
    ]);
    expect(box('訂單', '檢視').getAttribute('aria-checked')).toBe('true');
  });
  it('treats a corrupt value as empty and locks the schema locked names', () => {
    setup(def, { value: 'oops' });
    expect(box('訂單', '檢視').getAttribute('aria-checked')).toBe('false');
    expect(box('商品', '檢視').hasAttribute('disabled')).toBe(true);
  });
  it('readOnly disables every checkbox', () => {
    setup(def, { value: ['orders.view'], readOnly: true });
    for (const c of screen.getAllByRole('checkbox')) expect(c.hasAttribute('disabled')).toBe(true);
  });
  it('shows a server error on the field and links it to the group', () => {
    setup(def, { value: [], errors: { '': ['權限名稱不正確。'] }, invalid: true });
    expect(screen.getByText('權限名稱不正確。')).toBeTruthy();
    const outer = screen.getAllByRole('group')[0];
    expect(outer?.getAttribute('aria-describedby')).toContain('error');
    expect(screen.getByText('權限')).toBeTruthy();
  });
});
