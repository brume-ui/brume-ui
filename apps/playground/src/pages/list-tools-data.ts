/**
 * Schema data of the list-tools demos (batch 3-8). All names, numbers and text are invented.
 *
 * - `#/list-tools`: a custom page whose Grid (in the second tab) has every toolbar node kind and
 *   every row-tool kind, mixed with actions through `rowOrder`.
 * - `#/list-layout`: fixed columns (two left, one right), two column groups, a tree column, drag
 *   ordering, an inline editor, selection, row actions and tools, and an expandable column at once.
 * - `#/list-unsafe`: a hand-written schema with markup in labels and unsafe URLs (Review Focus 5).
 *
 * The fake endpoints that answer their requests live in list-tools-mock.ts.
 */
import {
  type CustomPage,
  type FilterValue,
  type FormPage,
  type GridRow,
  type ListColumn,
  type ListPage,
  type PageNode,
  parseGridQuery,
} from '@brume-ui/brume-schema';

// ─── Shared ───────────────────────────────────────────────────────────────

const queryOf = (url: string) => {
  const path = url.split('#')[0] ?? url;
  return parseGridQuery(path.includes('?') ? path.slice(path.indexOf('?')) : '');
};
const scalar = (value: FilterValue | undefined) => (typeof value === 'string' ? value : '');
const money = (n: number) => `NT$${n.toLocaleString('en')}`;

// ─── #/list-tools: every tool kind on a Grid embedded in a custom page ────

export const TOOLS_PAGE_URL = '/admin/list-tools';
export const TOOLS_BASE = TOOLS_PAGE_URL;
export const TOOLS_ENDPOINTS = {
  action: `${TOOLS_BASE}/_brume/actions/{action}`,
  cell: `${TOOLS_BASE}/_brume/cells/{id}`,
} as const;
export const TOOLS_FRAGMENTS = {
  summary: `${TOOLS_BASE}/fragments/summary`,
  invoices: `${TOOLS_BASE}/fragments/invoices`,
  history: (id: number) => `${TOOLS_BASE}/fragments/history/${id}`,
  orderInvoices: (id: number) => `${TOOLS_BASE}/fragments/orders/${id}/invoices`,
} as const;
export const TAG_FORM_URL = `${TOOLS_BASE}/tag-form`;
export const orderFormUrl = (id: number) => `${TOOLS_BASE}/orders/${id}/form`;
export const orderUrl = (id: number) => `${TOOLS_BASE}/orders/${id}`;
export const receiptUrl = (no: string) => `/receipts/${no}.pdf`;
export const TOOLS_PER_PAGE = 10;
/** Paid orders: 21, so a filtered list has three pages and page 3 holds one row. */
export const TOOLS_ORDER_COUNT = 35;

export type ToolOrderStatus = 'paid' | 'pending' | 'refunded';
export interface ToolOrder {
  id: number;
  no: string;
  customer: string;
  amount: number;
  status: ToolOrderStatus;
  note: string;
}
/** What the fake server remembers between requests (reset when the demo is mounted afresh). */
export interface ToolsDb {
  orders: ToolOrder[];
  tags: string[];
  /** The last tool action that ran, shown in the Grid's description after the reload. */
  lastRun: string;
}

const CUSTOMERS = ['林雅婷', '陳冠宇', '張家豪', '王怡君', '李承恩', '黃詩涵', '吳宗翰'];
/** id % 5 → status: three of every five orders are paid. */
const STATUS_CYCLE: ToolOrderStatus[] = ['pending', 'paid', 'refunded', 'paid', 'paid'];

export function createToolsDb(count = TOOLS_ORDER_COUNT): ToolsDb {
  return {
    orders: Array.from({ length: count }, (_, index) => {
      const id = index + 1;
      return {
        id,
        no: `LT-${1000 + id}`,
        customer: CUSTOMERS[id % CUSTOMERS.length] ?? '示範客戶',
        amount: ((id * 337) % 4800) + 200,
        status: STATUS_CYCLE[id % STATUS_CYCLE.length] ?? 'pending',
        note: '',
      };
    }),
    tags: [],
    lastRun: '',
  };
}

export const TOOL_STATUS = {
  paid: { label: '已付款', tone: 'success' },
  pending: { label: '待付款', tone: 'warning' },
  refunded: { label: '已退款', tone: 'neutral' },
} as const;

const TOOLS_COLUMNS: ListColumn[] = [
  { key: 'no', label: '訂單編號', width: '8rem', sortable: true },
  { key: 'customer', label: '客戶', width: '7rem' },
  {
    key: 'status',
    label: '狀態',
    width: '6rem',
    display: { type: 'label', options: TOOL_STATUS },
  },
  { key: 'amount', label: '金額', numeric: true, width: '7rem', sortable: true },
  { key: 'note', label: '備註', editor: { type: 'text', maxLength: 20 } },
];

/**
 * The row's tools. Pending orders have no receipt and refunded ones cannot be edited: a key that is
 * missing means the tool is absent on that row (what a PHP Closure returning null produces).
 */
export function toolsOf(order: ToolOrder): Record<string, string> {
  return {
    detail: orderUrl(order.id),
    ...(order.status === 'pending' ? {} : { receipt: receiptUrl(order.no) }),
    ...(order.status === 'refunded' ? {} : { edit: orderFormUrl(order.id) }),
    history: TOOLS_FRAGMENTS.history(order.id),
    invoices: TOOLS_FRAGMENTS.orderInvoices(order.id),
  };
}

export function toolRow(order: ToolOrder): GridRow {
  return {
    id: order.id,
    no: order.no,
    customer: order.customer,
    status: order.status,
    amount: money(order.amount),
    note: order.note,
    _meta: {
      // Refunded orders get no reminder; refunds only for paid ones. A paid row so has three exposed
      // candidates (查看明細, 傳送提醒, 電子收據) and shows the first two.
      actions: [
        ...(order.status !== 'refunded' ? ['remind'] : []),
        ...(order.status === 'paid' ? ['refund'] : []),
      ],
      tools: toolsOf(order),
    },
  };
}

const TOOLS_SORTABLE: Record<string, (o: ToolOrder) => string | number> = {
  no: (o) => o.no,
  amount: (o) => o.amount,
};

/** The embedded Grid the server answers for `url` (path, query and hash). */
export function buildToolsGrid(url: string, db: ToolsDb): Omit<ListPage, 'type'> {
  const query = queryOf(url);
  const status = scalar(query.filters.status);
  const q = query.q ?? '';
  let found = db.orders.filter(
    (o) => (!status || o.status === status) && (!q || o.no.includes(q) || o.customer.includes(q)),
  );
  const sort = query.sort && TOOLS_SORTABLE[query.sort.key] ? query.sort : undefined;
  if (sort) {
    const by = TOOLS_SORTABLE[sort.key] as (o: ToolOrder) => string | number;
    const dir = sort.direction === 'asc' ? 1 : -1;
    found = [...found].sort((a, b) => {
      const x = by(a);
      const y = by(b);
      return (x < y ? -1 : x > y ? 1 : 0) * dir || a.id - b.id;
    });
  }
  const lastPage = Math.max(1, Math.ceil(found.length / TOOLS_PER_PAGE));
  // A page past the end (rows left the filter) answers the last page, as a Laravel paginator would
  // be asked to by the Grid controller.
  const page = Math.min(query.page ?? 1, lastPage);
  return {
    title: '會員訂單',
    description: '工具列與列操作都有連結、下拉、視窗、表單視窗與表格視窗。',
    gridId: 'list-tools-orders',
    columns: TOOLS_COLUMNS,
    rows: found
      .slice((page - 1) * TOOLS_PER_PAGE, page * TOOLS_PER_PAGE)
      .map((order) => toolRow(order)),
    pagination: { page, perPage: TOOLS_PER_PAGE, total: found.length, lastPage },
    query: {
      perPage: TOOLS_PER_PAGE,
      filters: query.filters,
      ...(sort ? { sort } : {}),
      ...(q ? { q } : {}),
    },
    perPageOptions: [TOOLS_PER_PAGE],
    quickSearch: { placeholder: '搜尋訂單編號或客戶' },
    filters: {
      columns: 1,
      items: [
        {
          key: 'status',
          label: '狀態',
          placement: 'panel',
          input: {
            type: 'radio',
            options: Object.entries(TOOL_STATUS).map(([value, { label }]) => ({ value, label })),
          },
        },
      ],
    },
    appliedFilters: status
      ? [
          {
            key: 'status',
            label: '狀態',
            display: TOOL_STATUS[status as ToolOrderStatus]?.label ?? status,
          },
        ]
      : [],
    actions: {
      row: [
        { key: 'remind', label: '傳送提醒', icon: 'bell', exposed: true },
        {
          key: 'refund',
          label: '退款',
          icon: 'undo-2',
          tone: 'danger',
          confirm: {
            title: '退款這筆訂單？',
            description: '款項會退回原付款方式。',
            confirmLabel: '退款',
          },
        },
      ],
      batch: [],
      tools: [
        { key: 'sync', label: '同步金流', icon: 'refresh-cw' },
        {
          key: 'archive',
          label: '封存已退款訂單',
          icon: 'archive',
          confirm: {
            title: '封存已退款的訂單？',
            description: '封存後不會出現在預設列表。',
            confirmLabel: '封存',
          },
        },
        {
          key: 'notify',
          label: '通知客戶',
          icon: 'mail',
          form: {
            title: '通知客戶',
            fields: [{ type: 'textarea', name: 'message', label: '通知內容', required: true }],
            submitLabel: '送出通知',
          },
        },
        {
          // Both: the confirm comes first, then the form (cancelling the confirm aborts).
          key: 'reissue',
          label: '補發收據',
          icon: 'receipt',
          confirm: {
            title: '補發本月的電子收據？',
            description: '確認後填寫補發原因。',
            confirmLabel: '繼續',
          },
          form: {
            title: '補發原因',
            fields: [
              {
                type: 'text',
                name: 'reason',
                label: '原因',
                required: true,
                rules: [{ rule: 'required', message: '請填寫補發原因。' }],
              },
            ],
            submitLabel: '補發',
          },
        },
      ],
    },
    toolbar: [
      { type: 'action', key: 'sync' },
      {
        type: 'dropdown',
        trigger: { label: '更多工具', variant: 'outline', icon: 'chevron-down' },
        items: [
          { type: 'link', label: '使用說明', href: '/admin/help' },
          { type: 'link', label: '月報（新分頁）', href: '/reports/monthly.pdf', newTab: true },
          { type: 'divider' },
          { type: 'action', key: 'archive' },
          { type: 'action', key: 'notify' },
          { type: 'action', key: 'reissue' },
        ],
      },
      {
        type: 'button',
        label: '新增訂單',
        href: `${TOOLS_BASE}/create`,
        icon: 'plus',
        variant: 'primary',
      },
      {
        type: 'modal',
        trigger: { label: '欄位說明', variant: 'ghost', icon: 'info' },
        title: '欄位說明',
        size: 'sm',
        children: [
          { type: 'text', text: '金額含稅；備註可直接在列表上修改。' },
          { type: 'markdown', text: '狀態有 **已付款**、**待付款** 與 **已退款**。' },
        ],
      },
      {
        type: 'modal',
        trigger: { label: '本月摘要', variant: 'outline' },
        title: '本月摘要',
        lazyUrl: TOOLS_FRAGMENTS.summary,
      },
      {
        type: 'dialogForm',
        trigger: { label: '新增標籤', variant: 'outline', icon: 'tag' },
        url: TAG_FORM_URL,
        size: 'sm',
      },
      {
        type: 'dialogTable',
        trigger: { label: '發票清單', variant: 'outline' },
        title: '發票清單',
        url: TOOLS_FRAGMENTS.invoices,
        size: 'lg',
      },
    ],
    rowTools: [
      { key: 'detail', kind: 'link', label: '查看明細', icon: 'eye', exposed: true },
      {
        key: 'receipt',
        kind: 'link',
        label: '電子收據',
        icon: 'receipt',
        newTab: true,
        exposed: true,
        tooltip: '在新分頁開啟收據',
      },
      { key: 'edit', kind: 'dialogForm', label: '編輯訂單', icon: 'pencil', size: 'sm' },
      { key: 'history', kind: 'modal', label: '訂單紀錄', icon: 'history', title: '訂單紀錄' },
      {
        key: 'invoices',
        kind: 'dialogTable',
        label: '發票',
        icon: 'file-text',
        title: '這筆訂單的發票',
        size: 'lg',
      },
    ],
    // Actions and tools mixed. 查看明細 and 傳送提醒 come first, so 電子收據 (also exposed) stays in the
    // menu on rows that have all three: at most two are exposed.
    rowOrder: ['detail', 'remind', 'receipt', 'edit', 'history', 'invoices', 'refund'],
    endpoints: TOOLS_ENDPOINTS,
  };
}

/** The form 新增標籤 opens (answered with the form header). */
export function buildTagForm(): FormPage {
  return {
    type: 'form',
    title: '新增標籤',
    formId: 'list-tools-tag',
    name: '標籤',
    mode: 'create',
    form: {
      layout: 'stacked',
      nodes: [
        {
          type: 'field',
          field: {
            type: 'text',
            name: 'label',
            label: '標籤名稱',
            required: true,
            maxLength: 12,
            // The server sends its rules too: an untouched empty name is an error only after a
            // real blur or a save (Defect C).
            rules: [{ rule: 'required', message: '請填寫標籤名稱。' }],
          },
        },
        {
          type: 'field',
          field: {
            type: 'text',
            name: 'code',
            label: '標籤代碼',
            required: true,
            maxLength: 8,
            rules: [{ rule: 'required', message: '請填寫標籤代碼。' }],
          },
        },
      ],
    },
    values: { label: '', code: '' },
    submit: { method: 'post', url: TAG_FORM_URL, label: '儲存標籤' },
    after: { options: ['list'], default: 'list' },
    presentation: 'modal',
    size: 'sm',
  };
}

/** The form a row's 編輯訂單 opens. */
export function buildOrderForm(order: ToolOrder): FormPage {
  return {
    type: 'form',
    title: `編輯訂單 ${order.no}`,
    formId: `list-tools-order-${order.id}`,
    name: '訂單',
    mode: 'edit',
    record: { id: order.id, label: order.no },
    form: {
      layout: 'stacked',
      nodes: [
        {
          type: 'field',
          field: {
            type: 'select',
            name: 'status',
            label: '狀態',
            required: true,
            options: Object.entries(TOOL_STATUS).map(([value, { label }]) => ({ value, label })),
          },
        },
        { type: 'field', field: { type: 'text', name: 'note', label: '備註', maxLength: 20 } },
      ],
    },
    values: { status: order.status, note: order.note },
    submit: { method: 'put', url: orderFormUrl(order.id), label: '儲存訂單' },
    after: { options: ['list'], default: 'list' },
    presentation: 'modal',
    size: 'sm',
  };
}

export function summaryNodes(db: ToolsDb): PageNode[] {
  const paid = db.orders.filter((o) => o.status === 'paid');
  return [
    {
      type: 'callout',
      tone: 'info',
      title: '本月摘要',
      text: `已付款 ${paid.length} 筆，合計 ${money(paid.reduce((sum, o) => sum + o.amount, 0))}。`,
    },
    { type: 'text', text: `已新增的標籤：${db.tags.length === 0 ? '尚無' : db.tags.join('、')}` },
  ];
}

export function historyNodes(order: ToolOrder): PageNode[] {
  return [
    {
      type: 'table',
      columns: [
        { key: 'at', label: '時間' },
        { key: 'what', label: '紀錄' },
      ],
      rows: [
        { at: '2026-11-02 10:14', what: `建立訂單 ${order.no}` },
        { at: '2026-11-02 10:20', what: `${order.customer} 完成付款` },
      ],
    },
  ];
}

export const TOOLS_INVOICE_COUNT = 25;
export const TOOLS_INVOICE_PAGE_SIZE = 10;

/** The page's custom body: the Grid sits in the second tab. */
export function buildToolsPage(url: string, db: ToolsDb): CustomPage {
  return {
    type: 'page',
    title: '列表工具',
    // The embedded Grid shows no title or description of its own, so the page's line reports the
    // last tool action (proof that the reload re-read the server).
    description: db.lastRun
      ? `最近執行：${db.lastRun}`
      : '嵌在自訂頁面第二個分頁的列表：工具列與列操作的每一種工具。資料全為虛構。',
    grid: buildToolsGrid(url, db),
    body: [
      {
        type: 'tabs',
        key: 'tabs',
        tabs: [
          {
            key: 'first',
            label: '說明',
            children: [
              {
                type: 'callout',
                tone: 'info',
                title: '怎麼操作',
                text: '切到「訂單列表」分頁。工具列依宣告順序：「同步金流」、下拉、連結按鈕、三種視窗；每一列的 ⋯ 選單混排動作與工具。',
              },
            ],
          },
          { key: 'second', label: '訂單列表', children: [{ type: 'grid' }] },
        ],
      },
    ],
  };
}

// ─── #/list-layout: fixed columns and column groups ──────────────────────

export const LAYOUT_URL = '/admin/list-layout';
export const LAYOUT_ENDPOINTS = {
  action: `${LAYOUT_URL}/_brume/actions/{action}`,
  cell: `${LAYOUT_URL}/_brume/cells/{id}`,
  reorder: `${LAYOUT_URL}/_brume/reorder`,
} as const;
export const LAYOUT_HISTORY = (id: number) => `${LAYOUT_URL}/fragments/history/${id}`;

export interface Shipment {
  id: number;
  no: string;
  name: string;
  depth: number;
  subtotal: number;
  discount: number;
  receiver: string;
  phone: string;
  address: string;
  warehouse: string;
  carrier: string;
  created: string;
  status: 'ready' | 'shipped' | 'held';
}
export interface LayoutDb {
  shipments: Shipment[];
}

const SHIPMENT_ITEMS: Array<[string, Array<[string, number]>]> = [
  [
    '冬季禮盒',
    [
      ['高山烏龍茶', 680],
      ['手工牛軋糖', 320],
    ],
  ],
  ['辦公文具組', [['方格筆記本', 120]]],
  [
    '咖啡器具組',
    [
      ['手沖壺', 1280],
      ['濾杯', 450],
      ['磨豆機', 2380],
    ],
  ],
  ['保溫瓶', []],
  ['香氛蠟燭', [['雪松香', 560]]],
];
const RECEIVERS = ['林雅婷', '陳冠宇', '張家豪', '王怡君', '李承恩'];
const ADDRESSES = [
  '臺北市大安區復興南路一段 100 號',
  '新北市板橋區文化路二段 25 號',
  '臺中市西屯區台灣大道三段 300 號',
  '高雄市前鎮區中山二路 8 號',
  '花蓮縣花蓮市中正路 50 號',
];

export function createLayoutDb(): LayoutDb {
  const shipments: Shipment[] = [];
  let id = 1;
  SHIPMENT_ITEMS.forEach(([parent, children], i) => {
    const base = {
      receiver: RECEIVERS[i] ?? '示範收件人',
      phone: `09${String(12_345_670 + i * 1111).padStart(8, '0')}`,
      address: ADDRESSES[i] ?? '示範地址',
      warehouse: i % 2 === 0 ? '桃園一倉' : '台中二倉',
      carrier: i % 2 === 0 ? '黑貓宅急便' : '新竹物流',
      created: `2026-11-${String(10 + i).padStart(2, '0')} 09:${String(10 + i * 7).padStart(2, '0')}`,
    };
    const total = children.reduce((sum, [, price]) => sum + price, 0) || 890;
    shipments.push({
      id,
      no: `SH-${2600 + id}`,
      name: parent,
      depth: 0,
      subtotal: total,
      discount: i % 2 === 0 ? 100 : 0,
      status: i === 3 ? 'held' : i % 2 === 0 ? 'ready' : 'shipped',
      ...base,
    });
    id += 1;
    for (const [name, price] of children) {
      shipments.push({
        id,
        no: `SH-${2600 + id}`,
        name,
        depth: 1,
        subtotal: price,
        discount: 0,
        status: 'ready',
        ...base,
      });
      id += 1;
    }
  });
  return { shipments };
}

const SHIPMENT_STATUS = {
  ready: { label: '待出貨', tone: 'warning' },
  shipped: { label: '已出貨', tone: 'success' },
  held: { label: '暫停', tone: 'neutral' },
} as const;

/** fixColumns(2, 1): 單號 and 品名 on the left, 狀態 on the right; two groups in between. */
export const LAYOUT_COLUMNS: ListColumn[] = [
  { key: 'no', label: '單號', width: '6.5rem', fixed: 'left' },
  { key: 'name', label: '品名', width: '9rem', fixed: 'left', tree: true },
  {
    key: 'subtotal',
    label: '小計',
    numeric: true,
    width: '7rem',
    editor: { type: 'number', min: 0, step: 1 },
  },
  { key: 'discount', label: '折扣', numeric: true, width: '6rem' },
  { key: 'total', label: '總計', numeric: true, width: '7rem' },
  { key: 'receiver', label: '收件人姓名', width: '7rem' },
  { key: 'phone', label: '電話', width: '8rem' },
  { key: 'address', label: '地址', width: '16rem' },
  { key: 'warehouse', label: '出貨倉', width: '6rem' },
  { key: 'carrier', label: '物流', width: '7rem' },
  { key: 'created', label: '建立時間', width: '9rem' },
  { key: 'detail', label: '明細', width: '6rem', display: { type: 'expand', label: '展開' } },
  {
    key: 'status',
    label: '狀態',
    width: '6rem',
    fixed: 'right',
    display: { type: 'label', options: SHIPMENT_STATUS },
  },
];
export const LAYOUT_GROUPS = [
  { label: '金額', keys: ['subtotal', 'discount', 'total'] },
  { label: '收件人', keys: ['receiver', 'phone', 'address'] },
];

export function shipmentRow(s: Shipment): GridRow {
  return {
    id: s.id,
    no: s.no,
    name: s.name,
    subtotal: s.subtotal,
    discount: s.discount,
    total: s.subtotal - s.discount,
    receiver: s.receiver,
    phone: s.phone,
    address: s.address,
    warehouse: s.warehouse,
    carrier: s.carrier,
    created: s.created,
    status: s.status,
    _meta: {
      depth: { name: s.depth },
      ...(s.status === 'ready' ? {} : { actions: [] }),
      ...(s.depth === 0
        ? {
            content: {
              detail: { type: 'text', text: `${s.name}：${s.receiver}，${s.address}` },
            },
          }
        : {}),
      tools: {
        track: `${LAYOUT_URL}/${s.id}/tracking`,
        history: LAYOUT_HISTORY(s.id),
      },
    },
  };
}

/** The list the server answers for `url`. `q` filters by 單號 or 品名 (zero rows for 無此單號). */
export function buildLayoutPage(url: string, db: LayoutDb): ListPage {
  const query = queryOf(url);
  const q = query.q ?? '';
  const found = db.shipments.filter((s) => !q || s.no.includes(q) || s.name.includes(q));
  return {
    type: 'list',
    title: '出貨單',
    description: '固定前兩欄與狀態欄，金額與收件人各自成組；可拖曳排序、勾選、展開與直接修改小計。',
    gridId: 'list-layout',
    columns: LAYOUT_COLUMNS,
    columnGroups: LAYOUT_GROUPS,
    rows: found.map(shipmentRow),
    pagination: { page: 1, perPage: 50, total: found.length, lastPage: 1 },
    query: { perPage: 50, filters: {}, ...(q ? { q } : {}) },
    perPageOptions: [50],
    quickSearch: { placeholder: '搜尋單號或品名' },
    appliedFilters: [],
    actions: {
      row: [{ key: 'ship', label: '出貨', icon: 'truck', exposed: true }],
      batch: [{ key: 'ship', label: '批次出貨', icon: 'truck' }],
      tools: [],
    },
    rowTools: [
      { key: 'track', kind: 'link', label: '物流追蹤', icon: 'map-pin', exposed: true },
      { key: 'history', kind: 'modal', label: '出貨紀錄', icon: 'history', title: '出貨紀錄' },
    ],
    empty: { title: '沒有符合的出貨單', description: '換個關鍵字再搜尋一次。' },
    endpoints: LAYOUT_ENDPOINTS,
    ordering: { mode: 'list', column: 'sort', direction: 'asc' },
  };
}

// ─── #/list-unsafe: markup and unsafe URLs stay inert (Review Focus 5) ───

export const UNSAFE_URL = '/admin/list-unsafe';
export const SCRIPT_TEXT = '<script>window.__pwned = 1</script>';
export const IMG_TEXT = '<img src=x onerror="window.__pwned = 2">';
/** Row tool URLs: one safe, the rest must never become a link or a request. */
export const UNSAFE_ROW_URLS = {
  1: { open: '/admin/help', peek: `${UNSAFE_URL}/fragments/peek` },
  2: { open: 'javascript:window.__pwned=3', peek: 'javascript:window.__pwned=4' },
  3: { open: '//evil.example/steal', peek: '//evil.example/fragment' },
  4: { open: ' JavaScript:window.__pwned=5', peek: 'https://evil.example/fragment' },
  5: {},
} as const;

export function buildUnsafePage(): ListPage {
  return {
    type: 'list',
    title: `不安全字串 ${SCRIPT_TEXT}`,
    description: `說明文字 ${IMG_TEXT} 只會當文字顯示。`,
    gridId: 'list-unsafe',
    columns: [
      { key: 'name', label: `名稱 ${IMG_TEXT}` },
      { key: 'kind', label: `種類 ${SCRIPT_TEXT}` },
      { key: 'url', label: '列工具網址' },
    ],
    columnGroups: [{ label: `群組 ${SCRIPT_TEXT}${IMG_TEXT}`, keys: ['name', 'kind'] }],
    rows: Object.entries(UNSAFE_ROW_URLS).map(([id, tools]) => ({
      id: Number(id),
      name: `第 ${id} 列 ${IMG_TEXT}`,
      kind: SCRIPT_TEXT,
      url: 'open' in tools ? tools.open : '（沒有工具）',
      _meta: { tools },
    })),
    pagination: { page: 1, perPage: 20, total: 5, lastPage: 1 },
    query: { perPage: 20, filters: {} },
    perPageOptions: [20],
    appliedFilters: [],
    actions: { row: [], batch: [], tools: [] },
    toolbar: [
      { type: 'button', label: `腳本連結 ${SCRIPT_TEXT}`, href: 'javascript:window.__pwned=6' },
      { type: 'button', label: '協定相對連結', href: '//evil.example/x' },
      { type: 'button', label: `安全連結 ${IMG_TEXT}`, href: '/admin/help', variant: 'outline' },
      {
        type: 'dropdown',
        trigger: { label: `選單 ${IMG_TEXT}`, variant: 'outline' },
        items: [
          { type: 'link', label: `說明 ${SCRIPT_TEXT}`, href: '/admin/help' },
          { type: 'link', label: '腳本項目', href: 'javascript:window.__pwned=7' },
          { type: 'link', label: '外站項目', href: '//evil.example/y' },
        ],
      },
      {
        type: 'modal',
        trigger: { label: `視窗 ${IMG_TEXT}`, variant: 'outline' },
        title: `標題 ${SCRIPT_TEXT}`,
        children: [{ type: 'text', text: `內文 ${IMG_TEXT}` }],
      },
      {
        type: 'modal',
        trigger: { label: '外站內容視窗', variant: 'outline' },
        title: '外站內容視窗',
        lazyUrl: 'https://evil.example/fragment',
      },
    ],
    rowTools: [
      { key: 'open', kind: 'link', label: `開啟 ${SCRIPT_TEXT}`, exposed: true },
      { key: 'peek', kind: 'modal', label: `預覽 ${IMG_TEXT}`, title: `預覽 ${SCRIPT_TEXT}` },
    ],
  };
}
