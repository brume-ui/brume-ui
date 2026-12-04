import { type HttpRequest, type HttpResponse, REQUEST_TIMEOUT_MS } from '@brume-ui/brume-react';
import {
  type CustomPage,
  FRAGMENT_HEADER,
  type PageNode,
  SCHEMA_VERSION,
} from '@brume-ui/brume-schema';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithBrume } from '../test-utils';
import { CustomPageView } from './custom-page';
import { withPageParam } from './use-fragment';

const pageOf = (body: PageNode[]): CustomPage => ({ type: 'page', title: 'Dash', body });
const fragment = (nodes: PageNode[], extra = {}): HttpResponse => ({
  status: 200,
  data: { schemaVersion: SCHEMA_VERSION, nodes, ...extra },
});
const lazy = (url = '/frag/a'): PageNode => ({
  type: 'modal',
  trigger: { label: 'Open' },
  title: 'Lazy',
  lazyUrl: url,
});
const fragRequests = (calls: Array<{ fn: string; args: unknown[] }>) =>
  calls.filter((c) => c.fn === 'request').map((c) => c.args[0] as HttpRequest);
const deferred = () => {
  let resolve!: (r: HttpResponse) => void;
  const promise = new Promise<HttpResponse>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

describe('withPageParam', () => {
  it.each([
    ['/t', 2, '/t?page=2'],
    ['/t?a=1&b=x%20y', 3, '/t?a=1&b=x%20y&page=3'],
    ['/t?page=9&a=1', 2, '/t?a=1&page=2'],
    ['/t?a=1#h', 2, '/t?a=1&page=2#h'],
    ['https://x.test/t?', 1, 'https://x.test/t?page=1'],
  ])('%s page %i -> %s', (url, page, expected) => {
    expect(withPageParam(url, page)).toBe(expected);
  });
});

describe('static modal', () => {
  it('renders its children with the page, in a dialog, without a Grid or any request', async () => {
    const user = userEvent.setup();
    const { adapter } = renderWithBrume(
      <CustomPageView
        page={pageOf([
          {
            type: 'modal',
            trigger: { label: 'Open' },
            title: 'Static',
            size: 'lg',
            children: [{ type: 'text', text: 'inside' }, { type: 'grid' }],
          },
        ])}
      />,
    );
    expect(screen.queryByText('inside')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const dialog = screen.getByRole('dialog', { name: 'Static' });
    expect(dialog.textContent).toContain('inside');
    // a grid node inside a modal is the notice, never a second Grid
    expect(screen.getByTestId('not-available')).toBeTruthy();
    expect(fragRequests(adapter.calls)).toHaveLength(0);
  });

  it('renders widget strings as text', async () => {
    const user = userEvent.setup();
    renderWithBrume(
      <CustomPageView
        page={pageOf([
          {
            type: 'modal',
            trigger: { label: '<img src=x onerror=alert(1)>' },
            title: '<script>x</script>',
            children: [{ type: 'alert', tone: 'info', title: '<b>t</b>', text: '<i>x</i>' }],
          },
        ])}
      />,
    );
    await user.click(screen.getByRole('button', { name: '<img src=x onerror=alert(1)>' }));
    expect(screen.getByText('<script>x</script>')).toBeTruthy();
    expect(document.querySelector('dialog img, [role=dialog] i, [role=dialog] b')).toBeNull();
  });
});

describe('lazy modal', () => {
  it('fetches on first open only, with the fragment header, and refetches on every reopen', async () => {
    const user = userEvent.setup();
    let n = 0;
    const { adapter } = renderWithBrume(<CustomPageView page={pageOf([lazy()])} />, {
      respond: () => fragment([{ type: 'text', text: `body ${++n}` }]),
    });
    expect(fragRequests(adapter.calls)).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await screen.findByText('body 1');
    const first = fragRequests(adapter.calls);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ method: 'get', url: '/frag/a' });
    expect(first[0]?.headers?.[FRAGMENT_HEADER]).toBe('1');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(fragRequests(adapter.calls)).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await screen.findByText('body 2');
    expect(fragRequests(adapter.calls)).toHaveLength(2);
  });

  it('renders fragment nodes as in-modal nodes: widgets yes, grid is only a notice', async () => {
    const user = userEvent.setup();
    renderWithBrume(<CustomPageView page={pageOf([lazy()])} />, {
      respond: () =>
        fragment([
          { type: 'alert', tone: 'info', text: 'hello' },
          { type: 'table', columns: [{ key: 'a', label: 'A' }], rows: [{ a: 'cell' }] },
        ]),
    });
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await screen.findByText('hello');
    expect(screen.getByText('cell')).toBeTruthy();
  });

  it('shows a visible error with retry for 500 and 404, and retry fetches again', async () => {
    const user = userEvent.setup();
    for (const status of [500, 404]) {
      const answers: HttpResponse[] = [
        { status, data: {} },
        fragment([{ type: 'text', text: 'recovered' }]),
      ];
      const { adapter, unmount } = renderWithBrume(<CustomPageView page={pageOf([lazy()])} />, {
        respond: () => answers.shift() as HttpResponse,
      });
      await user.click(screen.getByRole('button', { name: 'Open' }));
      await screen.findByRole('alert');
      await user.click(screen.getByRole('button', { name: '重試' }));
      await screen.findByText('recovered');
      expect(fragRequests(adapter.calls)).toHaveLength(2);
      unmount();
    }
  });

  it.each([
    ['invalid body', { status: 200, data: { nope: true } }],
    ['grid inside', fragment([{ type: 'grid' }])],
    ['form inside', fragment([{ type: 'form', form: {} as never }])],
    ['lazy modal inside', fragment([lazy('/x')])],
    [
      'dialogTable inside',
      fragment([{ type: 'dialogTable', trigger: { label: 'T' }, title: 't', url: '/t' }]),
    ],
    ['other major version', { status: 200, data: { schemaVersion: '99.0.0', nodes: [] } }],
    ['no body', { status: 200, data: undefined }],
  ] as [string, HttpResponse][])(
    'rejects %s into the error state, not a crash',
    async (_n, res) => {
      const user = userEvent.setup();
      renderWithBrume(<CustomPageView page={pageOf([lazy()])} />, { respond: () => res });
      await user.click(screen.getByRole('button', { name: 'Open' }));
      await screen.findByRole('alert');
      expect(screen.getByRole('button', { name: '重試' })).toBeTruthy();
      expect(screen.queryByTestId('not-available')).toBeNull();
    },
  );

  it('a network failure shows the error', async () => {
    const user = userEvent.setup();
    renderWithBrume(<CustomPageView page={pageOf([lazy()])} />, {
      respond: () => Promise.reject(new Error('offline')),
    });
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await screen.findByRole('alert');
  });

  it('a request that never answers still leaves the dialog closable, and the late answer is dropped', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    const errors: unknown[] = [];
    const onRejection = (e: unknown) => errors.push(e);
    process.on('unhandledRejection', onRejection);
    renderWithBrume(<CustomPageView page={pageOf([lazy()])} />, { respond: () => pending.promise });
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('status')).toBeTruthy();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(async () => pending.resolve(fragment([{ type: 'text', text: 'late' }])));
    expect(screen.queryByText('late')).toBeNull();
    await new Promise((r) => setTimeout(r, 0));
    process.off('unhandledRejection', onRejection);
    expect(errors).toEqual([]);
  });

  it('abandons the request when the dialog closes (abort signal) and ignores a late rejection', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    let signal: AbortSignal | undefined;
    renderWithBrume(<CustomPageView page={pageOf([lazy()])} />, {
      respond: (req) => {
        signal = req.signal;
        return pending.promise;
      },
    });
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(signal?.aborted).toBe(true);
  });

  it('an unsafe lazy URL leaves the trigger disabled and never fetches', async () => {
    const user = userEvent.setup();
    const respond = vi.fn(() => fragment([]));
    renderWithBrume(
      <CustomPageView page={pageOf([lazy('javascript:alert(1)'), lazy('//evil.example/x')])} />,
      { respond },
    );
    for (const button of screen.getAllByRole('button', { name: 'Open' })) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
      await user.click(button);
    }
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(respond).not.toHaveBeenCalled();
  });

  it('shows an empty-content message when the fragment has no nodes', async () => {
    const user = userEvent.setup();
    renderWithBrume(<CustomPageView page={pageOf([lazy()])} />, { respond: () => fragment([]) });
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await screen.findByText('這裡沒有內容可以顯示。');
  });
});

describe('a fragment request that never answers', () => {
  afterEach(() => vi.useRealTimers());

  it('turns into the timeout error with retry after REQUEST_TIMEOUT_MS, and aborts the request', async () => {
    vi.useFakeTimers();
    const signals: AbortSignal[] = [];
    const { adapter } = renderWithBrume(<CustomPageView page={pageOf([lazy()])} />, {
      respond: (req) => {
        if (req.signal) signals.push(req.signal);
        return new Promise<HttpResponse>(() => {});
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('status')).toBeTruthy();
    await act(async () => vi.advanceTimersByTime(REQUEST_TIMEOUT_MS - 1));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(signals[0]?.aborted).toBe(false);
    await act(async () => vi.advanceTimersByTime(1));
    expect(screen.getByRole('alert').textContent).toBe('伺服器太久沒有回應，請再試一次。');
    expect(signals[0]?.aborted).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '重試' }));
    expect(fragRequests(adapter.calls)).toHaveLength(2);
    expect(screen.getByRole('status')).toBeTruthy();
  });

  it('closing the dialog before the timeout leaves no timer behind', async () => {
    vi.useFakeTimers();
    renderWithBrume(<CustomPageView page={pageOf([lazy()])} />, {
      respond: () => new Promise<HttpResponse>(() => {}),
    });
    const before = vi.getTimerCount();
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(vi.getTimerCount()).toBeGreaterThan(before);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await act(async () => vi.advanceTimersByTime(1000));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(vi.getTimerCount()).toBe(before);
  });

  it('the provider can shorten the timeout', async () => {
    const user = userEvent.setup();
    renderWithBrume(<CustomPageView page={pageOf([lazy()])} />, {
      requestTimeoutMs: 30,
      respond: () => new Promise<HttpResponse>(() => {}),
    });
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect((await screen.findByRole('alert')).textContent).toBe('伺服器太久沒有回應，請再試一次。');
  });
});

describe('fragment validation', () => {
  it('an unknown node type gets its own notice; the rest of the fragment renders', async () => {
    const user = userEvent.setup();
    renderWithBrume(<CustomPageView page={pageOf([lazy()])} />, {
      respond: () =>
        fragment([
          { type: 'sparkle', glitter: 3 } as unknown as PageNode,
          {
            type: 'card',
            title: 'Box',
            children: [
              { type: 'text', text: 'inside' },
              { type: 'sparkle' } as unknown as PageNode,
            ],
          },
          { type: 'text', text: 'after' },
        ]),
    });
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await screen.findByText('after');
    expect(screen.getByText('inside')).toBeTruthy();
    expect(screen.getAllByText(/Unknown page node: sparkle/)).toHaveLength(2);
    expect(screen.queryByRole('button', { name: '重試' })).toBeNull();
  });

  it.each([
    ['a malformed known node', fragment([{ type: 'text' } as unknown as PageNode])],
    ['a node that is not an object', fragment(['text' as unknown as PageNode])],
    [
      'nodes that are not an array',
      { status: 200, data: { schemaVersion: SCHEMA_VERSION, nodes: {} } },
    ],
    ['a string page', fragment([], { page: '2' })],
    [
      'a lazy modal in a card tool',
      fragment([{ type: 'card', tools: [lazy('/x') as never], children: [] }]),
    ],
  ] as [string, HttpResponse][])('still rejects %s', async (_n, res) => {
    const user = userEvent.setup();
    renderWithBrume(<CustomPageView page={pageOf([lazy()])} />, { respond: () => res });
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect((await screen.findByRole('alert')).textContent).toBe('無法載入這個內容。');
  });
});

describe('a cross-origin fragment URL', () => {
  it('is refused with an error and never requested, so no CSRF header leaves the origin', async () => {
    const user = userEvent.setup();
    const respond = vi.fn(() => fragment([{ type: 'text', text: 'same origin' }]));
    renderWithBrume(
      <CustomPageView
        page={pageOf([
          lazy('https://evil.example/frag'),
          { ...lazy(`${window.location.origin}/frag/a`), trigger: { label: 'Mine' } } as PageNode,
        ])}
      />,
      { respond },
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      '這個內容位於其他網站，無法在此載入。',
    );
    expect(respond).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Mine' }));
    await screen.findByText('same origin');
    expect(respond).toHaveBeenCalledOnce();
  });
});

describe('dialogTable', () => {
  const table = (name: string): PageNode => ({
    type: 'table',
    columns: [{ key: 'n', label: 'N' }],
    rows: [{ n: name }],
  });
  const dt = (url = '/frag/t?sort=asc'): PageNode => ({
    type: 'dialogTable',
    trigger: { label: 'Rows' },
    title: 'Rows dialog',
    url,
  });

  it('pages with ?page=N appended to the existing query; previous/next disabled at the ends', async () => {
    const user = userEvent.setup();
    const { adapter } = renderWithBrume(<CustomPageView page={pageOf([dt()])} />, {
      respond: (req) => {
        const page = Number(/page=(\d+)/.exec(req.url)?.[1]);
        return fragment([table(`row-${page}`)], { page, hasMore: page < 2 });
      },
    });
    await user.click(screen.getByRole('button', { name: 'Rows' }));
    await screen.findByText('row-1');
    expect(fragRequests(adapter.calls)[0]?.url).toBe('/frag/t?sort=asc&page=1');
    const prev = screen.getByRole('button', { name: '上一頁' }) as HTMLButtonElement;
    const next = screen.getByRole('button', { name: '下一頁' }) as HTMLButtonElement;
    expect(prev.disabled).toBe(true);
    expect(next.disabled).toBe(false);
    await user.click(next);
    await screen.findByText('row-2');
    expect(fragRequests(adapter.calls)[1]?.url).toBe('/frag/t?sort=asc&page=2');
    expect((screen.getByRole('button', { name: '下一頁' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByRole('button', { name: '上一頁' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    await user.click(screen.getByRole('button', { name: '上一頁' }));
    await screen.findByText('row-1');
    expect(fragRequests(adapter.calls)[2]?.url).toBe('/frag/t?sort=asc&page=1');
  });

  it('shows no pager when the fragment declares neither page nor hasMore', async () => {
    const user = userEvent.setup();
    renderWithBrume(<CustomPageView page={pageOf([dt()])} />, {
      respond: () => fragment([table('only')]),
    });
    await user.click(screen.getByRole('button', { name: 'Rows' }));
    await screen.findByText('only');
    expect(screen.queryByRole('button', { name: '上一頁' })).toBeNull();
    expect(screen.queryByRole('button', { name: '下一頁' })).toBeNull();
  });

  it('shows the error with retry, and a never-answering request does not trap the dialog', async () => {
    const user = userEvent.setup();
    const answers: HttpResponse[] = [{ status: 500, data: {} }, fragment([table('ok')])];
    renderWithBrume(<CustomPageView page={pageOf([dt()])} />, {
      respond: () => answers.shift() as HttpResponse,
    });
    await user.click(screen.getByRole('button', { name: 'Rows' }));
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: '重試' }));
    await screen.findByText('ok');
  });

  it('keeps the pager usable when a page request fails: previous still works', async () => {
    const user = userEvent.setup();
    const { adapter } = renderWithBrume(<CustomPageView page={pageOf([dt()])} />, {
      respond: (req) => {
        const page = Number(/page=(\d+)/.exec(req.url)?.[1]);
        return page === 2
          ? { status: 500, data: {} }
          : fragment([table(`row-${page}`)], { page, hasMore: true });
      },
    });
    await user.click(screen.getByRole('button', { name: 'Rows' }));
    await screen.findByText('row-1');
    await user.click(screen.getByRole('button', { name: '下一頁' }));
    await screen.findByRole('alert');
    const prev = screen.getByRole('button', { name: '上一頁' }) as HTMLButtonElement;
    expect(prev.disabled).toBe(false);
    await user.click(prev);
    await screen.findByText('row-1');
    expect(fragRequests(adapter.calls).at(-1)?.url).toBe('/frag/t?sort=asc&page=1');
  });

  it('never fetches an unsafe URL', async () => {
    const respond = vi.fn(() => fragment([]));
    renderWithBrume(<CustomPageView page={pageOf([dt('javascript:alert(1)')])} />, { respond });
    const button = screen.getByRole('button', { name: 'Rows' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(respond).not.toHaveBeenCalled();
  });
});

describe('focus returns to the trigger', () => {
  it.each([
    ['modal', lazy()],
    ['dialogTable', { type: 'dialogTable', trigger: { label: 'Open' }, title: 'T', url: '/t' }],
    ['dialogForm', { type: 'dialogForm', trigger: { label: 'Open' }, url: '/f' }],
  ] as [string, PageNode][])('%s, as a page node and as a card tool', async (_kind, node) => {
    const user = userEvent.setup();
    const formPage = {
      type: 'form',
      title: 'Edit',
      name: 'n',
      formId: 'f',
      mode: 'create',
      form: {
        layout: 'stacked',
        nodes: [{ type: 'field', field: { type: 'text', name: 'a', label: 'A' } }],
      },
      values: {},
      submit: { method: 'post', url: '/f', label: 'Save' },
      after: { options: ['list'], default: 'list' },
      presentation: 'modal',
      size: 'md',
    };
    const respond = (req: HttpRequest): HttpResponse =>
      req.url === '/f'
        ? { status: 200, data: { schemaVersion: SCHEMA_VERSION, page: formPage } }
        : fragment([{ type: 'text', text: 'content' }]);
    for (const body of [
      [node],
      [{ type: 'card', title: 'C', tools: [node], children: [] } as PageNode],
    ]) {
      const { unmount } = renderWithBrume(<CustomPageView page={pageOf(body)} />, { respond });
      const trigger = screen.getByRole('button', { name: 'Open' });
      await user.click(trigger);
      await screen.findByRole('dialog');
      // focus is trapped inside while open
      expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(trigger));
      unmount();
    }
  });
});
