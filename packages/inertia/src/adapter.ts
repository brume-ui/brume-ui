import { type BrumeAdapter, fetchJson } from '@brume-ui/brume-react';
import { router } from '@inertiajs/react';

type InertiaErrors = Record<string, string | string[] | undefined>;

function flattenErrors(errors: InertiaErrors): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(errors)) {
    const message = Array.isArray(value) ? value[0] : value;
    if (message !== undefined) out[key] = message;
  }
  return out;
}

const currentUrl = () => window.location.pathname + window.location.search + window.location.hash;

const hashOf = (url: string) => {
  const at = url.indexOf('#');
  return at < 0 ? '' : url.slice(at);
};

/**
 * An `onBeforeUpdate` hook that puts the hash back on the page URL of a visit's response. Inertia
 * keeps the request's hash only when the server's URL equals the requested one byte for byte, and a
 * server rarely writes a query string the way the client did (Laravel sorts the keys and
 * percent-encodes brackets and spaces), so a Grid sort or filter would drop the tab hash. The hook
 * runs after Inertia has worked out the URL and before the page is set, so nothing renders in
 * between. A response on another path (a redirect) is left alone. When the caller stays on this
 * page and asked for the hash the address already had, the address bar's hash when the response
 * lands wins (a tab switched while the request was in flight is kept); a different hash the caller
 * asked for wins otherwise. A visit to another page takes only the hash it asked for, so a tab
 * switched here meanwhile does not travel with it.
 */
function keepHash(requestedUrl: string) {
  const requested = hashOf(requestedUrl);
  const atStart = window.location.hash;
  const startPath = window.location.pathname;
  return (page: { url: string }) => {
    const next = new URL(page.url, window.location.origin);
    const asked = new URL(requestedUrl, window.location.href);
    if (next.origin !== asked.origin || next.pathname !== asked.pathname) return;
    const samePage = asked.pathname === startPath;
    const want = samePage && requested === atStart ? window.location.hash : requested;
    page.url = next.pathname + next.search + want;
  };
}

/** BrumeAdapter backed by the Inertia router. Stateless, so one instance can be shared. */
export function createInertiaAdapter(): BrumeAdapter {
  return {
    visit: (url, { onStart, onFinish, ...options } = {}) =>
      router.visit(url, {
        ...options,
        onStart: () => onStart?.(),
        onFinish: () => onFinish?.(),
        onBeforeUpdate: keepHash(url),
      }),
    reload: (options = {}) => router.reload({ ...options, onBeforeUpdate: keepHash(currentUrl()) }),
    submit: (method, url, data, options = {}) =>
      router.visit(url, {
        method,
        data: data as Record<string, never>,
        preserveScroll: options.preserveScroll,
        onSuccess: () => options.onSuccess?.(),
        onError: (errors) => options.onError?.(flattenErrors(errors as InertiaErrors)),
        onFinish: () => options.onFinish?.(),
      }),
    guardNavigation(allow) {
      // Only GET visits are checked, so the form's own POST/PUT saves pass through.
      const offBefore = router.on('before', (event) => {
        const { method, url, only, prefetch } = event.detail.visit;
        // Only a real page change is guarded: not a POST/PUT, a prefetch, a partial reload, or a
        // GET to the current page (`router.reload()`, a hash-only change).
        if (method !== 'get' || prefetch || only.length > 0) return;
        if (url.pathname + url.search === window.location.pathname + window.location.search) return;
        if (!allow({ url: url.pathname + url.search + url.hash })) event.preventDefault();
      });
      // Closing or reloading the tab has no target url, so it is its own kind of target.
      const onBeforeUnload = (event: BeforeUnloadEvent) => {
        if (allow({ unload: true })) return;
        event.preventDefault();
        event.returnValue = '';
      };
      window.addEventListener('beforeunload', onBeforeUnload);
      return () => {
        offBefore();
        window.removeEventListener('beforeunload', onBeforeUnload);
      };
    },
    request: (req) => fetchJson(req),
    // A client-side visit: Inertia keeps its own page.url in step, sends no request, and replaces.
    replaceUrl: (url) => router.replace({ url, preserveScroll: true, preserveState: true }),
    currentUrl,
  };
}
