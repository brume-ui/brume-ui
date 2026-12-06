import {
  BrumeProvider,
  createMemoryAdapter,
  type HttpRequest,
  type HttpResponse,
  toast,
} from '@brume-ui/brume-react';
import {
  type CustomPage,
  type MetricNode,
  type PageNode,
  SCHEMA_VERSION,
} from '@brume-ui/brume-schema';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { createRegistry } from '../registry';
import { RegistryProvider } from '../registry-context';
import { renderWithBrume } from '../test-utils';
import { CustomPageView } from './custom-page';
import { PageNodes } from './page-nodes';

const RANGES = [
  { value: '7', label: '近 7 天' },
  { value: '30', label: '近 30 天' },
  { value: '365', label: '近一年' },
];
const VALUES: Record<string, number> = { '7': 120, '30': 480, '365': 5800 };

const revenue = (range = '7', extra: Partial<MetricNode> = {}): MetricNode => ({
  type: 'metric',
  kind: 'stat',
  key: 'revenue',
  title: '營收',
  ranges: RANGES,
  range,
  defaultRange: '7',
  props: { value: VALUES[range] ?? 0 },
  ...extra,
});

const page = (body: PageNode[]): CustomPage => ({ type: 'page', title: '報表', body });
const answer = (node: unknown, status = 200): HttpResponse => ({
  status,
  data: { schemaVersion: SCHEMA_VERSION, node },
});

type Adapter = ReturnType<typeof createMemoryAdapter>;
const calls = (adapter: Adapter, fn: string) => adapter.calls.filter((c) => c.fn === fn);
const requests = (adapter: Adapter) =>
  calls(adapter, 'request').map((c) => c.args[0] as HttpRequest);
const replaced = (adapter: Adapter) => calls(adapter, 'replaceUrl').map((c) => c.args[0]);

/** A server that answers a switch with the card at the asked range. */
function serve(req: HttpRequest): HttpResponse {
  const range = /metric\[revenue\]=([^&#]+)/.exec(req.url)?.[1] ?? '7';
  return answer(revenue(range));
}

async function pick(label: string, scope: HTMLElement = document.body) {
  const user = userEvent.setup();
  await user.click(within(scope).getByRole('combobox', { name: '統計區間' }));
  await user.click(await screen.findByRole('option', { name: label }));
}

const card = () => document.querySelector('[data-metric-card]') as HTMLElement;
const shows = (text: string) => within(card()).queryAllByText(text).length > 0;
const selected = () => within(card()).getByRole('combobox', { name: '統計區間' }).textContent;

/** Unmounts and mounts the same node object again, as a remounted tab does. */
function Toggle({ node }: { node: MetricNode }) {
  const [on, setOn] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOn(!on)}>
        toggle
      </button>
      {on ? <PageNodes nodes={[node]} context={{ inModal: false }} /> : null}
    </>
  );
}

let toastError: MockInstance;
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => 640);
  toastError = vi.spyOn(toast, 'error').mockImplementation(() => '');
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('metric node', () => {
  it('draws each kind inside a MetricCard titled once', () => {
    const nodes: MetricNode[] = [
      {
        type: 'metric',
        kind: 'stat',
        key: 'a',
        title: '新會員',
        props: { value: 12, trend: [1, 2] },
      },
      {
        type: 'metric',
        kind: 'line',
        key: 'b',
        title: '每週營收',
        props: { data: [{ d: 'a', v: 1 }], xKey: 'd', series: [{ key: 'v', label: '營收' }] },
      },
      {
        type: 'metric',
        kind: 'bar',
        key: 'c',
        title: '分類營收',
        props: {
          data: [{ c: 'a', v: 1 }],
          categoryKey: 'c',
          series: [{ key: 'v', label: '營收' }],
        },
      },
      {
        type: 'metric',
        kind: 'donut',
        key: 'd',
        title: '訂單狀態',
        props: { data: [{ label: '已付款', value: 3 }] },
      },
      {
        type: 'metric',
        kind: 'radial',
        key: 'e',
        title: '達成率',
        hint: '每日更新',
        props: { rings: [{ label: '目標', value: 40 }], height: 160 },
      },
    ];
    const { container } = renderWithBrume(<CustomPageView page={page(nodes)} />);
    const cards = [...container.querySelectorAll<HTMLElement>('[data-metric-card]')];
    expect(cards).toHaveLength(5);
    const inside = ['[data-stat-card]', '[data-chart="line"]', '[data-chart="bar"]'];
    inside.push('[data-chart="donut"]', '[data-chart="radial"]');
    cards.forEach((el, i) => {
      expect(el.querySelector(inside[i] as string), inside[i]).not.toBeNull();
      expect(within(el).getByRole('heading', { level: 2 }).textContent).toBe(nodes[i]?.title);
    });
    // The stat figure keeps its name for assistive tech, but the card title is the one shown.
    expect(screen.getByRole('group', { name: '新會員' })).toBeTruthy();
    expect(
      screen.getAllByText('新會員').filter((el) => !el.className.includes('sr-only')),
    ).toHaveLength(1);
    expect(screen.getByText('每日更新')).toBeTruthy();
    // A static card has no range selector.
    expect(screen.queryByRole('combobox', { name: '統計區間' })).toBeNull();
  });

  it('an error-state card shows 「資料載入失敗」 and can still switch range', async () => {
    const { adapter } = renderWithBrume(
      <CustomPageView page={page([revenue('7', { props: undefined, error: true })])} />,
      { url: '/admin/report', respond: serve },
    );
    expect(within(card()).getByRole('status').textContent).toBe('資料載入失敗');
    await pick('近 30 天');
    await waitFor(() => expect(shows('480')).toBe(true));
    expect(within(card()).queryByRole('status')).toBeNull();
    expect(replaced(adapter)).toEqual(['/admin/report?metric[revenue]=30']);
  });

  it('a card whose chart throws while drawing shows its error state; the page and the switch live on', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    // `style: 'currency'` without `currency` makes Intl.NumberFormat throw a TypeError.
    const bad = revenue('7', { props: { value: 1, format: { style: 'currency' } } });
    const other: MetricNode = {
      type: 'metric',
      kind: 'stat',
      key: 'b',
      title: '訂單',
      props: { value: 9 },
    };
    renderWithBrume(<CustomPageView page={page([bad, other])} />, {
      url: '/admin/report',
      respond: serve,
    });
    const [first, second] = [...document.querySelectorAll<HTMLElement>('[data-metric-card]')];
    expect(within(first as HTMLElement).getByRole('status').textContent).toBe('資料載入失敗');
    expect(within(second as HTMLElement).queryAllByText('9').length).toBeGreaterThan(0);
    expect(within(second as HTMLElement).queryByText('資料載入失敗')).toBeNull();
    // Another range draws again.
    await pick('近 30 天', first);
    await waitFor(() => expect(within(first as HTMLElement).queryAllByText('480').length).toBe(1));
    expect(within(first as HTMLElement).queryByText('資料載入失敗')).toBeNull();
    quiet.mockRestore();
  });

  it('switching asks the page url for this card only, then swaps it and replaces the address', async () => {
    let release: (res: HttpResponse) => void = () => {};
    const { adapter } = renderWithBrume(<CustomPageView page={page([revenue()])} />, {
      url: '/admin/report?filter[status]=paid&page=2#tabs=second',
      respond: () =>
        new Promise<HttpResponse>((resolve) => {
          release = resolve;
        }),
    });
    expect(shows('120')).toBe(true);
    await pick('近 30 天');
    // The selector shows the choice at once; the old figure stays, dimmed and busy.
    expect(selected()).toContain('近 30 天');
    expect(card().getAttribute('aria-busy')).toBe('true');
    expect(shows('120')).toBe(true);
    const sent = requests(adapter);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      method: 'get',
      url: '/admin/report?filter[status]=paid&page=2&metric[revenue]=30',
      headers: { 'X-Brume-Metric': 'revenue' },
    });
    expect(replaced(adapter)).toEqual([]);
    await act(async () => release(answer(revenue('30'))));
    expect(shows('480')).toBe(true);
    expect(card().getAttribute('aria-busy')).toBeNull();
    expect(replaced(adapter)).toEqual([
      '/admin/report?filter[status]=paid&page=2&metric[revenue]=30#tabs=second',
    ]);
  });

  it('switching back to the default range takes metric[key] out of the address', async () => {
    const { adapter } = renderWithBrume(<CustomPageView page={page([revenue()])} />, {
      url: '/admin/report?q=a',
      respond: serve,
    });
    await pick('近 30 天');
    await waitFor(() => expect(replaced(adapter)).toHaveLength(1));
    await pick('近 7 天');
    await waitFor(() => expect(replaced(adapter)).toHaveLength(2));
    expect(replaced(adapter)).toEqual([
      '/admin/report?q=a&metric[revenue]=30',
      '/admin/report?q=a',
    ]);
    expect(requests(adapter).map((r) => r.url)).toEqual([
      '/admin/report?q=a&metric[revenue]=30',
      '/admin/report?q=a',
    ]);
    expect(shows('120')).toBe(true);
  });

  it('opened at a non-default range, switching to the default takes metric[key] out', async () => {
    const { adapter } = renderWithBrume(<CustomPageView page={page([revenue('30')])} />, {
      url: '/admin/report?q=a&metric[revenue]=30#h',
      respond: serve,
    });
    await pick('近 7 天');
    await waitFor(() => expect(replaced(adapter)).toEqual(['/admin/report?q=a#h']));
    expect(requests(adapter).map((r) => r.url)).toEqual(['/admin/report?q=a']);
    expect(shows('120')).toBe(true);
  });

  it('the default survives a reload of the page envelope (an embedded Grid paging)', async () => {
    const { adapter, rerender } = renderWithBrume(<CustomPageView page={page([revenue()])} />, {
      url: '/admin/report',
      respond: serve,
    });
    await pick('近 30 天');
    await waitFor(() => expect(replaced(adapter)).toHaveLength(1));
    // The Grid visits page 2; the server reads metric[revenue]=30 and answers a fresh body.
    act(() => adapter.visit('/admin/report?metric[revenue]=30&page=2'));
    rerender(<CustomPageView page={page([revenue('30', { props: { value: 481 } })])} />);
    expect(shows('481')).toBe(true);
    await pick('近 7 天');
    await waitFor(() => expect(replaced(adapter)).toHaveLength(2));
    expect(replaced(adapter)[1]).toBe('/admin/report?page=2');
  });

  it('a card mounted again keeps the range it was switched to', async () => {
    renderWithBrume(<Toggle node={revenue()} />, { url: '/admin/report', respond: serve });
    await pick('近 30 天');
    await waitFor(() => expect(shows('480')).toBe(true));
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'toggle' }));
    await user.click(screen.getByRole('button', { name: 'toggle' }));
    expect(shows('480')).toBe(true);
    expect(selected()).toContain('近 30 天');
  });

  it('three quick switches: the last one wins, whatever order the answers come in', async () => {
    const pending = new Map<string, (res: HttpResponse) => void>();
    const { adapter } = renderWithBrume(<CustomPageView page={page([revenue()])} />, {
      url: '/admin/report',
      respond: (req) =>
        new Promise<HttpResponse>((resolve) => {
          pending.set(/=(\d+)/.exec(req.url)?.[1] ?? '', resolve);
        }),
    });
    await pick('近 30 天');
    await pick('近一年');
    const sent = requests(adapter);
    expect(sent).toHaveLength(2);
    expect(sent[0]?.signal?.aborted).toBe(true);
    expect(sent[1]?.signal?.aborted).toBe(false);
    await act(async () => pending.get('365')?.(answer(revenue('365'))));
    await act(async () => pending.get('30')?.(answer(revenue('30'))));
    expect(shows('5,800')).toBe(true);
    expect(selected()).toContain('近一年');
    expect(replaced(adapter)).toEqual(['/admin/report?metric[revenue]=365']);
    expect(toastError).not.toHaveBeenCalled();
  });

  const failures: Array<[string, () => HttpResponse | Promise<HttpResponse>, string]> = [
    ['a 500', () => ({ status: 500, data: { message: '資料庫掛了' } }), '操作沒有完成：資料庫掛了'],
    [
      'a rejected request',
      () => Promise.reject(new Error('down')),
      '連不上伺服器，請檢查網路後再試一次。',
    ],
    ['a 419', () => ({ status: 419, data: {} }), '頁面已過期，請重新整理後再試一次。'],
    ['a 404', () => ({ status: 404, data: {} }), '操作沒有完成，請稍後再試一次。'],
    [
      'an HTML body',
      () => ({ status: 200, data: '<!doctype html><p>login</p>' }),
      '操作沒有完成，請稍後再試一次。',
    ],
    [
      'another card',
      () => answer(revenue('30', { key: 'orders' })),
      '操作沒有完成，請稍後再試一次。',
    ],
    [
      'another kind',
      () =>
        answer({ ...revenue('30'), kind: 'radial', props: { rings: [{ label: 'a', value: 1 }] } }),
      '操作沒有完成，請稍後再試一次。',
    ],
    ['another range', () => answer(revenue('365')), '操作沒有完成，請稍後再試一次。'],
    [
      'an error-state card',
      () => answer(revenue('30', { props: undefined, error: true })),
      '操作沒有完成，請稍後再試一次。',
    ],
    [
      'a card without ranges',
      () =>
        answer({ ...revenue('30'), ranges: undefined, range: undefined, defaultRange: undefined }),
      '操作沒有完成，請稍後再試一次。',
    ],
    [
      'a newer major schema',
      () => ({ status: 200, data: { schemaVersion: '9.0.0', node: revenue('30') } }),
      '操作沒有完成，請稍後再試一次。',
    ],
  ];
  it.each(failures)(
    '%s: back to the previous range and data, a toast, the address untouched',
    async (_, respond, message) => {
      const { adapter } = renderWithBrume(<CustomPageView page={page([revenue()])} />, {
        url: '/admin/report?q=a',
        respond,
      });
      await pick('近 30 天');
      await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
      expect(toastError.mock.calls[0]?.[0]).toBe(message);
      expect(selected()).toContain('近 7 天');
      expect(shows('120')).toBe(true);
      expect(card().getAttribute('aria-busy')).toBeNull();
      expect(replaced(adapter)).toEqual([]);
      expect(adapter.currentUrl()).toBe('/admin/report?q=a');
    },
  );

  it('a switch that takes too long is aborted and fails like any other', async () => {
    const { adapter } = renderWithBrume(<CustomPageView page={page([revenue()])} />, {
      url: '/admin/report',
      requestTimeoutMs: 30,
      respond: () => new Promise<HttpResponse>(() => {}),
    });
    await pick('近 30 天');
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        '伺服器太久沒有回應，請再試一次。',
        expect.anything(),
      ),
    );
    expect(requests(adapter)[0]?.signal?.aborted).toBe(true);
    expect(selected()).toContain('近 7 天');
  });

  it('without adapter.replaceUrl the switch works and the address is left alone', async () => {
    const memory = createMemoryAdapter('/admin/report', { respond: serve });
    const adapter = { ...memory, replaceUrl: undefined };
    const history = vi.spyOn(window.history, 'replaceState');
    render(
      <BrumeProvider adapter={adapter}>
        <RegistryProvider registry={createRegistry({ mode: 'precompiled' })}>
          <CustomPageView page={page([revenue()])} />
        </RegistryProvider>
      </BrumeProvider>,
    );
    await pick('近 30 天');
    await waitFor(() => expect(shows('480')).toBe(true));
    expect(requests(memory)).toHaveLength(1);
    expect(history).not.toHaveBeenCalled();
    expect(adapter.currentUrl()).toBe('/admin/report');
  });

  it('only the switched card changes; a second card keeps its range and data', async () => {
    const orders: MetricNode = { ...revenue(), key: 'orders', title: '訂單', props: { value: 9 } };
    const { adapter } = renderWithBrume(<CustomPageView page={page([revenue(), orders])} />, {
      url: '/admin/report',
      respond: serve,
    });
    const [first, second] = [...document.querySelectorAll<HTMLElement>('[data-metric-card]')];
    await pick('近 30 天', first);
    await waitFor(() => expect(within(first as HTMLElement).queryAllByText('480').length).toBe(1));
    expect(within(second as HTMLElement).queryAllByText('9').length).toBeGreaterThan(0);
    expect(requests(adapter)).toHaveLength(1);
  });

  it('a node behind the address (Back after a switch) switches to the range the address names', async () => {
    const { adapter } = renderWithBrume(<CustomPageView page={page([revenue('7')])} />, {
      url: '/admin/report?q=a&metric[revenue]=30#h',
      respond: serve,
    });
    await waitFor(() => expect(shows('480')).toBe(true));
    expect(requests(adapter)).toHaveLength(1);
    expect(requests(adapter)[0]).toMatchObject({
      url: '/admin/report?q=a&metric[revenue]=30',
      headers: { 'X-Brume-Metric': 'revenue' },
    });
    expect(selected()).toContain('近 30 天');
    // The address already says so: nothing to replace.
    expect(replaced(adapter)).toEqual([]);
    expect(toastError).not.toHaveBeenCalled();
  });

  it('a history entry restored with stale props switches again (Inertia popstate)', async () => {
    const { adapter, rerender } = renderWithBrume(<CustomPageView page={page([revenue('7')])} />, {
      url: '/admin/report',
      respond: serve,
    });
    expect(requests(adapter)).toHaveLength(0);
    // Back to an entry whose address says 365 but whose page props are the first load's.
    act(() => adapter.visit('/admin/report?metric[revenue]=365'));
    rerender(<CustomPageView page={page([revenue('7')])} />);
    await waitFor(() => expect(shows('5,800')).toBe(true));
    expect(requests(adapter).map((r) => r.url)).toEqual(['/admin/report?metric[revenue]=365']);
  });

  it('an address without metric[key] brings a non-default node back to the default', async () => {
    const { adapter } = renderWithBrume(<CustomPageView page={page([revenue('30')])} />, {
      url: '/admin/report?q=a',
      respond: serve,
    });
    await waitFor(() => expect(shows('120')).toBe(true));
    expect(requests(adapter).map((r) => r.url)).toEqual(['/admin/report?q=a']);
    expect(selected()).toContain('近 7 天');
  });

  it.each([
    ['a range the card does not offer', '/admin/report?metric[revenue]=999'],
    ['the range the node already has', '/admin/report?metric[revenue]=7'],
    ['another card only', '/admin/report?metric[orders]=30'],
  ])('an address with %s asks nothing', async (_, url) => {
    const { adapter } = renderWithBrume(<CustomPageView page={page([revenue('7')])} />, {
      url,
      respond: serve,
    });
    await act(async () => {});
    expect(requests(adapter)).toHaveLength(0);
    expect(shows('120')).toBe(true);
  });

  it('a card without ranges ignores metric[key] in the address', async () => {
    const plain: MetricNode = { type: 'metric', kind: 'stat', key: 'revenue', title: '營收' };
    const { adapter } = renderWithBrume(
      <CustomPageView page={page([{ ...plain, props: { value: 3 } }])} />,
      { url: '/admin/report?metric[revenue]=30', respond: serve },
    );
    await act(async () => {});
    expect(requests(adapter)).toHaveLength(0);
  });

  it('a failed catch-up switch puts the node range back with a toast, and does not retry', async () => {
    const { adapter } = renderWithBrume(<CustomPageView page={page([revenue('7')])} />, {
      url: '/admin/report?metric[revenue]=30',
      respond: () => ({ status: 500, data: {} }),
    });
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(selected()).toContain('近 7 天');
    expect(shows('120')).toBe(true);
    await act(async () => {});
    expect(requests(adapter)).toHaveLength(1);
  });

  it('a pick in flight survives a reload of the page envelope (Grid paging) and lands', async () => {
    const held = new Map<string, (res: HttpResponse) => void>();
    const { adapter, rerender } = renderWithBrume(<CustomPageView page={page([revenue()])} />, {
      url: '/admin/report',
      respond: (req) =>
        new Promise<HttpResponse>((resolve) => {
          held.set(/metric\[revenue\]=(\d+)/.exec(req.url)?.[1] ?? '7', resolve);
        }),
    });
    await pick('近 30 天');
    // The Grid visits page 2 before the pick answers; the address does not carry the pick yet.
    act(() => adapter.visit('/admin/report?page=2'));
    rerender(<CustomPageView page={page([revenue('7', { props: { value: 121 } })])} />);
    await act(async () => {});
    expect(requests(adapter)).toHaveLength(1);
    expect(requests(adapter)[0]?.signal?.aborted).toBe(false);
    expect(selected()).toContain('近 30 天');
    expect(card().getAttribute('aria-busy')).toBe('true');
    await act(async () => held.get('30')?.(answer(revenue('30'))));
    expect(shows('480')).toBe(true);
    expect(selected()).toContain('近 30 天');
    expect(replaced(adapter)).toEqual(['/admin/report?page=2&metric[revenue]=30']);
    expect(toastError).not.toHaveBeenCalled();
  });

  it('a pick that fails after a reload it outlived runs the catch-up it held back', async () => {
    const held = new Map<string, (res: HttpResponse) => void>();
    const { adapter, rerender } = renderWithBrume(<CustomPageView page={page([revenue()])} />, {
      url: '/admin/report',
      respond: (req) =>
        new Promise<HttpResponse>((resolve) => {
          held.set(/metric\[revenue\]=(\d+)/.exec(req.url)?.[1] ?? '7', resolve);
        }),
    });
    await pick('近 30 天');
    // Back to an entry whose address says 365 but whose props are the first load's.
    act(() => adapter.visit('/admin/report?metric[revenue]=365'));
    rerender(<CustomPageView page={page([revenue('7')])} />);
    await act(async () => {});
    expect(requests(adapter)).toHaveLength(1);
    await act(async () => held.get('30')?.({ status: 500, data: {} }));
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(requests(adapter).map((r) => r.url)).toEqual([
      '/admin/report?metric[revenue]=30',
      '/admin/report?metric[revenue]=365',
    ]);
    await act(async () => held.get('365')?.(answer(revenue('365'))));
    expect(shows('5,800')).toBe(true);
    expect(selected()).toContain('近一年');
    expect(adapter.currentUrl()).toBe('/admin/report?metric[revenue]=365');
  });

  it("picking the node's own range while a catch-up is in flight leaves card and address agreeing", async () => {
    const { adapter } = renderWithBrume(<CustomPageView page={page([revenue('7')])} />, {
      url: '/admin/report?q=a&metric[revenue]=30#h',
      respond: () => new Promise<HttpResponse>(() => {}),
    });
    await waitFor(() => expect(requests(adapter)).toHaveLength(1));
    expect(selected()).toContain('近 30 天');
    await pick('近 7 天');
    expect(requests(adapter)[0]?.signal?.aborted).toBe(true);
    expect(requests(adapter)).toHaveLength(1);
    expect(selected()).toContain('近 7 天');
    expect(card().getAttribute('aria-busy')).toBeNull();
    expect(shows('120')).toBe(true);
    expect(replaced(adapter)).toEqual(['/admin/report?q=a#h']);
    expect(adapter.currentUrl()).toBe('/admin/report?q=a#h');
  });

  it('a card inside a tab that was not open switches once the tab opens', async () => {
    const tabs: PageNode = {
      type: 'tabs',
      key: 'tabs',
      tabs: [
        { key: 'first', label: '概況', children: [{ type: 'text', text: 'hello' }] },
        { key: 'second', label: '營收', children: [revenue()] },
      ],
    };
    const { adapter } = renderWithBrume(<CustomPageView page={page([tabs])} />, {
      url: '/admin/report',
      respond: serve,
    });
    expect(card()).toBeNull();
    await userEvent.setup().click(screen.getByRole('tab', { name: '營收' }));
    await pick('近 30 天');
    await waitFor(() => expect(shows('480')).toBe(true));
    expect(requests(adapter)[0]?.url).toBe('/admin/report?metric[revenue]=30');
    expect(replaced(adapter).at(-1)).toBe('/admin/report?metric[revenue]=30#tabs=second');
  });
});
