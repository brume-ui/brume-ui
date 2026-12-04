/** Fake endpoints behind the `#/page` demo: lazy fragments, two embedded forms, a form dialog. */
import type { HttpRequest, HttpResponse } from '@brume-ui/brume-react';
import {
  FORM_HEADER,
  type FormSubmitRequest,
  FRAGMENT_HEADER,
  type FragmentResponse,
  SCHEMA_VERSION,
} from '@brume-ui/brume-schema';
import { respondForm } from './form-data';
import type { OrderDb } from './grid-data';
import { respondOrders } from './grid-data';
import {
  buildDialogForm,
  CREATE_FORM_URL,
  DIALOG_FORM_URL,
  EDIT_FORM_URL,
  FOLLOW_FORM_URL,
  FRAGMENT_BASE,
  FRAGMENT_URLS,
  INVOICE_COUNT,
  INVOICE_PAGE_SIZE,
  invoiceTable,
  noticeNodes,
  PAGE_DEMO_URL,
  type PageDemoState,
} from './page-demo-data';

const LATENCY_MS = 250;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const header = (req: HttpRequest, name: string) =>
  Object.entries(req.headers ?? {}).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1];

function fragment(body: Omit<FragmentResponse, 'schemaVersion'>): HttpResponse {
  return { status: 200, data: { schemaVersion: SCHEMA_VERSION, ...body } };
}

type Log = (line: string) => void;

/** Never answers; resolves (as an aborted request) only when the page cancels it. */
function hang(req: HttpRequest, log?: Log): Promise<HttpResponse> {
  return new Promise((resolve) => {
    const aborted = () => {
      log?.(`abort ${req.url}`);
      resolve({ status: 0, data: { message: '已取消' } });
    };
    if (req.signal?.aborted) aborted();
    else req.signal?.addEventListener('abort', aborted, { once: true });
  });
}

async function respondFragment(
  req: HttpRequest,
  state: PageDemoState,
  log?: Log,
): Promise<HttpResponse> {
  // A fragment route answers only a request that carries the fragment header.
  if (header(req, FRAGMENT_HEADER) !== '1') return { status: 404, data: { message: '找不到。' } };
  const route = req.url.split(/[?#]/)[0];
  if (route === FRAGMENT_URLS.hang) return hang(req, log);
  await wait(LATENCY_MS);
  if (req.signal?.aborted) return { status: 0, data: { message: '已取消' } };
  const [path = '', query = ''] = req.url.split(/[?#]/, 2);
  if (path === FRAGMENT_URLS.notice) return fragment({ nodes: noticeNodes() });
  // Still 404 although the fragment header was sent.
  if (path === FRAGMENT_URLS.missing) return { status: 404, data: { message: '找不到。' } };
  // Not a valid fragment: a grid may not appear in one.
  if (path === FRAGMENT_URLS.invalid) return fragment({ nodes: [{ type: 'grid' }] });
  if (path === FRAGMENT_URLS.empty) return fragment({ nodes: [] });
  if (path === FRAGMENT_URLS.broken)
    return { status: 500, data: { message: '伺服器暫時無法回應，請稍後再試。' } };
  if (path === FRAGMENT_URLS.invoices) {
    const page = Math.max(1, Number(new URLSearchParams(query).get('page')) || 1);
    if (page === 3 && state.failInvoicePage3) {
      // Only the first request for page 3 fails; the pager stays usable and a retry succeeds.
      state.failInvoicePage3 = false;
      return { status: 500, data: { message: '第 3 頁暫時無法載入。' } };
    }
    return fragment({
      nodes: [invoiceTable(page)],
      page,
      hasMore: page * INVOICE_PAGE_SIZE < INVOICE_COUNT,
    });
  }
  return { status: 404, data: { message: '找不到。' } };
}

function names(req: HttpRequest): FormSubmitRequest['values'] {
  return (req.body as FormSubmitRequest | undefined)?.values ?? {};
}

function nameTaken(value: unknown): boolean {
  return typeof value === 'string' && value.trim() === 'error';
}

function saved(id: number, edit: string): HttpResponse {
  return {
    status: 200,
    data: {
      id,
      feedback: { toast: { type: 'success', message: '已儲存' } },
      urls: { edit },
    },
  };
}

async function respondPageForms(req: HttpRequest, state: PageDemoState): Promise<HttpResponse> {
  await wait(120);
  if (req.signal?.aborted) return { status: 0, data: { message: '已取消' } };
  const path = req.url.split(/[?#]/)[0];
  if (req.method === 'get' && path === DIALOG_FORM_URL && header(req, FORM_HEADER) === '1')
    return { status: 200, data: { schemaVersion: SCHEMA_VERSION, page: buildDialogForm() } };
  const values = names(req);
  if (path === DIALOG_FORM_URL && req.method === 'post') {
    if (nameTaken(values.label))
      return {
        status: 422,
        data: { message: '請修正欄位。', errors: { label: ['這個標籤已經存在。'] } },
      };
    state.tags.push(String(values.label ?? ''));
    return saved(state.tags.length, DIALOG_FORM_URL);
  }
  if (path === CREATE_FORM_URL && req.method === 'post') {
    if (nameTaken(values.name))
      return {
        status: 422,
        data: { message: '請修正欄位。', errors: { name: ['此名稱已被使用。'] } },
      };
    state.categories.push(String(values.name ?? ''));
    return saved(100 + state.categories.length, EDIT_FORM_URL);
  }
  if (path === FOLLOW_FORM_URL && req.method === 'post') {
    if (nameTaken(values.name))
      return {
        status: 422,
        data: { message: '請修正欄位。', errors: { name: ['此名稱已被使用。'] } },
      };
    state.categories.push(String(values.name ?? ''));
    const id = 100 + state.categories.length;
    return saved(id, `${PAGE_DEMO_URL}?category=${id}`);
  }
  if (path === EDIT_FORM_URL && req.method === 'put') {
    if (nameTaken(values.name))
      return {
        status: 422,
        data: { message: '請修正欄位。', errors: { name: ['此名稱已被使用。'] } },
      };
    state.edit = { name: String(values.name ?? ''), note: String(values.note ?? '') };
    return saved(7, EDIT_FORM_URL);
  }
  return { status: 404, data: { message: '找不到這個端點。' } };
}

/** One responder for everything the demo page can request. */
export function createPageDemoResponder(db: OrderDb, state: PageDemoState, log?: Log) {
  return async (req: HttpRequest): Promise<HttpResponse> => {
    const path = req.url.split(/[?#]/)[0] ?? '';
    if (path.startsWith(`${FRAGMENT_BASE}/`)) return respondFragment(req, state, log);
    if (path === DIALOG_FORM_URL || path.startsWith('/admin/page-demo/forms/'))
      return respondPageForms(req, state);
    if (req.url.includes('/_brume/')) return respondOrders(db, req);
    return respondForm(req, db);
  };
}
