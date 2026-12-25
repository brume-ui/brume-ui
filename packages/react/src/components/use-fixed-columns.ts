import {
  type CSSProperties,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

/** The `sm` breakpoint: below it fixed columns are off (the actions column stays, narrower). */
const WIDE_QUERY = '(min-width: 640px)';

export function subscribeWide(onChange: () => void): () => void {
  if (typeof matchMedia !== 'function') return () => {};
  const mq = matchMedia(WIDE_QUERY);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}
/** Without matchMedia (tests, server) the viewport counts as wide. */
export const isWide = () => typeof matchMedia !== 'function' || matchMedia(WIDE_QUERY).matches;

export interface FixedColumnsInput {
  scrollRef: RefObject<HTMLElement | null>;
  /** Ids of the cells that stick to the left, left to right (handle and checkbox included). */
  left: string[];
  /** Ids of the data cells that stick to the right, left to right (the actions column excluded). */
  right: string[];
  /** Id of the always-sticky actions column, when there is one: right offsets start after it. */
  actions?: string;
}

export interface FixedColumns {
  /** Whether the fixed columns stick right now (wide viewport, measured, under half the width, clear of the actions column). */
  active: boolean;
  /** Ref callback for the header cell `id` (its width is what gets measured). */
  measure(id: string): (el: HTMLElement | null) => void;
  /** Inline offset for a cell of column `id`; undefined when it does not stick. */
  offset(id: string): CSSProperties | undefined;
  /** The left-fixed cell on the scrolling edge (it carries the hairline and fade). */
  innerLeft: string | undefined;
  /** The right-fixed cell on the scrolling edge (it carries the hairline and fade). */
  innerRight: string | undefined;
}

interface Measured {
  key: string;
  widths: number[];
  container: number;
}

/**
 * Sticky offsets for fixed columns. Widths are measured on the header cells (and re-measured by a
 * ResizeObserver), so no column needs a declared width; offsets are cumulative from the table's
 * edge. Fixed columns turn off below 640px, while together (handle and checkbox included, the
 * actions column not) they are wider than half of the scroller's visible width, and while they
 * and the actions column together are wider than the visible width.
 */
export function useFixedColumns({
  scrollRef,
  left,
  right,
  actions,
}: FixedColumnsInput): FixedColumns {
  const wide = useSyncExternalStore(subscribeWide, isWide, () => true);
  // The actions column is measured too: right offsets start after it, and the fixed columns only
  // stick while they leave it room.
  const ids = [...left, ...right, ...(actions && left.length + right.length > 0 ? [actions] : [])];
  const key = JSON.stringify(ids);
  const any = left.length + right.length > 0;
  const cells = useRef(new Map<string, HTMLElement>());
  const refs = useRef(new Map<string, (el: HTMLElement | null) => void>());
  const [measured, setMeasured] = useState<Measured | null>(null);

  const measure = useCallback((id: string) => {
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

  // Re-subscribed whenever the measured cells change: other ids, or the same ids on new elements
  // (a header that switches between one and two rows remounts its cells).
  const subscription = useRef<{
    key: string;
    scroller: HTMLElement;
    elements: Array<HTMLElement | undefined>;
    observer: ResizeObserver | null;
  } | null>(null);
  useLayoutEffect(() => {
    // A table without fixed columns has nothing to read (and nothing to unsubscribe).
    if (!any && !subscription.current) return;
    const scroller = scrollRef.current;
    const list = JSON.parse(key) as string[];
    const elements = list.map((id) => cells.current.get(id));
    const prev = subscription.current;
    const wanted = any && wide && scroller !== null;
    if (
      wanted &&
      prev &&
      prev.key === key &&
      prev.scroller === scroller &&
      prev.elements.every((el, i) => el === elements[i])
    ) {
      return;
    }
    prev?.observer?.disconnect();
    subscription.current = null;
    if (!wanted) return;
    const read = () => {
      const widths = elements.map((el) => el?.getBoundingClientRect().width ?? 0);
      const container = scroller.clientWidth;
      setMeasured((m) =>
        m && m.key === key && m.container === container && m.widths.every((w, i) => w === widths[i])
          ? m
          : { key, widths, container },
      );
    };
    read();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read);
    if (observer) {
      observer.observe(scroller);
      for (const el of elements) if (el) observer.observe(el);
    }
    subscription.current = { key, scroller, elements, observer };
  });
  useEffect(
    () => () => {
      subscription.current?.observer?.disconnect();
      subscription.current = null;
    },
    [],
  );

  const current = measured && measured.key === key ? measured : null;
  const widthOf = (id: string) => current?.widths[ids.indexOf(id)] ?? 0;
  const fixedTotal = [...left, ...right].reduce((sum, id) => sum + widthOf(id), 0);
  const actionsWidth = actions ? widthOf(actions) : 0;
  // Off when the fixed columns take more than half the visible width, or when, with the actions
  // column, they would not fit side by side (the left side would paint over the actions column).
  const active =
    any &&
    wide &&
    current !== null &&
    current.container > 0 &&
    fixedTotal <= current.container / 2 &&
    fixedTotal + actionsWidth <= current.container;

  const offsets = new Map<string, CSSProperties>();
  if (active) {
    let x = 0;
    for (const id of left) {
      offsets.set(id, { left: `${x}px` });
      x += widthOf(id);
    }
    x = actions ? widthOf(actions) : 0;
    for (const id of [...right].reverse()) {
      offsets.set(id, { right: `${x}px` });
      x += widthOf(id);
    }
  }
  return {
    active,
    measure,
    offset: (id) => offsets.get(id),
    innerLeft: active ? left[left.length - 1] : undefined,
    innerRight: active ? right[0] : undefined,
  };
}
