import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter } from '../memory-adapter';
import { BrumeProvider } from '../provider';
import { DropdownButton, type DropdownButtonItem } from './dropdown-button';

const ITEMS: DropdownButtonItem[] = [
  { type: 'link', label: '內部頁', href: '/orders' },
  { type: 'divider' },
  { type: 'link', label: '外部', href: 'https://example.com/x', newTab: true },
  { type: 'link', label: '停用', href: '/no', disabled: true },
  { type: 'link', label: '壞連結', href: 'javascript:alert(1)' },
];

function setup() {
  const adapter = createMemoryAdapter();
  const visit = vi.spyOn(adapter, 'visit');
  render(
    <BrumeProvider adapter={adapter}>
      <DropdownButton label="更多" items={ITEMS} />
    </BrumeProvider>,
  );
  return { visit };
}

async function open() {
  const trigger = screen.getByRole('button', { name: '更多' });
  await act(async () => {
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: 'mouse' });
  });
  return trigger;
}

describe('DropdownButton', () => {
  it('opens a menu with items and a divider; Esc closes', async () => {
    setup();
    const trigger = await open();
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual([
      '內部頁',
      '外部',
      '停用',
      '壞連結',
    ]);
    expect(screen.getAllByRole('separator')).toHaveLength(1);
    await act(async () => {
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('ArrowDown and ArrowUp move focus between enabled items', async () => {
    setup();
    await open();
    const menu = screen.getByRole('menu');
    await act(async () => {
      fireEvent.keyDown(menu, { key: 'ArrowDown' });
    });
    const first = screen.getByRole('menuitem', { name: '內部頁' });
    await waitFor(() => expect(document.activeElement).toBe(first));
    await act(async () => {
      fireEvent.keyDown(first, { key: 'ArrowDown' });
    });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: /外部/ })),
    );
    await act(async () => {
      fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowUp' });
    });
    await waitFor(() => expect(document.activeElement).toBe(first));
  });

  it('an internal link is a real link; a plain click visits through the adapter', async () => {
    const { visit } = setup();
    await open();
    const item = screen.getByRole('menuitem', { name: '內部頁' });
    expect(item.tagName).toBe('A');
    expect(item.getAttribute('href')).toBe('/orders');
    expect(item.hasAttribute('target')).toBe(false);
    await act(async () => {
      fireEvent.click(item);
    });
    await waitFor(() => expect(visit).toHaveBeenCalledWith('/orders'));
  });

  it('a modified click on an internal link is left to the browser (new tab), no visit', async () => {
    const { visit } = setup();
    await open();
    const item = screen.getByRole('menuitem', { name: '內部頁' });
    let prevented = true;
    item.addEventListener('click', (e) => {
      prevented = e.defaultPrevented;
    });
    await act(async () => {
      fireEvent.click(item, { ctrlKey: true });
    });
    expect(prevented).toBe(false);
    expect(visit).not.toHaveBeenCalled();
  });

  it('a newTab link is a target=_blank noopener link the browser opens; no visit', async () => {
    const { visit } = setup();
    const open_ = vi.fn();
    vi.stubGlobal('open', open_);
    await open();
    const item = screen.getByRole('menuitem', { name: /外部/ });
    expect(item.tagName).toBe('A');
    expect(item.getAttribute('href')).toBe('https://example.com/x');
    expect(item.getAttribute('target')).toBe('_blank');
    expect(item.getAttribute('rel')).toBe('noopener noreferrer');
    await act(async () => {
      fireEvent.click(item);
    });
    expect(visit).not.toHaveBeenCalled();
    expect(open_).not.toHaveBeenCalled();
  });

  it('disabled and unsafe items are not links and do nothing', async () => {
    const { visit } = setup();
    const open_ = vi.fn();
    vi.stubGlobal('open', open_);
    await open();
    expect(screen.getByRole('menuitem', { name: '停用' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    for (const name of ['停用', '壞連結']) {
      const item = screen.getByRole('menuitem', { name });
      expect(item.tagName).not.toBe('A');
      expect(item.hasAttribute('href')).toBe(false);
    }
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: '壞連結' }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: '停用' }));
    });
    expect(visit).not.toHaveBeenCalled();
    expect(open_.mock.calls).toEqual([]);
  });

  it('a tooltip describes the trigger on focus', async () => {
    render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <DropdownButton label="更多" tooltip="其他操作" items={ITEMS} />
      </BrumeProvider>,
    );
    await act(async () => screen.getByRole('button', { name: '更多' }).focus());
    expect((await screen.findByRole('tooltip')).textContent).toBe('其他操作');
  });

  it('an action item runs its onSelect; a danger one goes last and a disabled one does nothing', async () => {
    const run = vi.fn();
    const wipe = vi.fn();
    const off = vi.fn();
    const adapter = createMemoryAdapter();
    const visit = vi.spyOn(adapter, 'visit');
    render(
      <BrumeProvider adapter={adapter}>
        <DropdownButton
          label="更多"
          items={[
            { type: 'action', label: '清空', tone: 'danger', onSelect: wipe },
            { type: 'link', label: '內部頁', href: '/orders' },
            { type: 'divider' },
            { type: 'action', label: '匯入預設值', onSelect: run },
            { type: 'action', label: '執行中', disabled: true, onSelect: off },
          ]}
        />
      </BrumeProvider>,
    );
    await open();
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual([
      '內部頁',
      '匯入預設值',
      '執行中',
      '清空',
    ]);
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: '執行中' }));
    });
    expect(off).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: '匯入預設值' }));
    });
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(wipe).not.toHaveBeenCalled();
    expect(visit).not.toHaveBeenCalled();
  });
});
