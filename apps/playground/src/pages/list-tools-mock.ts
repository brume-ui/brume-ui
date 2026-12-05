/** Fake endpoints behind the list-tools demos: actions, cells, fragments, forms and reordering. */
import type { HttpRequest, HttpResponse } from '@brume-ui/brume-react';
import {
  type ActionRequest,
  FORM_HEADER,
  type FormSubmitRequest,
  FRAGMENT_HEADER,
  type FragmentResponse,
  type ReorderMoveRequest,
  SCHEMA_VERSION,
  type TableNode,
} from '@brume-ui/brume-schema';
import {
  buildOrderForm,
  buildTagForm,
  historyNodes,
  LAYOUT_ENDPOINTS,
  LAYOUT_URL,
  type LayoutDb,
  orderFormUrl,
  type Shipment,
  shipmentRow,
  summaryNodes,
  TAG_FORM_URL,
  TOOLS_BASE,
  TOOLS_FRAGMENTS,
  TOOLS_INVOICE_COUNT,
  TOOLS_INVOICE_PAGE_SIZE,
  type ToolOrderStatus,
  type ToolsDb,
  toolRow,
  UNSAFE_URL,
} from './list-tools-data';

const LATENCY_MS = 200;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const ok = (data: unknown): HttpResponse => ({ status: 200, data });
const notFound = (): HttpResponse => ({ status: 404, data: { message: '找不到這個端點。' } });
const invalid = (message: string, errors?: Record<string, string[]>): HttpResponse => ({
  status: 422,
  data: { message, ...(errors ? { errors } : {}) },
});
const header = (req: HttpRequest, name: string) =>
  Object.entries(req.headers ?? {}).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1];
const pathOf = (url: string) => url.split(/[?#]/)[0] ?? '';
const pageParam = (req: HttpRequest) => {
  const query = req.url.split('?')[1]?.split('#')[0] ?? '';
  return Math.max(1, Number(new URLSearchParams(query).get('page')) || 1);
};
function fragment(body: Omit<FragmentResponse, 'schemaVersion'>): HttpResponse {
  return ok({ schemaVersion: SCHEMA_VERSION, ...body });
}
const values = (req: HttpRequest): FormSubmitRequest['values'] =>
  (req.body as FormSubmitRequest | undefined)?.values ?? {};
const saved = (id: number, edit: string): HttpResponse =>
  ok({ id, feedback: { toast: { type: 'success', message: '已儲存' } }, urls: { edit } });

function invoices(page: number, prefix: string): TableNode {
  const first = (page - 1) * TOOLS_INVOICE_PAGE_SIZE;
  const last = Math.min(TOOLS_INVOICE_COUNT, first + TOOLS_INVOICE_PAGE_SIZE);
  return {
    type: 'table',
    columns: [
      { key: 'no', label: '發票號碼' },
      { key: 'amount', label: '金額', align: 'end' },
    ],
    rows: Array.from({ length: Math.max(0, last - first) }, (_, offset) => {
      const n = first + offset + 1;
      return { no: `${prefix}-${String(n).padStart(3, '0')}`, amount: `NT$ ${n * 150}` };
    }),
  };
}

function pagedInvoices(req: HttpRequest, prefix: string): HttpResponse {
  const page = pageParam(req);
  return fragment({
    nodes: [invoices(page, prefix)],
    page,
    hasMore: page * TOOLS_INVOICE_PAGE_SIZE < TOOLS_INVOICE_COUNT,
  });
}

// ─── #/list-tools ─────────────────────────────────────────────────────────

function runToolsAction(db: ToolsDb, key: string, req: ActionRequest): HttpResponse {
  const one = db.orders.find((o) => req.ids.some((id) => String(id) === String(o.id)));
  switch (key) {
    case 'sync':
      db.lastRun = '同步金流';
      return ok({
        feedback: { toast: { type: 'success', message: '金流狀態已同步' }, refresh: true },
      });
    case 'archive': {
      const count = db.orders.filter((o) => o.status === 'refunded').length;
      db.lastRun = `封存 ${count} 筆已退款訂單`;
      return ok({
        feedback: {
          toast: { type: 'success', message: `已封存 ${count} 筆已退款訂單` },
          refresh: true,
        },
      });
    }
    case 'notify': {
      const message = String(req.input?.message ?? '').trim();
      if (message === 'error')
        return invalid('請修正欄位。', { message: ['通知內容不能是 error。'] });
      db.lastRun = `通知客戶：${message}`;
      return ok({ feedback: { toast: { type: 'success', message: '通知已送出' }, refresh: true } });
    }
    case 'reissue': {
      const reason = String(req.input?.reason ?? '').trim();
      db.lastRun = `補發收據：${reason}`;
      return ok({ feedback: { toast: { type: 'success', message: '收據已補發' }, refresh: true } });
    }
    case 'remind':
      if (!one) return notFound();
      return ok({
        feedback: {
          toast: { type: 'info', message: `已傳送提醒給 ${one.no} 的客戶` },
          refresh: true,
        },
      });
    case 'refund':
      if (!one) return notFound();
      one.status = 'refunded';
      return ok({
        feedback: { toast: { type: 'success', message: `${one.no} 已退款` }, refresh: true },
      });
    default:
      return notFound();
  }
}

function toolsCell(db: ToolsDb, id: string, column: string, value: unknown): HttpResponse {
  const order = db.orders.find((o) => String(o.id) === id);
  if (!order) return notFound();
  if (column !== 'note') return invalid(`「${column}」不能在列表上修改。`);
  const note = String(value ?? '');
  if ([...note].length > 20) return invalid('資料有誤', { note: ['備註最多 20 個字。'] });
  order.note = note;
  return ok({ row: toolRow(order) });
}

function toolsFragment(req: HttpRequest, db: ToolsDb): HttpResponse {
  const path = pathOf(req.url);
  if (path === TOOLS_FRAGMENTS.summary) return fragment({ nodes: summaryNodes(db) });
  if (path === TOOLS_FRAGMENTS.invoices) return pagedInvoices(req, 'INV-M');
  const history = /\/fragments\/history\/(\d+)$/.exec(path);
  const order = (id: string | undefined) => db.orders.find((o) => String(o.id) === id);
  if (history) {
    const found = order(history[1]);
    return found ? fragment({ nodes: historyNodes(found) }) : notFound();
  }
  const orderInvoices = /\/fragments\/orders\/(\d+)\/invoices$/.exec(path);
  if (orderInvoices) {
    const found = order(orderInvoices[1]);
    return found ? pagedInvoices(req, found.no) : notFound();
  }
  return notFound();
}

function toolsForms(req: HttpRequest, db: ToolsDb): HttpResponse {
  const path = pathOf(req.url);
  if (path === TAG_FORM_URL) {
    if (req.method === 'get' && header(req, FORM_HEADER) === '1')
      return ok({ schemaVersion: SCHEMA_VERSION, page: buildTagForm() });
    if (req.method === 'post') {
      const label = String(values(req).label ?? '').trim();
      if (label === 'error') return invalid('請修正欄位。', { label: ['這個標籤已經存在。'] });
      db.tags.push(label);
      return saved(db.tags.length, TAG_FORM_URL);
    }
    return notFound();
  }
  const match = /\/orders\/(\d+)\/form$/.exec(path);
  const order = match ? db.orders.find((o) => String(o.id) === match[1]) : undefined;
  if (!order) return notFound();
  if (req.method === 'get' && header(req, FORM_HEADER) === '1')
    return ok({ schemaVersion: SCHEMA_VERSION, page: buildOrderForm(order) });
  if (req.method === 'put') {
    const v = values(req);
    const note = String(v.note ?? '');
    if (note === 'error') return invalid('請修正欄位。', { note: ['備註不能是 error。'] });
    const status = String(v.status ?? order.status);
    if (status === 'paid' || status === 'pending' || status === 'refunded')
      order.status = status as ToolOrderStatus;
    order.note = note;
    return saved(order.id, orderFormUrl(order.id));
  }
  return notFound();
}

/** One responder for everything the #/list-tools demo can request. */
export function createToolsResponder(db: ToolsDb) {
  return async (req: HttpRequest): Promise<HttpResponse> => {
    const path = pathOf(req.url);
    await wait(LATENCY_MS);
    if (req.signal?.aborted) return { status: 0, data: { message: '已取消' } };
    if (path.startsWith(`${TOOLS_BASE}/fragments/`)) {
      // A fragment route answers only a request that carries the fragment header.
      if (header(req, FRAGMENT_HEADER) !== '1') return notFound();
      return toolsFragment(req, db);
    }
    if (path === TAG_FORM_URL || /\/orders\/\d+\/form$/.test(path)) return toolsForms(req, db);
    const action = /\/_brume\/actions\/([^/]+)$/.exec(path);
    if (action && req.method === 'post')
      return runToolsAction(db, decodeURIComponent(action[1] ?? ''), req.body as ActionRequest);
    const cell = /\/_brume\/cells\/([^/]+)$/.exec(path);
    if (cell && req.method === 'patch') {
      const { column, value } = req.body as { column: string; value: unknown };
      return toolsCell(db, decodeURIComponent(cell[1] ?? ''), column, value);
    }
    return notFound();
  };
}

// ─── #/list-layout ────────────────────────────────────────────────────────

type Id = string | number;
const same = (a: Id | null | undefined, b: Id | null | undefined) =>
  a != null && b != null && String(a) === String(b);

function moveShipment(db: LayoutDb, body: unknown): HttpResponse {
  if (typeof body === 'object' && body !== null && Array.isArray((body as { ids?: Id[] }).ids)) {
    const ids = (body as { ids: Id[] }).ids.map(String);
    const byId = new Map(db.shipments.map((s) => [String(s.id), s]));
    if (ids.length !== byId.size || !ids.every((id) => byId.has(id)))
      return { status: 409, data: { message: '出貨單已變動，請重新整理。' } };
    db.shipments = ids.map((id) => byId.get(id) as Shipment);
    return ok({});
  }
  const move = body as ReorderMoveRequest;
  const item = db.shipments.find((s) => same(s.id, move.id));
  if (!item) return { status: 409, data: { message: '找不到要移動的出貨單。' } };
  const next = db.shipments[db.shipments.indexOf(item) + 1];
  const undo: ReorderMoveRequest = { id: item.id, ...(next ? { before: next.id } : {}) };
  const rest = db.shipments.filter((s) => s !== item);
  const target = move.before ?? move.after;
  const index = rest.findIndex((s) => same(s.id, target));
  if (target !== undefined && index < 0)
    return { status: 409, data: { message: '目標位置已不存在。' } };
  const at = target === undefined ? rest.length : move.before !== undefined ? index : index + 1;
  db.shipments = [...rest.slice(0, at), item, ...rest.slice(at)];
  return ok({ undo });
}

/** One responder for everything the #/list-layout demo can request. */
export function createLayoutResponder(db: LayoutDb) {
  return async (req: HttpRequest): Promise<HttpResponse> => {
    const path = pathOf(req.url);
    await wait(LATENCY_MS);
    if (path === LAYOUT_ENDPOINTS.reorder) {
      if (req.method === 'get')
        return ok({ items: db.shipments.map((s) => ({ id: s.id, label: `${s.no} ${s.name}` })) });
      if (req.method === 'post') return moveShipment(db, req.body);
    }
    if (path === `${LAYOUT_URL}/_brume/actions/ship` && req.method === 'post') {
      const ids = (req.body as ActionRequest).ids;
      const shipped = db.shipments.filter((s) => ids.some((id) => same(id, s.id)));
      for (const s of shipped) s.status = 'shipped';
      return ok({
        feedback: {
          toast: { type: 'success', message: `已出貨 ${shipped.length} 筆` },
          refresh: true,
        },
      });
    }
    const cell = /\/_brume\/cells\/([^/]+)$/.exec(path);
    if (cell && req.method === 'patch') {
      const { column, value } = req.body as { column: string; value: unknown };
      const s = db.shipments.find((item) => String(item.id) === cell[1]);
      if (!s) return notFound();
      const n = Number(value);
      if (column !== 'subtotal') return invalid(`「${column}」不能在列表上修改。`);
      if (value === null || !Number.isFinite(n) || n < 0)
        return invalid('資料有誤', { subtotal: ['小計不能小於 0。'] });
      s.subtotal = n;
      return ok({ row: shipmentRow(s) });
    }
    const history = /\/fragments\/history\/(\d+)$/.exec(path);
    if (history && header(req, FRAGMENT_HEADER) === '1') {
      const s = db.shipments.find((item) => String(item.id) === history[1]);
      if (s)
        return fragment({
          nodes: [{ type: 'text', text: `${s.no} 於 ${s.created} 建立，由 ${s.warehouse} 出貨。` }],
        });
    }
    return notFound();
  };
}

// ─── #/list-unsafe ────────────────────────────────────────────────────────

/** Only the one safe preview fragment exists. */
export function createUnsafeResponder() {
  return async (req: HttpRequest): Promise<HttpResponse> => {
    await wait(LATENCY_MS);
    if (pathOf(req.url) === `${UNSAFE_URL}/fragments/peek` && header(req, FRAGMENT_HEADER) === '1')
      return fragment({ nodes: [{ type: 'text', text: '安全的預覽內容。' }] });
    return notFound();
  };
}
