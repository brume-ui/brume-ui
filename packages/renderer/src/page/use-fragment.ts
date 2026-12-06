import { failureMessage, useBrume } from '@brume-ui/brume-react';
import {
  FRAGMENT_HEADER,
  type FragmentResponse,
  type PageNode,
  SCHEMA_VERSION,
  validateFragmentResponse,
} from '@brume-ui/brume-schema';
import { useCallback, useEffect, useState } from 'react';
import { isButtonHref, isSameOrigin } from './safe-href';

/**
 * Every node type this renderer draws. A fragment from a newer server may hold one it does not
 * know: like in a page body, that node gets its own notice and the rest of the fragment renders.
 */
const KNOWN_NODE_TYPES: Record<PageNode['type'], true> = {
  row: true,
  card: true,
  alert: true,
  callout: true,
  tabs: true,
  table: true,
  markdown: true,
  code: true,
  text: true,
  dropdown: true,
  modal: true,
  dialogForm: true,
  dialogTable: true,
  html: true,
  button: true,
  divider: true,
  metric: true,
  component: true,
  grid: true,
  form: true,
};

type Rec = Record<string, unknown>;
const isRecord = (value: unknown): value is Rec =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * A copy of `nodes` for validation only, with every node of an unknown type (wherever it sits:
 * columns, card children and tools, tabs, modal children) replaced by a valid leaf. The known
 * nodes around it are still checked in full.
 */
function maskUnknown(nodes: unknown): unknown {
  if (!Array.isArray(nodes)) return nodes;
  return nodes.map((node) => {
    if (!isRecord(node) || typeof node.type !== 'string') return node;
    if (!Object.hasOwn(KNOWN_NODE_TYPES, node.type)) return { type: 'divider' };
    const next: Rec = { ...node };
    if ('children' in node) next.children = maskUnknown(node.children);
    if ('tools' in node) next.tools = maskUnknown(node.tools);
    if (node.type === 'row' && Array.isArray(node.columns))
      next.columns = node.columns.map((column) =>
        isRecord(column) ? { ...column, children: maskUnknown(column.children) } : column,
      );
    if (node.type === 'tabs' && Array.isArray(node.tabs))
      next.tabs = node.tabs.map((tab) =>
        isRecord(tab) && 'children' in tab ? { ...tab, children: maskUnknown(tab.children) } : tab,
      );
    return next;
  });
}

/** Whether `body` is a fragment this renderer can draw (unknown node types aside). */
function acceptable(body: unknown): body is FragmentResponse {
  if (!isRecord(body) || typeof body.schemaVersion !== 'string') return false;
  if (body.schemaVersion.split('.')[0] !== SCHEMA_VERSION.split('.')[0]) return false;
  return validateFragmentResponse({ ...body, nodes: maskUnknown(body.nodes) }).ok;
}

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
 * wins; one that arrives after unmount, a new URL or a retry is dropped. An unsafe or cross-origin
 * URL is never requested. A request that takes longer than the provider's `requestTimeoutMs` is
 * aborted and shown as failed, with retry. The previous data stays while a new page loads, so a
 * pager keeps its place.
 */
export function useFragment(url: string, options: { page?: number } = {}): FragmentState {
  const { adapter, t, requestTimeoutMs } = useBrume();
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
    if (!isSameOrigin(url)) {
      setState({ status: 'error', error: t('renderer.fragment.crossOrigin') });
      return;
    }
    const controller = new AbortController();
    const stale = () => controller.signal.aborted;
    setState({ status: 'loading' });
    const fail = (error: string) => {
      if (!stale()) setState({ status: 'error', error });
    };
    // `fail` before `abort`: once aborted the request counts as stale and is dropped.
    const timer = setTimeout(() => {
      fail(t('http.timeout'));
      controller.abort();
    }, requestTimeoutMs);
    adapter
      .request<FragmentResponse>({
        method: 'get',
        url: page === undefined ? url : withPageParam(url, page),
        signal: controller.signal,
        headers: { [FRAGMENT_HEADER]: '1' },
      })
      .then((res) => {
        clearTimeout(timer);
        if (stale()) return;
        if (res.status < 200 || res.status >= 300) return fail(failureMessage(res, t));
        const body: unknown = res.data;
        if (!acceptable(body)) return fail(t('renderer.fragment.error'));
        setData({ nodes: body.nodes, page: body.page, hasMore: body.hasMore });
        setState({ status: 'ready' });
      })
      .catch(() => {
        clearTimeout(timer);
        fail(t('http.networkError'));
      });
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [adapter, t, requestTimeoutMs, url, page, attempt]);
  return { ...state, ...data, retry };
}
