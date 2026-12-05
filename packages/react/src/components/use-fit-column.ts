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
 *
 * Measuring reads layout, so it happens only when something may have changed it: before paint when
 * cells come or go (rows changed) or a cell's content elements are replaced, and whenever a
 * ResizeObserver on that content reports a new size (fonts loading, a hidden tab shown, a label
 * changing). Without ResizeObserver every commit measures, as nothing else would notice.
 */
export function useFitColumn(declaredRem: number): {
  width: string;
  cell(id: string): (el: HTMLElement | null) => void;
} {
  const cells = useRef(new Map<string, HTMLElement>());
  const refs = useRef(new Map<string, (el: HTMLElement | null) => void>());
  const [needed, setNeeded] = useState(0);
  // Set when the cells or their content elements changed since the last measurement.
  const dirty = useRef(true);

  const cell = useCallback((id: string) => {
    let ref = refs.current.get(id);
    if (!ref) {
      let attached: HTMLElement | null = null;
      ref = (el: HTMLElement | null) => {
        if (el) {
          attached = el;
          cells.current.set(id, el);
        } else {
          // A remounted row may already have put its new cell here.
          if (cells.current.get(id) === attached) cells.current.delete(id);
          attached = null;
        }
        dirty.current = true;
      };
      refs.current.set(id, ref);
    }
    return ref;
  }, []);

  const measure = useCallback(() => {
    dirty.current = false;
    let widest = 0;
    for (const [id, el] of cells.current) {
      if (!el.isConnected) {
        cells.current.delete(id);
        continue;
      }
      widest = Math.max(widest, contentWidth(el));
    }
    // Sub-pixel rounding is not overflow: only clearly wider content grows the column. The root
    // font size is read only when there is content to compare with it.
    const next = widest > 0 && widest > declaredRem * remPx() + 0.5 ? Math.ceil(widest) : 0;
    setNeeded((prev) => (prev === next ? prev : next));
  }, [declaredRem]);
  const latestMeasure = useRef(measure);
  const measuredRem = useRef(declaredRem);

  const observer = useRef<ResizeObserver | null>(null);
  const observed = useRef(new Set<Element>());
  useLayoutEffect(() => {
    latestMeasure.current = measure;
    if (measuredRem.current !== declaredRem) {
      measuredRem.current = declaredRem;
      dirty.current = true;
    }
    // Rows that left take their ref callbacks with them.
    for (const id of refs.current.keys()) if (!cells.current.has(id)) refs.current.delete(id);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = observer.current ?? new ResizeObserver(() => latestMeasure.current());
      observer.current = ro;
      // Watch every cell's content elements (walking children reads no layout).
      const now = new Set<Element>();
      for (const el of cells.current.values()) {
        for (const child of Array.from(el.children)) now.add(child);
      }
      // (Test doubles of ResizeObserver may lack unobserve.)
      for (const child of observed.current) {
        if (now.has(child)) continue;
        dirty.current = true;
        if (typeof ro.unobserve === 'function') ro.unobserve(child);
      }
      for (const child of now) {
        if (observed.current.has(child)) continue;
        dirty.current = true;
        ro.observe(child);
      }
      observed.current = now;
    }
    // Before paint, so a new row never shows the old width for a frame.
    if (dirty.current || !ro) measure();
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
