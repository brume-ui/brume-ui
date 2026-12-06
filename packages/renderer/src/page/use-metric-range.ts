import { type BrumeAdapter, failureMessage, toast, useBrume } from '@brume-ui/brume-react';
import {
  METRIC_HEADER,
  type MetricNode,
  type MetricResponse,
  metricRangeUrl,
  readMetricRange,
  SCHEMA_VERSION,
  validateMetricResponse,
} from '@brume-ui/brume-schema';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { PageUrlContext } from './page-url';

export interface MetricRangeState {
  /** The card to draw; while a switch is in flight its `range` is already the one asked for. */
  node: MetricNode;
  /** A switch is in flight. */
  busy: boolean;
  select(range: string): void;
}

interface Shown {
  /** The node the page envelope gave; a new one (the page reloaded) replaces what is shown. */
  base: MetricNode;
  /** What is shown: `base`, or the answer of the last successful switch. */
  node: MetricNode;
}

/**
 * What each card showed, per adapter and per page path + key, so a card that unmounts and mounts
 * again on the same page (a Grid tab is remounted on every visit) keeps its switched range.
 */
const memory = new WeakMap<object, Map<string, Shown>>();

const slotOf = (adapter: BrumeAdapter, key: string) =>
  `${adapter.currentUrl().split(/[?#]/)[0]}\u0000${key}`;

const withoutHash = (url: string) => url.split('#')[0] ?? url;

/** Whether `body` is the switched card: same key, kind and asked range, with data. */
function answers(body: unknown, asked: MetricNode, range: string): body is MetricResponse {
  if (!validateMetricResponse(body).ok) return false;
  const { schemaVersion, node } = body as MetricResponse;
  return (
    schemaVersion.split('.')[0] === SCHEMA_VERSION.split('.')[0] &&
    node.key === asked.key &&
    node.kind === asked.kind &&
    node.ranges !== undefined &&
    node.range === range &&
    node.error !== true
  );
}

/**
 * The range switch of one metric card (spec §6.2–6.4). `select` asks the page's own URL with
 * `metric[<key>]=<range>` and `X-Brume-Metric: <key>`; the selector shows the choice at once and
 * the card is busy. On success the card is swapped and the address replaced through
 * `adapter.replaceUrl` (never `history`: an adapter without it leaves the address alone). The
 * last switch wins: an earlier one is aborted and its answer ignored. Any failure (a non-2xx,
 * a network error or timeout, a body that is not this card at this range) puts the previous range
 * and data back and shows a toast; the address is untouched.
 */
export function useMetricRange(node: MetricNode): MetricRangeState {
  const { adapter, t, requestTimeoutMs } = useBrume();
  const toPageUrl = useContext(PageUrlContext);
  const slot = slotOf(adapter, node.key);
  const [shown, setShown] = useState<Shown>(() => {
    const kept = memory.get(adapter)?.get(slot);
    return kept?.base === node ? kept : { base: node, node };
  });
  const [pending, setPending] = useState<string | null>(null);

  // A reloaded envelope (a Grid visit, a save) brings a new node: it is the truth now.
  let current = shown;
  if (shown.base !== node) {
    current = { base: node, node };
    setShown(current);
  }

  useEffect(() => {
    let slots = memory.get(adapter);
    if (!slots) {
      slots = new Map();
      memory.set(adapter, slots);
    }
    slots.set(slot, current);
  }, [adapter, slot, current]);

  const latest = useRef({ current, pending, toPageUrl, t, requestTimeoutMs });
  latest.current = { current, pending, toPageUrl, t, requestTimeoutMs };
  /** `byUser`: a pick from the selector, as opposed to a catch-up switch (below). */
  const inflight = useRef<{
    controller: AbortController;
    timer: ReturnType<typeof setTimeout>;
    byUser: boolean;
  }>(null);
  /** A catch-up was skipped for a pick in flight; owed if that pick fails. */
  const owed = useRef(false);
  const cancel = useCallback(() => {
    if (!inflight.current) return;
    clearTimeout(inflight.current.timer);
    inflight.current.controller.abort();
    inflight.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);

  // Reached through a ref: a failed pick may owe the catch-up, which is itself a switch.
  const catchUpRef = useRef<() => void>(() => {});

  const switchTo = useCallback(
    (range: string, byUser: boolean) => {
      const {
        current: from,
        pending: asked,
        toPageUrl: map,
        t: tr,
        requestTimeoutMs: ms,
      } = latest.current;
      if (range === (asked ?? from.node.range)) return;
      const { key } = from.node;
      // The declared default stays out of the address (a ranged node always has one).
      const defaultRange = from.node.defaultRange ?? null;
      const wasInflight = inflight.current !== null;
      cancel();
      if (range === from.node.range) {
        // Back to what is shown while a switch was in flight: nothing to ask. A catch-up in
        // flight may already have the address naming its range: make it name the card's again.
        setPending(null);
        latest.current.pending = null;
        if (byUser) owed.current = false;
        if (wasInflight) {
          const next = metricRangeUrl(adapter.currentUrl(), key, range, defaultRange);
          if (next !== adapter.currentUrl()) adapter.replaceUrl?.(next);
        }
        return;
      }
      const controller = new AbortController();
      const stale = () => controller.signal.aborted;
      const fail = (message: string) => {
        if (stale()) return;
        inflight.current = null;
        setPending(null);
        latest.current.pending = null;
        toast.error(message, { id: `metric-${key}` });
        if (byUser && owed.current) {
          owed.current = false;
          catchUpRef.current();
        }
      };
      // `fail` before `abort`: once aborted the request counts as stale and is dropped.
      const timer = setTimeout(() => {
        fail(tr('http.timeout'));
        controller.abort();
      }, ms);
      inflight.current = { controller, timer, byUser };
      setPending(range);
      latest.current.pending = range;
      adapter
        .request<unknown>({
          method: 'get',
          url: withoutHash(map(metricRangeUrl(adapter.currentUrl(), key, range, defaultRange))),
          signal: controller.signal,
          headers: { [METRIC_HEADER]: key },
        })
        .then((res) => {
          clearTimeout(timer);
          if (stale()) return;
          if (res.status < 200 || res.status >= 300) return fail(failureMessage(res, tr));
          if (!answers(res.data, from.node, range)) return fail(failureMessage(res, tr));
          inflight.current = null;
          if (byUser) owed.current = false;
          setShown((prev) => ({ ...prev, node: (res.data as MetricResponse).node }));
          setPending(null);
          latest.current.pending = null;
          // Built from the address as it is now: a tab switched meanwhile keeps its hash. A
          // catch-up switch (below) finds the address already saying so: nothing to replace.
          const next = metricRangeUrl(adapter.currentUrl(), key, range, defaultRange);
          if (next !== adapter.currentUrl()) adapter.replaceUrl?.(next);
        })
        .catch(() => {
          clearTimeout(timer);
          fail(tr('http.networkError'));
        });
    },
    [adapter, cancel],
  );

  const select = useCallback((range: string) => switchTo(range, true), [switchTo]);

  // A node can disagree with the address it is shown at: Inertia restores a history entry (Back)
  // with the props of its first load, while `replaceUrl` already rewrote its address. When a node
  // arrives, the range the address names (or the default when it names none) wins, if the card
  // offers it: the same switch as a pick, so a failure puts the node's range back with a toast.
  // A pick in flight wins over it (the address does not carry the pick until it lands); should
  // the pick fail, the catch-up runs then. Only on a new node, and a switch asks nothing when
  // the range is already shown: no loop.
  const catchUp = useCallback(() => {
    const { base } = latest.current.current;
    if (!base.ranges) return;
    const wanted = readMetricRange(adapter.currentUrl(), base.key) ?? base.defaultRange;
    if (wanted === undefined || !base.ranges.some((r) => r.value === wanted)) return;
    switchTo(wanted, false);
  }, [adapter, switchTo]);
  catchUpRef.current = catchUp;

  useEffect(() => {
    if (!node.ranges) return;
    if (inflight.current?.byUser) {
      owed.current = true;
      return;
    }
    catchUp();
  }, [node, catchUp]);

  return {
    node: pending === null ? current.node : { ...current.node, range: pending },
    busy: pending !== null,
    select,
  };
}
