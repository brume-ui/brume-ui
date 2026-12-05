import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter } from '../memory-adapter';
import { BrumeProvider } from '../provider';
import { ConfirmHost } from './confirm';
import { Dialog } from './dialog';

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

function Wrapped({
  dirty,
  onOpenChange,
  onSave,
  maximizable,
  size,
}: {
  dirty?: boolean;
  onOpenChange?: (o: boolean) => void;
  onSave?: () => void;
  maximizable?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [open, setOpen] = useState(false);
  return (
    <BrumeProvider adapter={createMemoryAdapter()}>
      <button type="button" onClick={() => setOpen(true)}>
        開啟
      </button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          onOpenChange?.(o);
          setOpen(o);
        }}
        title="編輯文章"
        description="修改內容"
        dirty={dirty}
        maximizable={maximizable}
        size={size}
        footer={
          <button type="submit" onClick={onSave}>
            儲存文章
          </button>
        }
      >
        <input aria-label="標題" />
      </Dialog>
      <ConfirmHost />
    </BrumeProvider>
  );
}

/** A loading stand-in dialog, then (`loaded`) the loaded one: two Dialog instances. */
function Swap({ loaded, onBlur }: { loaded: boolean; onBlur(): void }) {
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <BrumeProvider adapter={createMemoryAdapter()}>
      <button ref={opener} type="button">
        新增
      </button>
      {loaded ? (
        <Dialog key="form" open onOpenChange={() => {}} title="新增訂單" restoreFocusRef={opener}>
          <input aria-label="客戶" onBlur={onBlur} />
        </Dialog>
      ) : (
        <Dialog
          key="loading"
          open
          onOpenChange={() => {}}
          title="新增訂單"
          restoreFocusRef={opener}
        >
          <p>載入中</p>
        </Dialog>
      )}
    </BrumeProvider>
  );
}

/** A Dialog beside a confirm that is fading out (data-state=closed) after its answer. */
function FadingConfirmHost() {
  const [open, setOpen] = useState(false);
  return (
    <BrumeProvider adapter={createMemoryAdapter()}>
      <button type="button" onClick={() => setOpen(true)}>
        開啟
      </button>
      <div role="alertdialog" aria-label="放棄？" data-state="closed">
        <button type="button">放棄變更</button>
      </div>
      <Dialog open={open} onOpenChange={setOpen} title="編輯文章">
        <input aria-label="標題" />
      </Dialog>
    </BrumeProvider>
  );
}

/** A Dialog beside another dialog that is open. */
function OpenNeighbourHost() {
  const [open, setOpen] = useState(false);
  return (
    <BrumeProvider adapter={createMemoryAdapter()}>
      <button type="button" onClick={() => setOpen(true)}>
        開啟
      </button>
      <div role="dialog" aria-label="下一個" data-state="open">
        <input aria-label="下一個欄位" />
      </div>
      <Dialog open={open} onOpenChange={setOpen} title="編輯文章">
        <input aria-label="標題" />
      </Dialog>
    </BrumeProvider>
  );
}

describe('Dialog', () => {
  it('moves focus inside, is modal, and restores focus to the trigger', async () => {
    const user = userEvent.setup();
    render(<Wrapped />);
    const trigger = screen.getByRole('button', { name: '開啟' });
    await user.click(trigger);
    const dialog = screen.getByRole('dialog', { name: '編輯文章' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it('applies size widths and rounded dialog radius', async () => {
    const user = userEvent.setup();
    render(<Wrapped size="lg" />);
    await user.click(screen.getByRole('button', { name: '開啟' }));
    const cls = screen.getByRole('dialog').className;
    expect(cls).toContain('br:w-[880px]');
    expect(cls).toContain('br:rounded-dialog');
    expect(cls).toContain('br:shadow-overlay');
  });

  it('maximizes via the IconButton', async () => {
    const user = userEvent.setup();
    render(<Wrapped maximizable />);
    await user.click(screen.getByRole('button', { name: '開啟' }));
    await user.click(screen.getByRole('button', { name: '放大' }));
    expect(screen.getByRole('dialog').className).toContain('br:w-[calc(100vw-48px)]');
    expect(screen.getByRole('button', { name: '還原大小' })).toBeTruthy();
  });

  it('closes immediately when not dirty', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Wrapped onOpenChange={onOpenChange} />);
    await user.click(screen.getByRole('button', { name: '開啟' }));
    await user.click(screen.getByRole('button', { name: '關閉' }));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('dirty: Esc asks first; cancel keeps it open, discard closes', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Wrapped dirty onOpenChange={onOpenChange} />);
    await user.click(screen.getByRole('button', { name: '開啟' }));
    onOpenChange.mockClear();

    await user.keyboard('{Escape}');
    expect(await screen.findByRole('alertdialog', { name: '放棄未儲存的變更？' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '取消' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('dialog', { name: '編輯文章' })).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalled();

    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: '放棄變更' }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it('closed from its discard confirm, focus returns to the opener even while the confirm is still fading out', async () => {
    // In a browser the confirm plays its exit animation, so when this dialog's close auto-focus
    // runs, focus still sits on 放棄變更 inside the closing confirm (role=alertdialog,
    // data-state=closed), outside this dialog. That focus is about to vanish: it is lost, and the
    // confirm cannot hand it back either (its opener was inside this dialog).
    const user = userEvent.setup();
    render(<FadingConfirmHost />);
    const opener = screen.getByRole('button', { name: '開啟' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: '編輯文章' });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    // The confirm's button had focus when the dialog was told to close.
    const discard = screen.getByRole('button', { name: '放棄變更', hidden: true });
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    discard.focus();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('closing while focus sits in another open dialog leaves it there', async () => {
    const user = userEvent.setup();
    render(<OpenNeighbourHost />);
    await user.click(screen.getByRole('button', { name: '開啟' }));
    const dialog = screen.getByRole('dialog', { name: '編輯文章' });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    const next = screen.getByRole('textbox', { name: '下一個欄位', hidden: true });
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    next.focus();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '編輯文章' })).toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.activeElement).toBe(next);
  });

  it('dirty: the close button also asks first', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Wrapped dirty onOpenChange={onOpenChange} />);
    await user.click(screen.getByRole('button', { name: '開啟' }));
    onOpenChange.mockClear();
    await user.click(screen.getByRole('button', { name: '關閉' }));
    expect(await screen.findByRole('alertdialog')).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '取消' })); // settle the pending confirm
  });

  it('Ctrl+Enter and Cmd+Enter click the primary footer button', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<Wrapped onSave={onSave} />);
    await user.click(screen.getByRole('button', { name: '開啟' }));
    await user.click(screen.getByLabelText('標題'));
    await user.keyboard('{Meta>}{Enter}{/Meta}');
    expect(onSave).toHaveBeenCalledTimes(1);
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it('hidden inputs do not break initial focus', async () => {
    const user = userEvent.setup();
    render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <button type="button">外面</button>
        <Dialog open onOpenChange={() => {}} title="表單">
          <input type="hidden" name="_token" />
          <input aria-label="名稱" />
        </Dialog>
      </BrumeProvider>,
    );
    await waitFor(() =>
      expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true),
    );
    expect(document.activeElement).toBe(screen.getByLabelText('名稱'));
    void user;
  });

  it('a dialog with no focusable body focuses the container and closes on first Esc', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <Dialog open onOpenChange={onOpenChange} title="說明">
          <p>只有文字</p>
        </Dialog>
      </BrumeProvider>,
    );
    const dialog = screen.getByRole('dialog');
    await waitFor(() => expect(document.activeElement).toBe(dialog));
    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('a stand-in replaced by the loaded dialog never pulls focus out of it (no blur on the first field)', async () => {
    // A loading dialog is swapped for the loaded one (a new instance). The stand-in's close
    // auto-focus runs a tick later, after the new dialog has focused its first field: it must not
    // hand focus back to the opener, or the field blurs (and blur validation fires) untouched.
    const onBlur = vi.fn();
    const { rerender } = render(<Swap loaded={false} onBlur={onBlur} />);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('dialog')));
    const moves: string[] = [];
    const log = (e: FocusEvent) =>
      moves.push(
        `${e.type} ${(e.target as HTMLElement).getAttribute('aria-label') ?? (e.target as HTMLElement).tagName}`,
      );
    document.addEventListener('focusin', log, true);
    document.addEventListener('focusout', log, true);
    try {
      rerender(<Swap loaded onBlur={onBlur} />);
      const field = screen.getByLabelText('客戶');
      await waitFor(() => expect(document.activeElement).toBe(field));
      // Let the stand-in's deferred close auto-focus run.
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(document.activeElement).toBe(field);
      expect(onBlur).not.toHaveBeenCalled();
      expect(moves.filter((m) => m.startsWith('focusin'))).toEqual(['focusin 客戶']);
    } finally {
      document.removeEventListener('focusin', log, true);
      document.removeEventListener('focusout', log, true);
    }
  });
});

describe('Dialog dismiss controls', () => {
  it('pressing close or a footer control marked data-dialog-dismiss keeps focus where it was; the click still closes', async () => {
    const user = userEvent.setup();
    for (const name of ['關閉', '放棄']) {
      const onOpenChange = vi.fn();
      const { unmount } = render(
        <BrumeProvider adapter={createMemoryAdapter()}>
          <Dialog
            open
            onOpenChange={onOpenChange}
            title="編輯"
            footer={
              <button type="button" data-dialog-dismiss="" onClick={() => onOpenChange(false)}>
                放棄
              </button>
            }
          >
            <input aria-label="名稱" />
          </Dialog>
        </BrumeProvider>,
      );
      const field = screen.getByLabelText('名稱');
      await waitFor(() => expect(document.activeElement).toBe(field));
      const onBlur = vi.fn();
      field.addEventListener('blur', onBlur);
      const control =
        name === '關閉'
          ? screen.getByRole('button', { name: '關閉' })
          : screen.getByRole('button', { name: '放棄' });
      // The press itself does not move focus (no blur, so no blur validation and no layout shift).
      expect(fireEvent.mouseDown(control)).toBe(false);
      await user.click(control);
      expect(onBlur).not.toHaveBeenCalled();
      expect(onOpenChange).toHaveBeenCalledWith(false);
      unmount();
    }
  });

  it('other footer controls take focus on press as usual', async () => {
    render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <Dialog
          open
          onOpenChange={() => {}}
          title="編輯"
          footer={<button type="button">儲存</button>}
        >
          <input aria-label="名稱" />
        </Dialog>
      </BrumeProvider>,
    );
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('名稱')));
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: '儲存' }))).toBe(true);
  });
});
