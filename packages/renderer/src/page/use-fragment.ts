import { failureMessage, useBrume } from '@brume-ui/brume-react';
import {
  FRAGMENT_HEADER,
  type FragmentResponse,
  type PageNode,
  SCHEMA_VERSION,
  validateFragmentResponse,
} from '@brume-ui/brume-schema';
import { useCallback, useEffect, useState } from 'react';
import { isButtonHref } from './safe-href';

export interface FragmentState {
  status: 'loading' | 'error' | 'ready';
  nodes: PageNode[];
  page?: number;
  hasMore?: boolean;
  /** Why the last attempt failed (status `error` only). */
  error?: string;
  retry(): void;
}

/** `url` with `page=N` set, every other part of it (query order and encoding, hash) untouched. */
export function withPageParam(url: string, page: number): string {
  const hash = url.indexOf('#');
  const head = hash < 0 ? url : url.slice(0, hash);
  const tail = hash < 0 ? '' : url.slice(hash);
  const mark = head.indexOf('?');
  const path = mark < 0 ? head : head.slice(0, mark);
  const kept = (mark < 0 ? '' : head.slice(mark + 1))
    .split('&')
    .filter((part) => part !== '' && part.split('=')[0] !== 'page');
  return `${path}?${[...kept, `page=${page}`].join('&')}${tail}`;
}

interface Data {
  nodes: PageNode[];
  page?: number;
  hasMore?: boolean;
}

/**
 * Fetches a lazy fragment (`X-Brume-Fragment: 1`) when it mounts and again when `url` or `page`
 * change. Meant to live inside the dialog body, so every opening fetches afresh. The last response
 * wins; one that arrives after unmount, a new URL or a retry is dropped. An unsafe URL is never
 * requested. The previous data stays while a new page loads, so a pager keeps its place.
 */
export function useFragment(url: string, options: { page?: number } = {}): FragmentState {
  const { adapter, t } = useBrume();
  const { page } = options;
  const [state, setState] = useState<{ status: FragmentState['status']; error?: string }>({
    status: 'loading',
  });
  const [data, setData] = useState<Data>({ nodes: [] });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` re-runs the request on retry.
  useEffect(() => {
    if (!isButtonHref(url)) {
      setState({ status: 'error', error: t('renderer.fragment.error') });
      return;
    }
    const controller = new AbortController();
    const stale = () => controller.signal.aborted;
    setState({ status: 'loading' });
    const fail = (error: string) => {
      if (!stale()) setState({ status: 'error', error });
    };
    adapter
      .request<FragmentResponse>({
        method: 'get',
        url: page === undefined ? url : withPageParam(url, page),
        signal: controller.signal,
        headers: { [FRAGMENT_HEADER]: '1' },
      })
      .then((res) => {
        if (stale()) return;
        if (res.status < 200 || res.status >= 300) return fail(failureMessage(res, t));
        const body = res.data;
        if (
          !body ||
          typeof body.schemaVersion !== 'string' ||
          body.schemaVersion.split('.')[0] !== SCHEMA_VERSION.split('.')[0] ||
          !validateFragmentResponse(body).ok
        )
          return fail(t('renderer.fragment.error'));
        setData({ nodes: body.nodes, page: body.page, hasMore: body.hasMore });
        setState({ status: 'ready' });
      })
      .catch(() => fail(t('http.networkError')));
    return () => controller.abort();
  }, [adapter, t, url, page, attempt]);
  return { ...state, ...data, retry };
}
