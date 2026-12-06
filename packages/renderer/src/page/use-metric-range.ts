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
  /** The card's default range, left out of the address; null when it cannot be known. */
  defaultRange: string | null;
}

/**
 * What each card showed, per adapter and per page path + key, so a card that unmounts and mounts
 * again on the same page (a Grid tab is remounted on every visit) keeps its switched range, and a
 * reloaded envelope keeps the default learnt on first load.
 */
const memory = new WeakMap<object, Map<string, Shown>>();

const slotOf = (adapter: BrumeAdapter, key: string) =>
  `${adapter.currentUrl().split(/[?#]/)[0]}\u0000${key}`;

/**
 * The default is the first-load range when the address asked none (or asked one the server
 * refused). An address that names the shown range hides the default: then every range is written.
 */
function learnDefault(node: MetricNode, url: string): string | null {
  if (!node.ranges || node.range === undefined) return null;
  const asked = readMetricRange(url, node.key);
  return asked === null || asked !== node.range ? node.range : null;
}

/** `metricRangeUrl` with an unknown default: the range is always written. */
function rangeUrl(url: string, key: string, range: string, defaultRange: string | null): string {
  return metricRangeUrl(url, key, range, defaultRange ?? `${range}\u0000`);
}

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
    if (kept?.base === node) return kept;
    return {
      base: node,
      node,
      defaultRange: kept?.defaultRange ?? learnDefault(node, adapter.currentUrl()),
    };
  });
  const [pending, setPending] = useState<string | null>(null);

  // A reloaded envelope (a Grid visit, a save) brings a new node: it is the truth now.
  let current = shown;
  if (shown.base !== node) {
    current = {
      base: node,
      node,
      defaultRange: shown.defaultRange ?? learnDefault(node, adapter.currentUrl()),
    };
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
  const inflight = useRef<{ controller: AbortController; timer: ReturnType<typeof setTimeout> }>(
    null,
  );
  const cancel = useCallback(() => {
    if (!inflight.current) return;
    clearTimeout(inflight.current.timer);
    inflight.current.controller.abort();
    inflight.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);

  const select = useCallback(
    (range: string) => {
      const {
        current: from,
        pending: asked,
        toPageUrl: map,
        t: tr,
        requestTimeoutMs: ms,
      } = latest.current;
      if (range === (asked ?? from.node.range)) return;
      cancel();
      if (range === from.node.range) {
        // Back to what is shown while a switch was in flight: nothing to ask.
        setPending(null);
        return;
      }
      const { key } = from.node;
      const { defaultRange } = from;
      const controller = new AbortController();
      const stale = () => controller.signal.aborted;
      const fail = (message: string) => {
        if (stale()) return;
        inflight.current = null;
        setPending(null);
        toast.error(message, { id: `metric-${key}` });
      };
      // `fail` before `abort`: once aborted the request counts as stale and is dropped.
      const timer = setTimeout(() => {
        fail(tr('http.timeout'));
        controller.abort();
      }, ms);
      inflight.current = { controller, timer };
      setPending(range);
      adapter
        .request<unknown>({
          method: 'get',
          url: withoutHash(map(rangeUrl(adapter.currentUrl(), key, range, defaultRange))),
          signal: controller.signal,
          headers: { [METRIC_HEADER]: key },
        })
        .then((res) => {
          clearTimeout(timer);
          if (stale()) return;
          if (res.status < 200 || res.status >= 300) return fail(failureMessage(res, tr));
          if (!answers(res.data, from.node, range)) return fail(failureMessage(res, tr));
          inflight.current = null;
          setShown((prev) => ({ ...prev, node: (res.data as MetricResponse).node }));
          setPending(null);
          // Built from the address as it is now: a tab switched meanwhile keeps its hash.
          adapter.replaceUrl?.(rangeUrl(adapter.currentUrl(), key, range, defaultRange));
        })
        .catch(() => {
          clearTimeout(timer);
          fail(tr('http.networkError'));
        });
    },
    [adapter, cancel],
  );

  return {
    node: pending === null ? current.node : { ...current.node, range: pending },
    busy: pending !== null,
    select,
  };
}
