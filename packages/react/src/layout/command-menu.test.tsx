import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmHost, useConfirm } from '../components/confirm';
import { Dialog } from '../components/dialog';
import type { Locale } from '../i18n';
import { createMemoryAdapter } from '../memory-adapter';
import { BrumeProvider } from '../provider';
import { AppShell, type AppShellProps } from './app-shell';
import { LAYOUT, MENU, renderShell } from './fixtures';

beforeEach(() => {
  localStorage.clear();
  // jsdom lays nothing out; the palette only lists buttons that have a box.
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
});
afterEach(() => {
  vi.restoreAllMocks();
  destroy.mockClear();
});

/** The shared fixture owns `children`; these tests need their own page content and locale. */
function shell(
  children: ReactNode,
  props: Partial<AppShellProps> = {},
  locale?: Locale,
  adapter = createMemoryAdapter('/admin/users'),
) {
  return (
    <BrumeProvider adapter={adapter} locale={locale}>
      <AppShell
        appName="Brume"
        menu={MENU}
        currentUrl="/admin/users"
        user={null}
        breadcrumbs={[]}
        layout={LAYOUT}
        logoutUrl="/admin/logout"
        {...props}
      >
        {children}
      </AppShell>
    </BrumeProvider>
  );
}

const destroy = vi.fn();
function Danger() {
  const confirm = useConfirm();
  return (
    <header>
      <button
        type="button"
        onClick={async () => {
          if (await confirm({ title: '清空全部資料？', confirmLabel: '清空', tone: 'danger' }))
            destroy();
        }}
      >
        清空資料
      </button>
      <ConfirmHost />
    </header>
  );
}

const press = (init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document, { key: 'k', ctrlKey: true, ...init });
const input = () => screen.getByRole('combobox');
const titles = () => screen.queryAllByRole('option').map((o) => o.textContent);
const activeTitle = () => {
  const id = input().getAttribute('aria-activedescendant');
  return id ? document.getElementById(id)?.textContent : undefined;
};

describe('CommandMenu', () => {
  it('opens with Ctrl+K or ⌘K only, focused on the search field', async () => {
    render(renderShell().ui());
    press({ shiftKey: true });
    press({ altKey: true });
    press({ ctrlKey: false });
    press({ repeat: true });
    press({ isComposing: true });
    expect(screen.queryByRole('dialog')).toBeNull();
    press({ ctrlKey: false, metaKey: true });
    expect(await screen.findByRole('dialog', { name: '搜尋頁面與操作' })).toBeTruthy();
    expect(document.activeElement).toBe(input());
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    press({ key: 'K' });
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('is a combobox that controls a listbox of options, none of them a tab stop', () => {
    render(renderShell().ui());
    press();
    const list = screen.getByRole('listbox', { name: '搜尋頁面與操作' });
    expect(input().getAttribute('aria-controls')).toBe(list.id);
    expect(input().getAttribute('aria-expanded')).toBe('true');
    expect(input().getAttribute('aria-autocomplete')).toBe('list');
    const options = within(list).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['儀表板', '使用者', '文章', '未知圖示']);
    expect(options.map((o) => o.getAttribute('aria-selected'))).toEqual([
      'true',
      'false',
      'false',
      'false',
    ]);
    expect(input().getAttribute('aria-activedescendant')).toBe(options[0]?.id);
    expect(within(list).queryAllByRole('button')).toEqual([]);
    expect(list.querySelectorAll('[tabindex]:not([tabindex="-1"])')).toHaveLength(0);
  });

  it('filters as you type and says when nothing matches', async () => {
    render(renderShell().ui());
    press();
    await userEvent.type(input(), '  文 ');
    expect(titles()).toEqual(['文章']);
    expect(screen.queryByRole('status')).toBeNull();
    await userEvent.type(input(), 'zzz');
    expect(titles()).toEqual([]);
    expect(screen.getByRole('status').textContent).toBe('沒有符合的項目');
    expect(input().getAttribute('aria-activedescendant')).toBeNull();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('moves the active option with the arrows (wrapping) and runs it on Enter', async () => {
    const { adapter, ui } = renderShell();
    render(ui());
    press();
    await userEvent.keyboard('{ArrowDown}');
    expect(activeTitle()).toBe('使用者');
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(activeTitle()).toBe('未知圖示');
    expect(screen.getByRole('option', { selected: true }).textContent).toBe('未知圖示');
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(activeTitle()).toBe('文章');
    expect(document.activeElement).toBe(input());
    await userEvent.keyboard('{Enter}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await vi.waitFor(() =>
      expect(adapter.calls).toContainEqual({ fn: 'visit', args: ['/admin/posts'] }),
    );
  });

  it('runs an option on click', async () => {
    const { adapter, ui } = renderShell();
    render(ui());
    press();
    await userEvent.click(screen.getByRole('option', { name: '使用者' }));
    await vi.waitFor(() =>
      expect(adapter.calls).toContainEqual({ fn: 'visit', args: ['/admin/users'] }),
    );
  });

  it('closes on Escape without running anything', async () => {
    const run = vi.fn();
    const { adapter, ui } = renderShell({ commands: [{ key: 'sync', title: 'Sync', run }] });
    render(ui());
    press();
    await userEvent.type(input(), 'Sync');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(run).not.toHaveBeenCalled();
    expect(adapter.calls).toEqual([]);
  });

  it('ignores Enter and arrows that belong to an IME composition', () => {
    const run = vi.fn();
    render(renderShell({ commands: [{ key: 'sync', title: 'Sync', run }] }).ui());
    press();
    fireEvent.keyDown(input(), { key: 'ArrowDown', isComposing: true });
    expect(activeTitle()).toBe('儀表板');
    fireEvent.keyDown(input(), { key: 'Enter', isComposing: true });
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(run).not.toHaveBeenCalled();
  });

  it('does not open over a dialog that is already showing', () => {
    const adapter = createMemoryAdapter('/admin/users');
    render(
      <>
        {renderShell({}, adapter).ui()}
        <BrumeProvider adapter={adapter}>
          <Dialog open onOpenChange={() => {}} title="編輯">
            <input aria-label="名稱" />
          </Dialog>
        </BrumeProvider>
      </>,
    );
    press();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('lists extra commands and the page toolbar buttons, and replays a click on the real button', async () => {
    const run = vi.fn();
    const clicked = vi.fn();
    render(
      shell(
        <header>
          <button type="button" onClick={clicked}>
            匯出
          </button>
          <button type="button" disabled>
            停用中
          </button>
          <button type="submit">送出</button>
        </header>,
        { commands: [{ key: 'sync', title: 'Sync', run }] },
      ),
    );
    press();
    expect(titles()).toEqual(['儀表板', '使用者', '文章', '未知圖示', 'Sync', '匯出']);
    await userEvent.type(input(), '匯出{Enter}');
    await vi.waitFor(() => expect(clicked).toHaveBeenCalledTimes(1));
    press();
    await userEvent.type(input(), 'sync{Enter}');
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
  });

  it('a destructive toolbar action still asks its own confirmation', async () => {
    render(shell(<Danger />));
    press();
    await userEvent.type(input(), '清空{Enter}');
    const ask = await screen.findByRole('alertdialog', { name: '清空全部資料？' });
    expect(destroy).not.toHaveBeenCalled();
    await userEvent.click(within(ask).getByRole('button', { name: '取消' }));
    expect(destroy).not.toHaveBeenCalled();
    press();
    await userEvent.type(input(), '清空{Enter}');
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: '清空' }),
    );
    await vi.waitFor(() => expect(destroy).toHaveBeenCalledTimes(1));
  });

  it.each([
    ['en', 'Search pages and actions', 'No results'],
    ['zh-CN', '搜索页面与操作', '没有匹配项'],
  ] as const)('speaks %s from the catalog', async (locale, title, empty) => {
    render(shell(<p>內容</p>, {}, locale));
    press();
    expect(screen.getByRole('dialog', { name: title })).toBeTruthy();
    await userEvent.type(input(), 'zzz');
    expect(screen.getByRole('status').textContent).toBe(empty);
  });
});

describe('AppShell command button', () => {
  it('opens the palette from the header, names the shortcut and takes focus back on close', async () => {
    render(renderShell().ui());
    const button = screen.getByRole('button', { name: '搜尋頁面與操作' });
    expect(button.closest('header')).not.toBeNull();
    expect(button.getAttribute('title')).toMatch(/^搜尋頁面與操作（(⌘|Ctrl\+)K）$/);
    expect(button.getAttribute('aria-keyshortcuts')).toBe('Meta+K Control+K');
    await userEvent.click(button);
    expect(document.activeElement).toBe(input());
    // The header button itself is not offered as an action.
    expect(titles()).toEqual(['儀表板', '使用者', '文章', '未知圖示']);
    await userEvent.keyboard('{Escape}');
    await vi.waitFor(() => expect(document.activeElement).toBe(button));
  });

  it('is left out with commandButton={false}; the shortcut keeps working', () => {
    render(renderShell({ commandButton: false }).ui());
    expect(screen.queryByRole('button', { name: '搜尋頁面與操作' })).toBeNull();
    press();
    expect(screen.getByRole('dialog', { name: '搜尋頁面與操作' })).toBeTruthy();
  });
});
