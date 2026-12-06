/**
 * Schema data of the `#/metrics` demo (phase 3-9). All names and numbers are invented.
 *
 * One custom page: the first tab holds the metric cards (every kind; three with a range switch, one
 * in its error state, a Radial with one ring and one with three, and a hand-written card whose
 * strings are markup), the second an embedded Grid, so the query keys of both live side by side.
 * The fake server that answers `X-Brume-Metric` requests is in metrics-mock.ts.
 */
import {
  type CustomPage,
  type FilterValue,
  type GridRow,
  type ListColumn,
  type MetricNode,
  type MetricRange,
  type PageNode,
  parseGridQuery,
  readMetricRange,
} from '@brume-ui/brume-schema';

export const METRICS_URL = '/admin/metrics';
/** A range value the server always answers with a 500 (the failure path of a switch). */
export const FAIL_RANGE = 'fail';
/** A range whose answer comes late, so a quick later switch can overtake it. */
export const SLOW_RANGE = '30';
export const SLOW_MS = 700;

const RANGES_7_30_365: MetricRange[] = [
  { value: '7', label: '近 7 天' },
  { value: '30', label: '近 30 天' },
  { value: '365', label: '近 1 年' },
];
const RANGES_WITH_FAIL: MetricRange[] = [
  { value: '7', label: '近 7 天' },
  { value: '30', label: '近 30 天' },
  { value: FAIL_RANGE, label: '會失敗的區間' },
];
const SCALE: Record<string, number> = { '7': 1, '30': 4, '365': 52, [FAIL_RANGE]: 1 };

const twd = { style: 'currency', currency: 'TWD', maximumFractionDigits: 0 } as const;
const scaleOf = (range: string) => SCALE[range] ?? 1;

// ─── The cards: one builder per key, answering a given range ──────────────

function revenue(range: string): MetricNode {
  const s = scaleOf(range);
  return {
    type: 'metric',
    kind: 'stat',
    key: 'revenue',
    title: '營收',
    description: '已付款訂單的金額合計。',
    hint: '資料每小時更新',
    ranges: RANGES_7_30_365,
    range,
    defaultRange: '7',
    props: {
      value: 128_400 * s,
      format: twd,
      delta: { value: 0.12, format: { style: 'percent' }, period: '相較前一期', good: 'up' },
      trend: [12, 15, 14, 19, 22, 21, 26].map((n) => n * s),
    },
  };
}

const DAY_MS = 86_400_000;
const END = Date.UTC(2026, 11, 6);
function ordersTrend(range: string): MetricNode {
  const monthly = range === '365';
  const count = monthly ? 12 : Number(range);
  const data = Array.from({ length: count }, (_, i) => {
    const at = monthly
      ? new Date(Date.UTC(2026, 11 - (count - 1 - i), 1))
      : new Date(END - (count - 1 - i) * DAY_MS);
    return {
      date: at.toISOString().slice(0, 10),
      orders: (monthly ? 300 : 20) + ((i * 37) % 23) * (monthly ? 4 : 1),
    };
  });
  return {
    type: 'metric',
    kind: 'line',
    key: 'orders',
    title: '訂單趨勢',
    ranges: [
      { value: '7', label: '近 7 天' },
      { value: '30', label: '近 30 天' },
      { value: '365', label: '近 1 年' },
    ],
    range,
    defaultRange: '30',
    props: {
      data,
      xKey: 'date',
      xType: 'time',
      xFormat: monthly ? { month: 'numeric' } : { month: 'numeric', day: 'numeric' },
      series: [{ key: 'orders', label: '訂單數' }],
      area: true,
      height: 220,
    },
  };
}

function channels(range: string): MetricNode {
  const s = range === FAIL_RANGE ? 1 : scaleOf(range);
  return {
    type: 'metric',
    kind: 'bar',
    key: 'channels',
    title: '各通路營收',
    description: '「會失敗的區間」讓伺服器回 500，卡片會退回原本的區間並出現通知。',
    ranges: RANGES_WITH_FAIL,
    range,
    defaultRange: '7',
    props: {
      data: [
        { channel: '官網', amount: 54_000 * s },
        { channel: '門市', amount: 31_000 * s },
        { channel: '市集', amount: 22_500 * s },
        { channel: '團購', amount: 14_800 * s },
      ],
      categoryKey: 'channel',
      series: [{ key: 'amount', label: '營收' }],
      valueFormat: twd,
      height: 220,
    },
  };
}

/** Return rate: its first load (at the default range) throws, see `firstLoad`; a switch answers. */
function broken(range: string): MetricNode {
  return {
    type: 'metric',
    kind: 'stat',
    key: 'broken',
    title: '退貨率',
    ranges: [
      { value: '7', label: '近 7 天' },
      { value: '30', label: '近 30 天' },
    ],
    range,
    defaultRange: '7',
    props: {
      value: range === '7' ? 0.021 : 0.034,
      format: { style: 'percent', maximumFractionDigits: 1 },
    },
  };
}

/** Review Focus 5: markup in every string, numeric-looking range keys, a numeric string value. */
function unsafe(range: string): MetricNode {
  return {
    type: 'metric',
    kind: 'stat',
    key: 'unsafe',
    title: '<script>window.__pwned = 1</script>營收',
    description: '<img src=x onerror="window.__pwned = 2">說明',
    hint: '<b>提示</b> <script>window.__pwned = 3</script>',
    ranges: [
      { value: '7', label: '<script>window.__pwned = 4</script>7 天' },
      { value: '30', label: '<b>30 天</b>' },
    ],
    range,
    defaultRange: '7',
    props: {
      value: range === '7' ? '1234.50' : '9876.50',
      format: { style: 'currency', currency: 'TWD' },
    },
  };
}

const payment = (): MetricNode => ({
  type: 'metric',
  kind: 'donut',
  key: 'payment',
  title: '付款方式',
  hint: '靜態卡片：沒有區間切換器',
  props: {
    data: [
      { label: '信用卡', value: 58 },
      { label: '行動支付', value: 24 },
      { label: '貨到付款', value: 12 },
      { label: '轉帳', value: 6 },
    ],
    centerLabel: '訂單',
    size: 180,
  },
});

const goal = (): MetricNode => ({
  type: 'metric',
  kind: 'radial',
  key: 'goal',
  title: '本月目標',
  props: { rings: [{ label: '營收達成率', value: 72, max: 100 }], height: 180 },
});

const health = (): MetricNode => ({
  type: 'metric',
  kind: 'radial',
  key: 'health',
  title: '服務水準',
  description: '三個環：出貨、客服、退款處理。',
  props: {
    rings: [
      { label: '準時出貨', value: 94, max: 100 },
      { label: '客服回覆', value: 81, max: 100 },
      { label: '退款處理', value: 63, max: 100 },
    ],
    height: 180,
  },
});

/** The range each ranged card declares as its default (what a request without `metric[<key>]` gets). */
export const DEFAULT_RANGE: Record<string, string> = {
  revenue: '7',
  orders: '30',
  channels: '7',
  broken: '7',
  unsafe: '7',
};
export const METRIC_BUILDERS: Record<string, (range: string) => MetricNode> = {
  revenue,
  orders: ordersTrend,
  channels,
  broken,
  unsafe,
};

/** The ranged card `key` at `range`, or undefined when there is no such card or range. */
export function buildMetric(key: string, range: string): MetricNode | undefined {
  const node = METRIC_BUILDERS[key]?.(range);
  if (!node?.ranges?.some((r) => r.value === range)) return undefined;
  return node;
}

/** The range a page URL asks of a card, or its default when the URL asks none or none valid. */
function rangeFor(url: string, key: string): string {
  const fallback = DEFAULT_RANGE[key] ?? '';
  const asked = readMetricRange(url, key);
  const node = asked === null ? undefined : buildMetric(key, asked);
  return node ? (asked as string) : fallback;
}

const card = (node: MetricNode): PageNode => node;
const col = (width: number, ...children: PageNode[]) => ({ width, children });

// ─── The embedded Grid ────────────────────────────────────────────────────

export const METRICS_PER_PAGE = 5;
const STATUS = {
  paid: { label: '已付款', tone: 'success' },
  pending: { label: '待付款', tone: 'warning' },
} as const;
type OrderStatus = keyof typeof STATUS;
const NAMES = ['林雅婷', '陳冠宇', '張家豪', '王怡君', '李承恩', '黃詩涵'];
const ORDERS = Array.from({ length: 40 }, (_, index) => {
  const id = index + 1;
  return {
    id,
    no: `MT-${1000 + id}`,
    customer: NAMES[id % NAMES.length] ?? '示範客戶',
    amount: ((id * 331) % 3800) + 200,
    status: (id % 5 === 0 ? 'pending' : 'paid') as OrderStatus,
  };
});

const GRID_COLUMNS: ListColumn[] = [
  { key: 'no', label: '訂單編號', width: '8rem' },
  { key: 'customer', label: '客戶', width: '7rem' },
  { key: 'status', label: '狀態', width: '6rem', display: { type: 'label', options: STATUS } },
  { key: 'amount', label: '金額', numeric: true, width: '7rem' },
];

const scalar = (value: FilterValue | undefined) => (typeof value === 'string' ? value : '');

function buildGrid(url: string): NonNullable<CustomPage['grid']> {
  const path = url.split('#')[0] ?? url;
  const query = parseGridQuery(path.includes('?') ? path.slice(path.indexOf('?')) : '');
  const status = scalar(query.filters.status);
  const found = ORDERS.filter((o) => !status || o.status === status);
  const lastPage = Math.max(1, Math.ceil(found.length / METRICS_PER_PAGE));
  const page = Math.min(query.page ?? 1, lastPage);
  const rows: GridRow[] = found
    .slice((page - 1) * METRICS_PER_PAGE, page * METRICS_PER_PAGE)
    .map((o) => ({
      id: o.id,
      no: o.no,
      customer: o.customer,
      status: o.status,
      amount: `NT$${o.amount.toLocaleString('en')}`,
      _meta: { actions: [], tools: {} },
    }));
  return {
    title: '訂單',
    gridId: 'metrics-orders',
    columns: GRID_COLUMNS,
    rows,
    pagination: { page, perPage: METRICS_PER_PAGE, total: found.length, lastPage },
    query: { perPage: METRICS_PER_PAGE, filters: query.filters },
    perPageOptions: [METRICS_PER_PAGE],
    filters: {
      columns: 1,
      items: [
        {
          key: 'status',
          label: '狀態',
          placement: 'panel',
          input: {
            type: 'radio',
            options: Object.entries(STATUS).map(([value, { label }]) => ({ value, label })),
          },
        },
      ],
    },
    appliedFilters: status
      ? [
          {
            key: 'status',
            label: '狀態',
            display: STATUS[status as OrderStatus]?.label ?? status,
          },
        ]
      : [],
    actions: { row: [], batch: [], tools: [] },
  } as NonNullable<CustomPage['grid']>;
}

// ─── The page ─────────────────────────────────────────────────────────────

/** The page the server answers for `url` (path, query and hash): each card at the range it asks. */
export function buildMetricsPage(url: string, options: { firstLoad?: boolean } = {}): CustomPage {
  const ranged = (key: string) => {
    const builder = METRIC_BUILDERS[key] as (range: string) => MetricNode;
    const node = builder(rangeFor(url, key));
    // A closure that throws on the first load leaves only its card in the error state.
    if (options.firstLoad && key === 'broken' && node.range === '7') {
      const { props: _props, ...rest } = node;
      return card({ ...rest, error: true });
    }
    return card(node);
  };
  return {
    type: 'page',
    title: '統計卡片',
    description: '宣告在伺服器端的統計卡片；切換區間只重新要那一張卡片。資料全為虛構。',
    grid: buildGrid(url),
    body: [
      {
        type: 'tabs',
        key: 'tabs',
        tabs: [
          {
            key: 'first',
            label: '統計',
            children: [
              {
                type: 'row',
                columns: [col(4, ranged('revenue')), col(8, ranged('orders'))],
              },
              {
                type: 'row',
                columns: [
                  col(6, ranged('channels')),
                  col(3, card(payment())),
                  col(3, card(goal())),
                ],
              },
              {
                type: 'row',
                columns: [
                  col(4, card(health())),
                  col(4, ranged('broken')),
                  col(4, ranged('unsafe')),
                ],
              },
            ],
          },
          { key: 'second', label: '訂單列表', children: [{ type: 'grid' }] },
        ],
      },
    ],
  };
}
