import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Root font size in px (the width a `rem` resolves to); 16 when it cannot be read. */
function remPx(): number {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return 16;
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

/** The width a cell's content needs: its child boxes side by side, plus the cell's own padding. */
function contentWidth(cell: HTMLElement): number {
  let start = Number.POSITIVE_INFINITY;
  let end = Number.NEGATIVE_INFINITY;
  for (const child of Array.from(cell.children)) {
    const box = child.getBoundingClientRect();
    if (box.width === 0 && box.height === 0) continue;
    start = Math.min(start, box.left);
    end = Math.max(end, box.right);
  }
  if (!(end > start)) return 0;
  const style = getComputedStyle(cell);
  const padding =
    (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
  return end - start + padding;
}

/**
 * A column that keeps its declared `rem` width while its cells' content fits, and grows to the
 * widest content (whole px) when it does not. `cell(id)` is the ref callback for each body cell.
 * The content is measured on the cells' children, so it should shrink to fit (inline-flex, inline
 * or inline-block); nothing is measured without a layout (all boxes empty: the declared width).
 */
export function useFitColumn(declaredRem: number): {
  width: string;
  cell(id: string): (el: HTMLElement | null) => void;
} {
  const cells = useRef(new Map<string, HTMLElement>());
  const refs = useRef(new Map<string, (el: HTMLElement | null) => void>());
  const [needed, setNeeded] = useState(0);

  const cell = useCallback((id: string) => {
    let ref = refs.current.get(id);
    if (!ref) {
      ref = (el: HTMLElement | null) => {
        if (el) cells.current.set(id, el);
        else cells.current.delete(id);
      };
      refs.current.set(id, ref);
    }
    return ref;
  }, []);

  const measure = useCallback(() => {
    let widest = 0;
    for (const [id, el] of cells.current) {
      if (!el.isConnected) {
        cells.current.delete(id);
        continue;
      }
      widest = Math.max(widest, contentWidth(el));
    }
    // Sub-pixel rounding is not overflow: only clearly wider content grows the column.
    const next = widest > declaredRem * remPx() + 0.5 ? Math.ceil(widest) : 0;
    setNeeded((prev) => (prev === next ? prev : next));
  }, [declaredRem]);

  // Every render may have changed the content: measure before paint.
  useLayoutEffect(() => {
    measure();
  });

  // Later size changes of the content (fonts loading, a hidden tab shown) re-measure too.
  const observer = useRef<ResizeObserver | null>(null);
  const observed = useRef(new Set<Element>());
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const ro = observer.current ?? new ResizeObserver(() => measure());
    observer.current = ro;
    const now = new Set<Element>();
    for (const el of cells.current.values()) {
      for (const child of Array.from(el.children)) now.add(child);
    }
    // (Test doubles of ResizeObserver may lack unobserve.)
    if (typeof ro.unobserve === 'function') {
      for (const child of observed.current) if (!now.has(child)) ro.unobserve(child);
    }
    for (const child of now) if (!observed.current.has(child)) ro.observe(child);
    observed.current = now;
  });
  useEffect(
    () => () => {
      observer.current?.disconnect();
      observer.current = null;
      observed.current = new Set();
    },
    [],
  );

  return { width: needed > 0 ? `${needed}px` : `${declaredRem}rem`, cell };
}
