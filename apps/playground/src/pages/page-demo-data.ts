/**
 * Schema data of the `#/page` demo: one `page` with every node type and state. All numbers, names
 * and text are invented. The fake endpoints that answer its requests live in page-demo-mock.ts.
 */
import type { CustomPage, FormPage, PageNode, TableNode } from '@brume-ui/brume-schema';
import { buildOrdersPage, type OrderDb } from './grid-data';

export const PAGE_DEMO_URL = '/admin/page-demo';
export const FRAGMENT_BASE = `${PAGE_DEMO_URL}/fragments`;
export const FRAGMENT_URLS = {
  notice: `${FRAGMENT_BASE}/notice`,
  empty: `${FRAGMENT_BASE}/empty`,
  broken: `${FRAGMENT_BASE}/broken`,
  missing: `${FRAGMENT_BASE}/missing`,
  invalid: `${FRAGMENT_BASE}/invalid`,
  hang: `${FRAGMENT_BASE}/hang`,
  invoices: `${FRAGMENT_BASE}/invoices`,
} as const;
export const DIALOG_FORM_URL = `${PAGE_DEMO_URL}/dialog-form`;
export const CREATE_FORM_URL = `${PAGE_DEMO_URL}/forms/create`;
export const EDIT_FORM_URL = `${PAGE_DEMO_URL}/forms/7`;
/** The form that follows its own `after` once saved (`followAfter`). */
export const FOLLOW_FORM_URL = `${PAGE_DEMO_URL}/forms/follow`;
/**
 * The demo's request timeout (`<BrumeProvider requestTimeoutMs>`), shortened from the 30 s default
 * so the route that never answers turns into the error with retry while you watch.
 */
export const PAGE_DEMO_TIMEOUT_MS = 3000;
/** Rows of the table that sits in an inactive tab. */
export const BIG_TABLE_ROWS = 500;
export const INVOICE_COUNT = 25;
export const INVOICE_PAGE_SIZE = 10;

/** What the fake server remembers between requests (reset when the demo is mounted afresh). */
export interface PageDemoState {
  /** Names saved through the create form. */
  categories: string[];
  /** The edit form's saved values. */
  edit: { name: string; note: string };
  /** Tags saved through the dialog form. */
  tags: string[];
  /** The next request for invoice page 3 fails once, so the pager's recovery is visible. */
  failInvoicePage3: boolean;
}

export function createPageDemoState(): PageDemoState {
  return {
    categories: [],
    edit: { name: '季節限定', note: '每年十二月上架。' },
    tags: [],
    failInvoicePage3: true,
  };
}

const STATUS = [
  { text: '已出貨', tone: 'success' },
  { text: '備貨中', tone: 'warning' },
  { text: '待付款', tone: 'neutral' },
  { text: '已取消', tone: 'danger' },
] as const;

/** Invented rows; `i` is 1-based so the cells are predictable in tests. */
export function bigTable(count = BIG_TABLE_ROWS): TableNode {
  return {
    type: 'table',
    striped: true,
    columns: [
      { key: 'no', label: '編號', align: 'end' },
      { key: 'item', label: '品項' },
      { key: 'status', label: '狀態' },
      { key: 'amount', label: '金額', align: 'end' },
    ],
    rows: Array.from({ length: count }, (_, index) => {
      const i = index + 1;
      const status = STATUS[i % STATUS.length] ?? STATUS[0];
      return {
        no: String(i),
        item: `示範品項 ${i}`,
        status: { type: 'badge' as const, text: status.text, tone: status.tone },
        amount: `NT$ ${(i * 37) % 9000}`,
      };
    }),
  };
}

/** The invoices a DialogTable shows, `INVOICE_PAGE_SIZE` per page. */
export function invoiceTable(page: number): TableNode {
  const first = (page - 1) * INVOICE_PAGE_SIZE;
  const last = Math.min(INVOICE_COUNT, first + INVOICE_PAGE_SIZE);
  return {
    type: 'table',
    columns: [
      { key: 'no', label: '發票號碼' },
      { key: 'customer', label: '客戶' },
      { key: 'amount', label: '金額', align: 'end' },
    ],
    rows: Array.from({ length: Math.max(0, last - first) }, (_, offset) => {
      const n = first + offset + 1;
      return {
        no: `INV-${String(1000 + n)}`,
        customer: `示範客戶 ${n}`,
        amount: `NT$ ${n * 120}`,
      };
    }),
  };
}

/** Display nodes that a form layout may hold, the same shapes as in a page body. */
function formNotes(edit: boolean): FormPage['form']['nodes'] {
  if (!edit)
    return [{ type: 'callout', tone: 'info', text: '名稱填 error 會得到伺服器的驗證錯誤。' }];
  return [
    { type: 'alert', tone: 'warning', title: '表單內的提示', text: '顯示用節點也能放進表單版面。' },
    { type: 'markdown', text: '名稱最多 **20** 字；備註可以留白。' },
    { type: 'code', code: 'PUT /admin/page-demo/forms/7' },
    {
      type: 'table',
      columns: [
        { key: 'k', label: '欄位' },
        { key: 'v', label: '規則' },
      ],
      rows: [{ k: '名稱', v: '必填，最多 20 字' }],
    },
  ];
}

function categoryForm(kind: 'create' | 'edit', state: PageDemoState): FormPage {
  const edit = kind === 'edit';
  return {
    type: 'form',
    title: edit ? '編輯分類' : '新增分類',
    ...(edit ? { description: '兩個表單都有「名稱」欄位，錯誤只會出現在送出的那一個。' } : {}),
    formId: edit ? 'page-demo-edit' : 'page-demo-create',
    name: '分類',
    mode: kind,
    ...(edit ? { record: { id: 7, label: state.edit.name } } : {}),
    form: {
      layout: 'stacked',
      nodes: [
        ...formNotes(edit).slice(0, 1),
        {
          type: 'field',
          field: { type: 'text', name: 'name', label: '名稱', required: true, maxLength: 20 },
        },
        { type: 'field', field: { type: 'textarea', name: 'note', label: '備註' } },
        ...formNotes(edit).slice(1),
      ],
    },
    values: edit ? { ...state.edit } : { name: '', note: '' },
    submit: {
      method: edit ? 'put' : 'post',
      url: edit ? EDIT_FORM_URL : CREATE_FORM_URL,
      label: edit ? '更新分類' : '建立分類',
    },
    after: { options: ['edit'], default: 'edit' },
    presentation: 'page',
    size: 'md',
  };
}

/** An embedded form whose node sets `followAfter`: once saved it goes to `urls.edit`. */
function followForm(): FormPage {
  return {
    type: 'form',
    title: '快速建立分類',
    description: '儲存後照表單的「儲存後前往」直接打開新分類的編輯位址，而不是重新載入此頁。',
    formId: 'page-demo-follow',
    name: '分類',
    mode: 'create',
    form: {
      layout: 'stacked',
      nodes: [
        {
          type: 'field',
          field: { type: 'text', name: 'name', label: '名稱', required: true, maxLength: 20 },
        },
      ],
    },
    values: { name: '' },
    submit: { method: 'post', url: FOLLOW_FORM_URL, label: '建立並前往編輯' },
    after: { options: ['edit'], default: 'edit' },
    presentation: 'page',
    size: 'md',
  };
}

/** The category a `followAfter` save went to (`?category=N` in the address), if any. */
function followedCategory(url: string): string | null {
  const query = (url.split('#')[0] ?? '').split('?')[1] ?? '';
  return new URLSearchParams(query).get('category');
}

/** The form a DialogForm opens (answered with the form header, as a resource's modal form is). */
export function buildDialogForm(): FormPage {
  return {
    type: 'form',
    title: '新增標籤',
    formId: 'page-demo-tag',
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
      ],
    },
    values: { label: '' },
    submit: { method: 'post', url: DIALOG_FORM_URL, label: '儲存標籤' },
    after: { options: ['list'], default: 'list' },
    presentation: 'modal',
    size: 'sm',
  };
}

const NOTICE_NODES: PageNode[] = [
  {
    type: 'callout',
    tone: 'info',
    title: '延遲載入的內容',
    text: '這段內容在打開視窗時才向伺服器取得。',
  },
  {
    type: 'markdown',
    text: '- 每次打開都會重新取得\n- 錯誤時可以按「重試」\n- **粗體**與 `行內程式碼` 走 Markdown',
  },
  {
    type: 'code',
    language: 'json',
    lineNumbers: true,
    code: '{\n  "fragment": true,\n  "nodes": 3\n}',
  },
];

export function noticeNodes(): PageNode[] {
  return NOTICE_NODES;
}

function dialogs(): PageNode[] {
  return [
    {
      type: 'modal',
      trigger: { label: '靜態視窗', variant: 'outline' },
      title: '靜態視窗',
      size: 'md',
      children: [
        { type: 'text', text: '靜態內容隨頁面一起送出，打開時不需要再發請求。' },
        { type: 'markdown', text: '視窗裡也可以放 **Markdown**。' },
        bigTableLike(),
      ],
    },
    {
      type: 'modal',
      trigger: { label: '延遲視窗', variant: 'outline' },
      title: '延遲視窗',
      size: 'md',
      lazyUrl: FRAGMENT_URLS.notice,
    },
    {
      type: 'modal',
      trigger: { label: '延遲視窗（空內容）', variant: 'outline' },
      title: '沒有內容的視窗',
      lazyUrl: FRAGMENT_URLS.empty,
    },
    {
      type: 'modal',
      trigger: { label: '延遲視窗（載入失敗）', variant: 'outline' },
      title: '載入失敗的視窗',
      lazyUrl: FRAGMENT_URLS.broken,
    },
    {
      type: 'dialogForm',
      trigger: { label: '新增標籤', variant: 'primary' },
      url: DIALOG_FORM_URL,
      size: 'sm',
    },
    {
      type: 'dialogTable',
      trigger: { label: '發票清單', variant: 'outline' },
      title: '發票清單',
      url: FRAGMENT_URLS.invoices,
      size: 'lg',
    },
  ];
}

function bigTableLike(): TableNode {
  return {
    type: 'table',
    columns: [
      { key: 'k', label: '項目' },
      { key: 'v', label: '內容', align: 'end' },
    ],
    rows: [
      { k: '訂單數', v: '48' },
      { k: '待處理', v: { type: 'badge', text: '5', tone: 'warning' } },
    ],
  };
}

/** The whole demo page for the given Grid URL query and server state. */
export function buildPageDemo(url: string, db: OrderDb, state: PageDemoState): CustomPage {
  const { type: _type, ...grid } = buildOrdersPage(url.split('#')[0] ?? url, db);
  return {
    type: 'page',
    title: '頁面元件總覽',
    description: '自由排版的頁面：每一種節點與狀態都在這裡。資料全是示範用的虛構內容。',
    grid,
    body: [
      {
        type: 'alert',
        tone: 'info',
        title: '可關閉的提示',
        text: '這則提示可以關閉，只在這次瀏覽有效。<b>標籤</b>與 <script> 一律當成文字顯示。',
        dismissible: true,
      },
      {
        type: 'callout',
        tone: 'success',
        title: '重點提示',
        text: '比提示輕：左側色條、沒有底色。',
      },
      {
        type: 'row',
        columns: [
          {
            width: 8,
            children: [
              {
                type: 'card',
                title: '說明卡片',
                description: '可收合，標題列右側放工具。',
                tone: 'accent',
                collapsible: true,
                tools: [
                  {
                    type: 'dropdown',
                    trigger: { label: '更多', variant: 'ghost', tooltip: '開啟選單' },
                    items: [
                      { type: 'link', label: '使用說明', href: '/admin/help' },
                      {
                        type: 'link',
                        label: '外部公告',
                        href: 'https://example.com/changelog',
                        newTab: true,
                      },
                      { type: 'divider' },
                      {
                        type: 'link',
                        label: '已停用的項目',
                        href: '/admin/disabled',
                        disabled: true,
                      },
                    ],
                  },
                  {
                    type: 'button',
                    label: '前往設定',
                    href: '/admin/settings',
                    variant: 'outline',
                  },
                ],
                children: [
                  {
                    type: 'markdown',
                    text: '## 文字都是文字\n\n**Markdown** 走同一個轉換，`<b>` 這類原始標記只會當文字顯示。',
                  },
                  {
                    type: 'text',
                    text: '把游標移上來，或用 Tab 聚焦這段文字，會出現提示。',
                    tooltip: '這是行內文字上的提示，按 Esc 可隱藏。',
                  },
                  { type: 'divider', label: '程式碼' },
                  {
                    type: 'code',
                    language: 'php',
                    lineNumbers: true,
                    code: "Page::make('頁面元件總覽')\n    ->row(fn (Row $row) => $row->column(12, $grid));",
                  },
                  { type: 'divider', label: '表格' },
                  {
                    type: 'table',
                    striped: true,
                    columns: [
                      { key: 'name', label: '名稱', tooltip: '品項名稱' },
                      { key: 'state', label: '狀態' },
                      { key: 'doc', label: '文件' },
                      { key: 'qty', label: '數量', align: 'end' },
                    ],
                    rows: [
                      {
                        name: '示範品項甲',
                        state: { type: 'badge', text: '上架', tone: 'success' },
                        doc: { type: 'link', text: '使用說明', href: '/admin/help' },
                        qty: '12',
                      },
                      {
                        name: '示範品項乙',
                        state: { type: 'badge', text: '缺貨', tone: 'danger' },
                        doc: {
                          type: 'link',
                          text: '外部公告',
                          href: 'https://example.com/a',
                          newTab: true,
                        },
                        qty: '0',
                      },
                    ],
                  },
                  {
                    type: 'table',
                    columns: [{ key: 'a', label: '空狀態表格' }],
                    rows: [],
                    empty: '目前沒有資料',
                  },
                  { type: 'divider' },
                  {
                    type: 'html',
                    html: '<p>這是<strong>淨化後</strong>的 HTML，含<a href="/admin/help">站內連結</a>。</p>',
                  },
                  { type: 'button', label: '連結按鈕', href: '/admin/help', variant: 'secondary' },
                  {
                    type: 'component',
                    name: 'PageDemoStat',
                    props: { label: '自訂元件', value: '128' },
                  },
                ],
              },
            ],
          },
          {
            width: 4,
            children: [
              {
                type: 'card',
                title: '預設收合',
                description: '展開才看得到內容。',
                collapsible: true,
                collapsed: true,
                tone: 'warning',
                children: [
                  { type: 'callout', tone: 'warning', text: '這張卡片一開始是收合的。' },
                  {
                    type: 'text',
                    text: `已建立的分類：${state.categories.length === 0 ? '尚無' : state.categories.join('、')}`,
                  },
                  { type: 'text', text: `已新增的標籤：${state.tags.length}` },
                ],
              },
              { type: 'alert', tone: 'danger', title: '危險', text: '四種以上的色調都能用。' },
            ],
          },
        ],
      },
      {
        type: 'card',
        title: '載入失敗情境',
        description: `延遲視窗的路由回 404、回傳不合格式的內容，或一直沒有回應（示範把逾時縮短為 ${PAGE_DEMO_TIMEOUT_MS / 1000} 秒）。`,
        collapsible: true,
        children: [
          {
            type: 'row',
            columns: [
              { label: '延遲視窗（404）', url: FRAGMENT_URLS.missing },
              { label: '延遲視窗（內容無效）', url: FRAGMENT_URLS.invalid },
              { label: '延遲視窗（沒有回應）', url: FRAGMENT_URLS.hang },
            ].map(({ label, url }) => ({
              width: 4,
              children: [
                {
                  type: 'modal' as const,
                  trigger: { label, variant: 'outline' as const },
                  title: label,
                  lazyUrl: url,
                },
              ],
            })),
          },
        ],
      },
      {
        type: 'card',
        title: '視窗',
        description: '靜態視窗、延遲視窗、表單視窗與表格視窗。',
        children: [
          {
            type: 'row',
            columns: dialogs().map((node) => ({ width: 2, children: [node] })),
          },
        ],
      },
      {
        type: 'tabs',
        key: 'tabs',
        tabs: [
          {
            key: 'first',
            label: '嵌入表單',
            badge: 2,
            tooltip: '兩個表單共用一頁',
            children: [
              {
                type: 'row',
                columns: [
                  { width: 6, children: [{ type: 'form', form: categoryForm('create', state) }] },
                  { width: 6, children: [{ type: 'form', form: categoryForm('edit', state) }] },
                ],
              },
              {
                type: 'card',
                title: '儲存後前往',
                children: [
                  ...(followedCategory(url) !== null
                    ? [
                        {
                          type: 'alert' as const,
                          tone: 'success' as const,
                          text: `已前往分類 #${followedCategory(url)} 的編輯位址（示範頁面以 ?category= 表示）。`,
                        },
                      ]
                    : []),
                  { type: 'form', form: followForm(), followAfter: true },
                ],
              },
            ],
          },
          {
            key: 'second',
            label: '訂單列表',
            children: [{ type: 'grid' }],
          },
          {
            key: 'third',
            label: '大量資料',
            badge: BIG_TABLE_ROWS,
            children: [
              {
                type: 'card',
                title: `${BIG_TABLE_ROWS} 筆資料`,
                flush: true,
                children: [bigTable()],
              },
            ],
          },
          { key: 'docs', label: '使用說明', href: '/admin/help', active: false },
        ],
      },
    ],
  };
}
