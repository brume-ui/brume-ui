import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it } from 'vitest';
import { createMemoryAdapter } from '../memory-adapter';
import { BrumeProvider } from '../provider';
import { ConfirmHost, useConfirm } from './confirm';

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

type Opts = Parameters<ReturnType<typeof useConfirm>>[0];

function Harness({ opts, onResult }: { opts: Opts; onResult: (v: boolean) => void }) {
  const confirm = useConfirm();
  return (
    <button type="button" onClick={async () => onResult(await confirm(opts))}>
      開始
    </button>
  );
}

function setup(opts: Opts) {
  const results: boolean[] = [];
  render(
    <BrumeProvider adapter={createMemoryAdapter()}>
      <Harness opts={opts} onResult={(v) => results.push(v)} />
      <ConfirmHost />
    </BrumeProvider>,
  );
  return results;
}

function Two({ results }: { results: string[] }) {
  const confirm = useConfirm();
  return (
    <button
      type="button"
      onClick={() => {
        confirm({ title: '第一個', confirmLabel: '確認一' }).then((v) => results.push(`1:${v}`));
        confirm({
          title: '第二個',
          confirmLabel: '確認二',
          tone: 'danger',
          cancelLabel: '先不要',
        }).then((v) => results.push(`2:${v}`));
      }}
    >
      兩個
    </button>
  );
}

/** Moves focus to an input as soon as its confirm is answered. */
function Mover() {
  const confirm = useConfirm();
  return (
    <>
      <button
        type="button"
        onClick={async () => {
          await confirm({ title: '移動？', confirmLabel: '移動' });
          document.getElementById('target')?.focus();
        }}
      >
        開始
      </button>
      <input id="target" aria-label="目標" />
    </>
  );
}

describe('useConfirm', () => {
  it('resolves true on the confirm button', async () => {
    const user = userEvent.setup();
    const results = setup({ title: '刪除此項目？', confirmLabel: '刪除項目' });
    await user.click(screen.getByRole('button', { name: '開始' }));
    expect(screen.getByRole('alertdialog', { name: '刪除此項目？' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '刪除項目' }));
    expect(results).toEqual([true]);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('resolves false on the cancel button (default label from locale)', async () => {
    const user = userEvent.setup();
    const results = setup({ title: '刪除此項目？', confirmLabel: '刪除項目' });
    await user.click(screen.getByRole('button', { name: '開始' }));
    await user.click(screen.getByRole('button', { name: '取消' }));
    expect(results).toEqual([false]);
  });

  it('resolves false on Esc', async () => {
    const user = userEvent.setup();
    const results = setup({ title: '刪除此項目？', confirmLabel: '刪除項目' });
    await user.click(screen.getByRole('button', { name: '開始' }));
    await user.keyboard('{Escape}');
    expect(results).toEqual([false]);
  });

  it('danger tone: initial focus on cancel and confirm button is danger', async () => {
    const user = userEvent.setup();
    setup({ title: '刪除？', confirmLabel: '刪除項目', tone: 'danger', cancelLabel: '先不要' });
    await user.click(screen.getByRole('button', { name: '開始' }));
    const cancel = screen.getByRole('button', { name: '先不要' });
    expect(document.activeElement).toBe(cancel);
    expect(screen.getByRole('button', { name: '刪除項目' }).className).toContain('br:bg-danger');
    await user.click(cancel); // settle so the module-level queue stays clean
  });

  it('queued confirms: answering the first leaves the second to be answered on its own', async () => {
    const user = userEvent.setup();
    const results: string[] = [];
    render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <Two results={results} />
        <ConfirmHost />
      </BrumeProvider>,
    );
    await user.click(screen.getByRole('button', { name: '兩個' }));
    await user.click(screen.getByRole('button', { name: '確認一' }));
    expect(results).toEqual(['1:true']);
    expect(await screen.findByRole('alertdialog', { name: '第二個' })).toBeTruthy();
    // danger request queued behind a default one still starts on Cancel
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '先不要' }));
    await user.click(screen.getByRole('button', { name: '確認二' }));
    expect(results).toEqual(['1:true', '2:true']);
  });

  it('queued confirms: focus never leaves the second while it is open (the first closes behind it)', async () => {
    const user = userEvent.setup();
    const results: string[] = [];
    render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <Two results={results} />
        <ConfirmHost />
      </BrumeProvider>,
    );
    const opener = screen.getByRole('button', { name: '兩個' });
    await user.click(opener);
    // Focus leaving the second confirm for anything outside it (its trap may pull it straight
    // back, so watch the focusout, not where focus ends up).
    const outside: string[] = [];
    const watch = (e: FocusEvent) => {
      const second = screen.queryByRole('alertdialog', { name: '第二個' });
      const to = e.relatedTarget;
      if (second?.contains(e.target as Node) && to instanceof Node && !second.contains(to))
        outside.push(to.textContent ?? '');
    };
    document.addEventListener('focusout', watch, true);
    try {
      await user.click(screen.getByRole('button', { name: '確認一' }));
      const second = await screen.findByRole('alertdialog', { name: '第二個' });
      // Past the first request's deferred close auto-focus.
      await new Promise((r) => setTimeout(r, 20));
      expect(outside).toEqual([]);
      expect(document.activeElement).toBe(within(second).getByRole('button', { name: '先不要' }));
      await user.click(within(second).getByRole('button', { name: '先不要' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      // Once the last one closes, focus goes back to what asked.
      await waitFor(() => expect(document.activeElement).toBe(opener));
      expect(results).toEqual(['1:true', '2:false']);
    } finally {
      document.removeEventListener('focusout', watch, true);
    }
  });
  it.each([
    ['confirmed', '刪除'],
    ['cancelled', '取消'],
  ])('hands focus back to the element that asked once it is %s', async (_, button) => {
    const user = userEvent.setup();
    setup({ title: '確定刪除？', confirmLabel: '刪除' });
    const opener = screen.getByRole('button', { name: '開始' });
    await user.click(opener);
    await screen.findByRole('alertdialog');
    await user.click(screen.getByRole('button', { name: button }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('leaves focus alone when the caller moved it after the answer', async () => {
    const user = userEvent.setup();
    render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <Mover />
        <ConfirmHost />
      </BrumeProvider>,
    );
    await user.click(screen.getByRole('button', { name: '開始' }));
    await user.click(await screen.findByRole('button', { name: '移動' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await new Promise((r) => setTimeout(r, 20));
    expect(document.activeElement).toBe(screen.getByLabelText('目標'));
  });
});
