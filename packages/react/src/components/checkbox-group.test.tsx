import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CheckboxGroup } from './checkbox-group';

const options = [
  { value: 'a', label: '甲' },
  { value: 'b', label: '乙' },
  { value: 'c', label: '丙' },
];

describe('CheckboxGroup', () => {
  it('is a named group; toggling adds in option order and removes', async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <CheckboxGroup label="分類" options={options} value={['c']} onChange={onChange} />,
    );
    expect(screen.getByRole('group', { name: '分類' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: '丙' }).getAttribute('aria-checked')).toBe('true');
    await userEvent.click(screen.getByRole('checkbox', { name: '甲' }));
    expect(onChange).toHaveBeenLastCalledWith(['a', 'c']);
    rerender(
      <CheckboxGroup label="分類" options={options} value={['a', 'c']} onChange={onChange} />,
    );
    await userEvent.click(screen.getByRole('checkbox', { name: '丙' }));
    expect(onChange).toHaveBeenLastCalledWith(['a']);
  });

  describe('with sections', () => {
    const columns = [
      { value: 'no', label: '單號' },
      { value: 'subtotal', label: '小計' },
      { value: 'total', label: '總計', disabled: true },
      { value: 'name', label: '姓名' },
      { value: 'status', label: '狀態' },
    ];
    const sections = [
      { label: '金額', values: ['subtotal', 'total'] },
      { label: '收件人', values: ['name'] },
    ];
    const ui = (onChange = vi.fn(), value = ['no', 'subtotal', 'total', 'name', 'status']) => (
      <CheckboxGroup
        label="顯示欄位"
        orientation="vertical"
        options={columns}
        sections={sections}
        value={value}
        onChange={onChange}
      />
    );

    it('puts each section under its label as a labelled group, in option order', () => {
      render(ui());
      const outer = screen.getByRole('group', { name: '顯示欄位' });
      const money = screen.getByRole('group', { name: '金額' });
      expect(outer.contains(money)).toBe(true);
      expect(within(money).getAllByRole('checkbox')).toEqual([
        screen.getByRole('checkbox', { name: '小計' }),
        screen.getByRole('checkbox', { name: '總計' }),
      ]);
      expect(screen.getByRole('group', { name: '收件人' }).textContent).toContain('姓名');
      // Every option once, in option order; the labels are text, not controls.
      expect(screen.getAllByRole('checkbox')).toEqual(
        ['單號', '小計', '總計', '姓名', '狀態'].map((name) =>
          screen.getByRole('checkbox', { name }),
        ),
      );
      expect(screen.queryByRole('button')).toBeNull();
      // No inner box and no inner scroll.
      for (const el of [outer, money, money.lastElementChild as Element]) {
        expect(el.className).not.toMatch(/overflow|border|max-h/);
      }
    });

    it('toggles a member like any option; a disabled member stays disabled', async () => {
      const onChange = vi.fn();
      render(ui(onChange));
      await userEvent.click(screen.getByRole('checkbox', { name: '小計' }));
      expect(onChange).toHaveBeenLastCalledWith(['no', 'total', 'name', 'status']);
      expect(screen.getByRole('checkbox', { name: '總計' }).hasAttribute('disabled')).toBe(true);
    });

    it('renders exactly as before without sections', () => {
      const plain = render(
        <CheckboxGroup
          label="分類"
          orientation="vertical"
          options={options}
          value={[]}
          onChange={() => {}}
        />,
      );
      const html = (el: Element) => el.innerHTML.replace(/_r_[0-9a-z]+_/g, 'ID');
      const before = html(plain.container);
      plain.unmount();
      const empty = render(
        <CheckboxGroup
          label="分類"
          orientation="vertical"
          options={options}
          sections={[]}
          value={[]}
          onChange={() => {}}
        />,
      );
      expect(html(empty.container)).toBe(before);
    });
  });
});
