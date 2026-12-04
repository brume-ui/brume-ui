import { useBrume } from '@brume-ui/brume-react';
import { useCallback, useEffect, useState } from 'react';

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
 * The selected content tab of one tab set, kept in the URL hash (`#<tabsKey>=<tabKey>`) so a
 * reload and a shared link open the same tab, and never in the query string, which the Grid owns.
 * An unknown or missing key selects the first tab. A change is a normal visit (so back and
 * forward move between tabs, the way a list's filters do) that keeps the query and the other tab
 * sets; `hashchange` / `popstate` bring a browser back-step into the component.
 */
export function useTabHash(tabsKey: string, keys: string[]): [string, (key: string) => void] {
  const { adapter } = useBrume();
  const [raw, setRaw] = useState(() => readTabEntry(adapter.currentUrl(), tabsKey));
  useEffect(() => {
    const sync = () => setRaw(readTabEntry(adapter.currentUrl(), tabsKey));
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, [adapter, tabsKey]);
  const select = useCallback(
    (key: string) => {
      setRaw(key);
      adapter.visit(writeTabEntry(adapter.currentUrl(), tabsKey, key), {
        preserveScroll: true,
        preserveState: true,
        only: ['envelope'],
      });
    },
    [adapter, tabsKey],
  );
  const selected = raw !== undefined && keys.includes(raw) ? raw : (keys[0] ?? '');
  return [selected, select];
}
