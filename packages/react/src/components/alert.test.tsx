import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter } from '../memory-adapter';
import { BrumeProvider } from '../provider';
import { Alert } from './alert';

describe('Alert', () => {
  it('is an alert by default, with an optional bold title', () => {
    render(
      <Alert tone="danger" title="版本不相容">
        <p>請更新前端套件。</p>
      </Alert>,
    );
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('版本不相容請更新前端套件。');
    expect(screen.getByText('版本不相容').className).toContain('br:font-medium');
  });

  it('can be a polite status, take an id and receive focus', () => {
    render(
      <Alert tone="info" role="status" id="summary" tabIndex={-1}>
        已儲存
      </Alert>,
    );
    const status = screen.getByRole('status');
    expect(status.id).toBe('summary');
    expect(status.tabIndex).toBe(-1);
  });

  it('maps each tone to its token colours', () => {
    const { rerender } = render(<Alert tone="danger">x</Alert>);
    const box = () => screen.getByRole('alert');
    for (const tone of ['danger', 'warning', 'info', 'success'] as const) {
      rerender(<Alert tone={tone}>x</Alert>);
      expect(box().getAttribute('data-tone')).toBe(tone);
      expect(box().className).toContain(
        tone === 'danger' ? 'br:bg-danger-tint' : `br:border-${tone}`,
      );
      expect(box().className).toContain(tone === 'danger' ? 'br:text-text' : `br:text-${tone}`);
    }
  });
});

describe('Alert dismiss and extra tones', () => {
  it('dismissible shows a close button; clicking hides the alert and calls onDismiss', () => {
    const onDismiss = vi.fn();
    render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <Alert tone="warning" dismissible onDismiss={onDismiss}>
          庫存偏低
        </Alert>
      </BrumeProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: '關閉' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('dismissing moves focus to the next focusable element, or the previous one, never the body', () => {
    render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <button type="button">before</button>
        <Alert tone="warning" dismissible>
          first
        </Alert>
        <button type="button" disabled>
          disabled
        </button>
        <a href="/next">next</a>
        <Alert tone="info" dismissible>
          last
        </Alert>
      </BrumeProvider>,
    );
    const [first, last] = screen.getAllByRole('button', { name: '關閉' });
    first?.focus();
    fireEvent.click(first as HTMLElement);
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'next' }));
    last?.focus();
    fireEvent.click(last as HTMLElement);
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'next' }));
    expect(screen.queryAllByRole('alert')).toHaveLength(0);
  });

  it('has no close button unless dismissible', () => {
    render(<Alert tone="info">x</Alert>);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('accepts neutral and accent tones', () => {
    render(
      <>
        <Alert tone="neutral">a</Alert>
        <Alert tone="accent">b</Alert>
      </>,
    );
    expect(screen.getAllByRole('alert').map((n) => n.getAttribute('data-tone'))).toEqual([
      'neutral',
      'accent',
    ]);
  });
});
