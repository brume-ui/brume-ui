import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter } from '../memory-adapter';
import { BrumeProvider } from '../provider';
import { CodeBlock } from './code-block';

function wrap(node: React.ReactNode) {
  return render(<BrumeProvider adapter={createMemoryAdapter()}>{node}</BrumeProvider>);
}

afterEach(() => vi.useRealTimers());

describe('CodeBlock', () => {
  it('shows the code verbatim with an optional language label and line numbers', () => {
    const { container } = wrap(<CodeBlock code={'a <b>\nc'} language="php" lineNumbers />);
    expect(container.querySelector('code')?.textContent).toBe('a <b>\nc');
    expect(screen.getByText('php')).toBeTruthy();
    const gutter = container.querySelector('[data-gutter]');
    expect(gutter?.getAttribute('aria-hidden')).toBe('true');
    expect(gutter?.textContent).toBe('1\n2');
  });

  it('a trailing newline draws no extra line number', () => {
    const { container } = wrap(<CodeBlock code={'a\nb\n'} lineNumbers />);
    expect(container.querySelector('[data-gutter]')?.textContent).toBe('1\n2');
    expect(container.querySelector('code')?.textContent).toBe('a\nb\n');
  });

  it('is a named group, not a landmark, so several blocks on a page stay distinguishable', () => {
    wrap(
      <>
        <CodeBlock code="a" />
        <CodeBlock code="b" />
      </>,
    );
    expect(screen.queryAllByRole('region')).toHaveLength(0);
    expect(screen.getAllByRole('group', { name: '程式碼' })).toHaveLength(2);
  });

  it('has no gutter without lineNumbers, and the scroll box is focusable', () => {
    const { container } = wrap(<CodeBlock code="x" />);
    expect(container.querySelector('[data-gutter]')).toBeNull();
    expect(container.querySelector('pre')?.tabIndex).toBe(0);
  });

  it('copies and announces 「已複製」 in a live region, then resets', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    wrap(<CodeBlock code="echo 1" />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '複製' }));
    });
    expect(writeText).toHaveBeenCalledWith('echo 1');
    expect(screen.getByRole('status').textContent).toBe('已複製');
    await act(async () => {
      vi.advanceTimersByTime(2500);
    });
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('shows a notice when the clipboard refuses', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    wrap(<CodeBlock code="x" />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '複製' }));
    });
    expect(screen.getByRole('status').textContent).toContain('無法複製');
  });

  it('shows a notice when there is no clipboard API', async () => {
    vi.stubGlobal('navigator', {});
    wrap(<CodeBlock code="x" />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '複製' }));
    });
    expect(screen.getByRole('status').textContent).toContain('無法複製');
  });
});
