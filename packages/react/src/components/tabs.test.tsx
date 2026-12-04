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

describe('Tabs: link policy', () => {
  function mixed(spy = vi.fn(), adapter = createMemoryAdapter()) {
    render(
      <BrumeProvider adapter={adapter}>
        <Tabs
          label="訂單"
          items={[
            { key: 'a', label: '內容甲' },
            { key: 'b', label: '連結乙', href: '/b' },
            { key: 'c', label: '內容丙' },
            { key: 'd', label: '壞連結', href: 'javascript:alert(1)' },
          ]}
          value="b"
          onValueChange={spy}
        >
          {(k) => <p>panel {k}</p>}
        </Tabs>
      </BrumeProvider>,
    );
    return spy;
  }

  it('an all-link set is a nav landmark with aria-current and no tablist', () => {
    render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <Tabs
          label="訂單"
          items={[
            { key: 'a', label: '全部', href: '/a' },
            { key: 'b', label: '待處理', href: '/b' },
          ]}
          value="a"
          onValueChange={() => {}}
        >
          {() => null}
        </Tabs>
      </BrumeProvider>,
    );
    expect(screen.getByRole('navigation', { name: '訂單' })).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(screen.getByRole('link', { name: '全部' }).getAttribute('aria-current')).toBe('page');
  });

  it('in a mixed set every focusable child of the tablist is a tab; the active link is selected', () => {
    mixed();
    const list = screen.getByRole('tablist');
    const focusable = Array.from(
      list.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex]'),
    );
    expect(focusable.length).toBeGreaterThan(0);
    for (const el of focusable) expect(el.getAttribute('role')).toBe('tab');
    const link = screen.getByRole('tab', { name: '連結乙' });
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('aria-selected')).toBe('true');
    expect(link.hasAttribute('aria-controls')).toBe(false);
    expect(screen.getByRole('tab', { name: '內容甲' }).getAttribute('aria-selected')).toBe('false');
  });

  it('arrows, Home and End move focus through links and triggers alike', async () => {
    mixed();
    const a = screen.getByRole('tab', { name: '內容甲' });
    const b = screen.getByRole('tab', { name: '連結乙' });
    const c = screen.getByRole('tab', { name: '內容丙' });
    a.focus();
    fireEvent.keyDown(a, { key: 'ArrowRight' });
    await waitFor(() => expect(document.activeElement).toBe(b));
    fireEvent.keyDown(b, { key: 'ArrowRight' });
    await waitFor(() => expect(document.activeElement).toBe(c));
    fireEvent.keyDown(c, { key: 'ArrowLeft' });
    await waitFor(() => expect(document.activeElement).toBe(b));
    fireEvent.keyDown(b, { key: 'ArrowLeft' });
    await waitFor(() => expect(document.activeElement).toBe(a));
    fireEvent.keyDown(a, { key: 'End' });
    await waitFor(() => expect(document.activeElement).toBe(c));
    fireEvent.keyDown(c, { key: 'Home' });
    await waitFor(() => expect(document.activeElement).toBe(a));
  });

  it('activating a link tab navigates and never calls onValueChange', () => {
    const adapter = createMemoryAdapter();
    const visit = vi.spyOn(adapter, 'visit');
    const spy = mixed(vi.fn(), adapter);
    const b = screen.getByRole('tab', { name: '連結乙' });
    fireEvent.mouseDown(b);
    fireEvent.keyDown(b, { key: 'Enter' });
    fireEvent.click(b);
    expect(spy).not.toHaveBeenCalled();
    expect(visit).toHaveBeenCalledWith('/b');
    // Content tabs still work.
    fireEvent.keyDown(screen.getByRole('tab', { name: '內容甲' }), { key: 'Enter' });
    expect(spy).toHaveBeenCalledWith('a');
  });

  it('an unsafe link in a mixed set is a disabled tab, not a link', () => {
    mixed();
    const bad = screen.getByRole('tab', { name: '壞連結' });
    expect(bad.getAttribute('aria-disabled')).toBe('true');
    expect(bad.tagName).not.toBe('A');
  });
});
