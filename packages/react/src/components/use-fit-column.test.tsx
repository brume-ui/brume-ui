import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFitColumn } from './use-fit-column';

/** Cells whose content reports the width in its data-w; the column width is shown in data-width. */
function Column({
  widths,
  onCell,
}: {
  widths: Record<string, number>;
  onCell?(id: string, ref: (el: HTMLElement | null) => void): void;
}) {
  const fit = useFitColumn(10);
  return (
    <div data-testid="col" data-width={fit.width}>
      {Object.entries(widths).map(([id, w]) => {
        const ref = fit.cell(id);
        onCell?.(id, ref);
        return (
          <div key={id} ref={ref}>
            <span data-w={w}>{id}</span>
          </div>
        );
      })}
    </div>
  );
}

describe('useFitColumn measures only when needed', () => {
  const originalRect = Element.prototype.getBoundingClientRect;
  let rects = 0;
  let notify: () => void = () => {};
  let observedCount = 0;
  beforeEach(() => {
    rects = 0;
    observedCount = 0;
    Element.prototype.getBoundingClientRect = function rect(this: Element) {
      rects++;
      const width = Number((this as HTMLElement).dataset?.w ?? 0);
      return {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        bottom: 20,
        right: width,
        width,
        height: 20,
      } as DOMRect;
    };
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          notify = cb;
        }
        observe() {
          observedCount++;
        }
        unobserve() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    Element.prototype.getBoundingClientRect = originalRect;
    vi.unstubAllGlobals();
  });
  const width = (c: HTMLElement) =>
    (c.querySelector('[data-testid="col"]') as HTMLElement).dataset.width;

  it('re-renders with the same cells read no layout; the observer and new rows do', () => {
    const { container, rerender } = render(<Column widths={{ a: 120, b: 90 }} />);
    expect(width(container)).toBe('10rem');
    expect(observedCount).toBe(2);
    const afterMount = rects;
    expect(afterMount).toBeGreaterThan(0);
    // Same cells, same content elements: nothing to measure.
    rerender(<Column widths={{ a: 120, b: 90 }} />);
    rerender(<Column widths={{ a: 120, b: 90 }} />);
    expect(rects).toBe(afterMount);
    // The content grew (the observer reports it): the column grows.
    (container.querySelector('[data-w="90"]') as HTMLElement).dataset.w = '300';
    act(() => notify());
    expect(width(container)).toBe('300px');
    // A new row is measured before paint, without waiting for the observer.
    rerender(<Column widths={{ a: 120, b: 300, c: 400 }} />);
    expect(width(container)).toBe('400px');
    // The widest row leaves: measured again.
    rerender(<Column widths={{ a: 120, b: 300 }} />);
    expect(width(container)).toBe('300px');
  });

  it('reads the root font size only when there is content to compare', () => {
    const style = vi.spyOn(window, 'getComputedStyle');
    render(<Column widths={{}} />);
    expect(style.mock.calls.filter(([el]) => el === document.documentElement)).toHaveLength(0);
    style.mockRestore();
  });

  it('drops the ref callbacks of rows that left', () => {
    const seen = new Map<string, Array<(el: HTMLElement | null) => void>>();
    const onCell = (id: string, ref: (el: HTMLElement | null) => void) =>
      seen.set(id, [...(seen.get(id) ?? []), ref]);
    const { rerender } = render(<Column widths={{ a: 120, b: 90 }} onCell={onCell} />);
    rerender(<Column widths={{ a: 120, b: 90 }} onCell={onCell} />);
    // Stable while the row stays.
    expect(new Set(seen.get('b')).size).toBe(1);
    rerender(<Column widths={{ a: 120 }} onCell={onCell} />);
    rerender(<Column widths={{ a: 120, b: 90 }} onCell={onCell} />);
    // b left and came back: its old callback was forgotten, so it got a new one.
    expect(new Set(seen.get('b')).size).toBe(2);
    expect(new Set(seen.get('a')).size).toBe(1);
  });
});
