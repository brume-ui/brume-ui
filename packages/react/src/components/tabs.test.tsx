import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter } from '../memory-adapter';
import { BrumeProvider } from '../provider';
import { Tabs, type TabsProps } from './tabs';

const ITEMS: TabsProps['items'] = [
  { key: 'basic', label: '基本資料' },
  { key: 'price', label: '價格', badge: 'error' },
  { key: 'stock', label: '庫存' },
];

function Harness({ spy }: { spy?(k: string): void }) {
  const [value, setValue] = useState('basic');
  return (
    <BrumeProvider adapter={createMemoryAdapter()}>
      <Tabs
        label="商品"
        items={ITEMS}
        value={value}
        onValueChange={(k) => {
          setValue(k);
          spy?.(k);
        }}
      >
        {(key) => <p>panel {key}</p>}
      </Tabs>
    </BrumeProvider>
  );
}

describe('Tabs', () => {
  it('follows the WAI-ARIA tabs pattern', () => {
    render(<Harness />);
    expect(screen.getByRole('tablist', { name: '商品' })).toBeTruthy();
    const tab = screen.getByRole('tab', { name: '基本資料' });
    expect(tab.getAttribute('aria-selected')).toBe('true');
    const panel = screen.getByRole('tabpanel');
    expect(panel.textContent).toBe('panel basic');
    expect(panel.getAttribute('aria-labelledby')).toBe(tab.id);
  });

  it('arrow keys move focus without switching; Enter switches', async () => {
    const spy = vi.fn();
    render(<Harness spy={spy} />);
    const first = screen.getByRole('tab', { name: '基本資料' });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    const second = screen.getByRole('tab', { name: /^價格/ });
    // Radix moves roving focus on the next task.
    await waitFor(() => expect(document.activeElement).toBe(second));
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByRole('tabpanel').textContent).toBe('panel basic');
    fireEvent.keyDown(second, { key: 'Enter' });
    expect(spy).toHaveBeenLastCalledWith('price');
    expect(second.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').textContent).toBe('panel price');
  });

  it('Space switches too', async () => {
    const spy = vi.fn();
    render(<Harness spy={spy} />);
    const first = screen.getByRole('tab', { name: '基本資料' });
    first.focus();
    fireEvent.keyDown(first, { key: 'End' });
    const last = screen.getByRole('tab', { name: '庫存' });
    await waitFor(() => expect(document.activeElement).toBe(last));
    expect(spy).not.toHaveBeenCalled();
    fireEvent.keyDown(last, { key: ' ' });
    expect(spy).toHaveBeenLastCalledWith('stock');
    expect(screen.getByRole('tabpanel').textContent).toBe('panel stock');
  });

  it('every panel stays mounted, the others hidden; each tab controls an existing panel', () => {
    render(<Harness />);
    for (const tab of screen.getAllByRole('tab')) {
      const panel = document.getElementById(tab.getAttribute('aria-controls') ?? '');
      expect(panel?.getAttribute('role')).toBe('tabpanel');
      expect(panel?.hidden).toBe(tab.getAttribute('aria-selected') !== 'true');
    }
    expect(screen.getAllByRole('tabpanel', { hidden: true })).toHaveLength(3);
  });

  it('a tab with badge "error" says so in its name', () => {
    render(<Harness />);
    expect(screen.getByRole('tab', { name: '價格（有錯誤）' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: '庫存' })).toBeTruthy();
  });
});

describe('Tabs: badges, tooltips and link items', () => {
  it('a numeric badge is shown and part of the name', () => {
    render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <Tabs
          label="訂單"
          items={[
            { key: 'a', label: '待出貨', badge: 3 },
            { key: 'b', label: '已出貨' },
          ]}
          value="a"
          onValueChange={() => {}}
        >
          {(k) => <p>{k}</p>}
        </Tabs>
      </BrumeProvider>,
    );
    expect(screen.getByRole('tab', { name: '待出貨3' })).toBeTruthy();
  });

  it('link items render as links with aria-current, never call onValueChange, and have no panel', () => {
    const spy = vi.fn();
    const adapter = createMemoryAdapter();
    const visit = vi.spyOn(adapter, 'visit');
    render(
      <BrumeProvider adapter={adapter}>
        <Tabs
          label="訂單"
          items={[
            { key: 'a', label: '全部', href: '/orders' },
            { key: 'b', label: '待處理', href: '/orders?s=1' },
          ]}
          value="b"
          onValueChange={spy}
        >
          {() => <p>never</p>}
        </Tabs>
      </BrumeProvider>,
    );
    const current = screen.getByRole('link', { name: '待處理' });
    expect(current.getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: '全部' }).getAttribute('aria-current')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: '全部' }));
    expect(spy).not.toHaveBeenCalled();
    expect(visit).toHaveBeenCalledWith('/orders');
    expect(screen.queryByText('never')).toBeNull();
    expect(screen.queryAllByRole('tabpanel', { hidden: true })).toHaveLength(0);
  });

  it('an unsafe link item is not a link', () => {
    render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <Tabs
          label="x"
          items={[{ key: 'a', label: '壞', href: 'javascript:alert(1)' }]}
          value="a"
          onValueChange={() => {}}
        >
          {() => null}
        </Tabs>
      </BrumeProvider>,
    );
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('壞')).toBeTruthy();
  });

  it('a tab tooltip shows on focus', async () => {
    render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <Tabs
          label="x"
          items={[{ key: 'a', label: '甲', tooltip: '甲的說明' }]}
          value="a"
          onValueChange={() => {}}
        >
          {() => null}
        </Tabs>
      </BrumeProvider>,
    );
    await act(async () => screen.getByRole('tab', { name: '甲' }).focus());
    expect((await screen.findByRole('tooltip')).textContent).toBe('甲的說明');
  });
});
