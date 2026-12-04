import { type BrumeAdapter, useBrume } from '@brume-ui/brume-react';
import { useCallback, useEffect, useReducer } from 'react';

/** The hash holds one `tabsKey=tabKey` entry per tab set, joined by `&`. */
function entries(url: string): Array<[string, string]> {
  const at = url.indexOf('#');
  const hash = at < 0 ? '' : url.slice(at + 1);
  const out: Array<[string, string]> = [];
  for (const part of hash.split('&')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    try {
      out.push([decodeURIComponent(part.slice(0, eq)), decodeURIComponent(part.slice(eq + 1))]);
    } catch {
      // A malformed escape is somebody else's hash; leave it out.
    }
  }
  return out;
}

export function readTabEntry(url: string, tabsKey: string): string | undefined {
  return entries(url).find(([key]) => key === tabsKey)?.[1];
}

/** `url` with one tab set's entry set; the path, the query and the other tab sets are untouched. */
export function writeTabEntry(url: string, tabsKey: string, tabKey: string): string {
  const at = url.indexOf('#');
  const base = at < 0 ? url : url.slice(0, at);
  const all = entries(url);
  const index = all.findIndex(([key]) => key === tabsKey);
  const entry: [string, string] = [tabsKey, tabKey];
  // The set keeps its place when it was already there.
  const next = index >= 0 ? all.map((e, i) => (i === index ? entry : e)) : [...all, entry];
  const hash = next.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return `${base}#${hash}`;
}

/**
 * The last URL written through an adapter and the URL it was written against. An adapter may apply
 * a write later (Inertia queues client visits), so until the URL is seen to move, the written URL
 * is the truth, and the next write builds on it (two tab sets switched in one tick keep both
 * entries). The first time the URL is seen to differ from `at` the record is dropped for good, so
 * a later return to `at` can never bring a stale choice back.
 */
const written = new WeakMap<object, { at: string; url: string }>();

function effectiveUrl(adapter: BrumeAdapter): string {
  const current = adapter.currentUrl();
  const record = written.get(adapter);
  if (!record) return current;
  if (record.at === current) return record.url;
  written.delete(adapter);
  return current;
}

/**
 * The selected content tab of one tab set, kept in the URL hash (`#<tabsKey>=<tabKey>`) so a
 * reload and a shared link open the same tab, and never in the query string, which the Grid owns.
 * An unknown or missing key selects the first tab. A change only replaces the address
 * (`adapter.replaceUrl`: no request, no history entry), keeping the query and the other tab sets.
 * The selection is read from the URL on every render (see `effectiveUrl` for an unapplied write), so it cannot outlive the page it belongs to;
 * `hashchange` / `popstate` re-read it after a browser back-step.
 */
export function useTabHash(tabsKey: string, keys: string[]): [string, (key: string) => void] {
  const { adapter } = useBrume();
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    // The browser's back/forward: the URL is the truth, so drop any unapplied write and re-read.
    const sync = () => {
      written.delete(adapter);
      rerender();
    };
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, [adapter]);
  const raw = readTabEntry(effectiveUrl(adapter), tabsKey);
  const select = useCallback(
    (key: string) => {
      const base = effectiveUrl(adapter);
      const next = writeTabEntry(base, tabsKey, key);
      // Recorded against the URL as the adapter reports it now (before it applies the write).
      written.set(adapter, { at: adapter.currentUrl(), url: next });
      if (adapter.replaceUrl) adapter.replaceUrl(next);
      else window.history.replaceState(window.history.state, '', next);
      rerender();
    },
    [adapter, tabsKey],
  );
  const selected = raw !== undefined && keys.includes(raw) ? raw : (keys[0] ?? '');
  return [selected, select];
}
