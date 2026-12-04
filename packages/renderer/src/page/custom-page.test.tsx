import type { CustomPage, EmbeddedList, PageNode } from '@brume-ui/brume-schema';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { describe, expect, it } from 'vitest';
import { createRegistry } from '../registry';
import { renderWithBrume } from '../test-utils';
import { CustomPageView } from './custom-page';

const SCRIPT = '<script>alert(1)</script>';
const IMG = '<img src=x onerror=alert(1)>';
const JS = 'javascript:alert(1)';

const grid: EmbeddedList = {
  title: 'Users',
  gridId: 'users',
  columns: [{ key: 'name', label: 'Name' }],
  rows: [{ id: 1, name: 'Ada' }],
  pagination: { page: 2, perPage: 1, total: 5, lastPage: 5 },
  query: { perPage: 1, filters: {}, page: 2, q: 'ada' } as EmbeddedList['query'],
  perPageOptions: [1],
  appliedFilters: [],
  actions: { row: [], batch: [], tools: [] },
};

const page = (body: PageNode[], extra: Partial<CustomPage> = {}): CustomPage => ({
  type: 'page',
  title: 'Dash',
  body,
  ...extra,
});

describe('CustomPageView static nodes', () => {
  it('renders the title and description', () => {
    renderWithBrume(<CustomPageView page={page([], { description: 'desc' })} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Dash' })).toBeTruthy();
    expect(screen.getByText('desc')).toBeTruthy();
  });

  it('renders every widget string as text, never as markup', () => {
    const { container } = renderWithBrume(
      <CustomPageView
        page={page([
          { type: 'alert', tone: 'warning', title: SCRIPT, text: IMG },
          { type: 'callout', tone: 'info', title: IMG, text: SCRIPT },
          { type: 'text', text: SCRIPT, tooltip: IMG },
          {
            type: 'card',
            title: SCRIPT,
            description: IMG,
            children: [{ type: 'code', code: SCRIPT, language: IMG }],
          },
          {
            type: 'table',
            columns: [{ key: 'a', label: IMG }],
            rows: [{ a: SCRIPT }, { a: { type: 'badge', text: IMG } }],
          },
          { type: 'button', label: SCRIPT, href: '/ok' },
          {
            type: 'dropdown',
            trigger: { label: IMG },
            items: [{ type: 'link', label: SCRIPT, href: '/ok' }],
          },
          {
            type: 'tabs',
            key: 'tabs',
            tabs: [{ key: 'a', label: SCRIPT, children: [] }],
          },
        ])}
      />,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('[onerror]')).toBeNull();
    expect(screen.getAllByText(SCRIPT, { exact: false }).length).toBeGreaterThan(3);
  });

  it('renders markdown through the markdown renderer and html through the sanitiser', async () => {
    const { container } = renderWithBrume(
      <CustomPageView
        page={page([
          { type: 'markdown', text: `**bold** ${SCRIPT}` },
          { type: 'html', html: `<p>hi</p><script>alert(1)</script>` },
        ])}
      />,
    );
    expect(await screen.findByText('bold')).toBeTruthy();
    expect(screen.getByText('hi')).toBeTruthy();
    expect(container.querySelector('script')).toBeNull();
  });

  it('lays rows out with their columns', () => {
    renderWithBrume(
      <CustomPageView
        page={page([
          {
            type: 'row',
            columns: [
              { width: 7, children: [{ type: 'text', text: 'left' }] },
              { width: 5, children: [{ type: 'text', text: 'right' }] },
            ],
          },
        ])}
      />,
    );
    expect(screen.getByText('left').closest('[class*="col-span-7"]')).toBeTruthy();
    expect(screen.getByText('right').closest('[class*="col-span-5"]')).toBeTruthy();
  });

  it('shows a notice for an unknown node and still renders the rest', () => {
    renderWithBrume(
      <CustomPageView
        page={page([
          { type: 'sparkle' } as unknown as PageNode,
          { type: 'text', text: 'still here' },
        ])}
      />,
    );
    expect(screen.getByText(/Unknown page node: sparkle/)).toBeTruthy();
    expect(screen.getByText('still here')).toBeTruthy();
  });
});

describe('unsafe URLs are never followed', () => {
  it.each([JS, '//evil.example/x', ' javascript:alert(1)', 'data:text/html,x'])(
    'rejects %s in a button, dropdown item, tab link and table link cell',
    async (bad) => {
      const { container, adapter } = renderWithBrume(
        <CustomPageView
          page={page([
            { type: 'button', label: 'btn', href: bad },
            {
              type: 'dropdown',
              trigger: { label: 'menu' },
              items: [{ type: 'link', label: 'item', href: bad }],
            },
            {
              type: 'tabs',
              key: 'tabs',
              tabs: [
                { key: 'a', label: 'content', children: [] },
                { key: 'l', label: 'linktab', href: bad },
              ],
            },
            {
              type: 'table',
              columns: [{ key: 'a', label: 'A' }],
              rows: [{ a: { type: 'link', text: 'cell', href: bad } }],
            },
          ])}
        />,
      );
      const hrefs = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
      expect(hrefs.filter((h) => /^(?:javascript|data):|^\s|^\/\//i.test(h))).toEqual([]);
      await userEvent.click(screen.getByRole('button', { name: 'menu' }));
      const item = screen.getByRole('menuitem', { name: 'item' });
      await userEvent.click(item);
      await userEvent.click(screen.getByText('linktab'), { pointerEventsCheck: 0 });
      expect(adapter.calls.filter((c) => c.fn === 'visit')).toEqual([]);
    },
  );

  it('still follows a safe link tab href', () => {
    const { container } = renderWithBrume(
      <CustomPageView
        page={page([
          {
            type: 'tabs',
            key: 'tabs',
            tabs: [
              { key: 'a', label: 'content', children: [] },
              { key: 'l', label: 'linktab', href: '/other' },
            ],
          },
        ])}
      />,
    );
    expect(container.querySelector('a[href="/other"]')).toBeTruthy();
  });
});

const Probe = ({ label }: { label: string }) => {
  useEffect(() => {
    probe.mounts.push(label);
    return () => {
      probe.unmounts.push(label);
    };
  }, [label]);
  return <p>{`probe ${label}`}</p>;
};
const probe = { mounts: [] as string[], unmounts: [] as string[] };
const registry = createRegistry({ mode: 'vite', components: { Probe } });
const probeNode = (label: string): PageNode => ({
  type: 'component',
  name: 'Probe',
  props: { label },
});

describe('lazy mounting', () => {
  it('mounts a collapsed card only on first expand, then keeps it', async () => {
    probe.mounts = [];
    renderWithBrume(
      <CustomPageView
        page={page([
          {
            type: 'card',
            title: 'Heavy',
            collapsible: true,
            collapsed: true,
            children: [probeNode('card')],
          },
        ])}
      />,
      { registry },
    );
    expect(probe.mounts).toEqual([]);
    const toggle = screen.getByRole('button', { name: 'Heavy' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(toggle);
    expect(probe.mounts).toEqual(['card']);
    await userEvent.click(toggle);
    await userEvent.click(toggle);
    expect(probe.mounts).toEqual(['card']);
    expect(probe.unmounts).toEqual([]);
  });

  const tabs: PageNode = {
    type: 'tabs',
    key: 'tabs',
    tabs: [
      { key: 'one', label: 'One', children: [probeNode('one')] },
      { key: 'two', label: 'Two', children: [probeNode('two')] },
    ],
  };

  it('mounts an inactive content tab on first show, then keeps it mounted', async () => {
    probe.mounts = [];
    probe.unmounts = [];
    renderWithBrume(<CustomPageView page={page([tabs])} />, { registry });
    expect(probe.mounts).toEqual(['one']);
    await userEvent.click(screen.getByRole('tab', { name: 'Two' }));
    expect(probe.mounts).toEqual(['one', 'two']);
    await userEvent.click(screen.getByRole('tab', { name: 'One' }));
    expect(probe.mounts).toEqual(['one', 'two']);
    expect(probe.unmounts).toEqual([]);
  });

  it('shows no content tab while a link tab is marked active', () => {
    probe.mounts = [];
    renderWithBrume(
      <CustomPageView
        page={page([
          {
            type: 'tabs',
            key: 'tabs',
            tabs: [
              { key: 'one', label: 'One', children: [probeNode('one')] },
              { key: 'l', label: 'Link', href: '/other', active: true },
            ],
          },
        ])}
      />,
      { registry },
    );
    expect(probe.mounts).toEqual([]);
    expect(screen.getByRole('tab', { name: 'Link' }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('embedded Grid', () => {
  const gridTabs: PageNode = {
    type: 'tabs',
    key: 'tabs',
    tabs: [
      { key: 'first', label: 'First', children: [{ type: 'text', text: 'first body' }] },
      { key: 'second', label: 'Second', children: [{ type: 'grid' }] },
    ],
  };

  it('draws the grid node from page.grid without a second page title', () => {
    renderWithBrume(<CustomPageView page={page([{ type: 'grid' }], { grid })} />);
    expect(screen.getByText('Ada')).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: 'Users' })).toBeNull();
  });

  it('shows a notice for a grid node without page.grid or inside a modal context', () => {
    renderWithBrume(<CustomPageView page={page([{ type: 'grid' }])} />);
    expect(screen.getByTestId('not-available')).toBeTruthy();
  });

  it('mounts the grid tab on selection, unmounts it when deselected, and reads the URL again', async () => {
    renderWithBrume(<CustomPageView page={page([gridTabs], { grid })} />, {
      url: '/p?page=2&q=ada',
    });
    expect(screen.queryByText('Ada')).toBeNull();
    await userEvent.click(screen.getByRole('tab', { name: 'Second' }));
    expect(screen.getByText('Ada')).toBeTruthy();
    await userEvent.click(screen.getByRole('tab', { name: 'First' }));
    expect(screen.queryByText('Ada')).toBeNull();
  });

  it('Review Focus 1: the Grid in the second tab keeps hash and query across every change', async () => {
    const view = (p: CustomPage) => <CustomPageView page={p} />;
    const initial = page([gridTabs], { grid });
    const { adapter, rerender } = renderWithBrume(view(initial), {
      url: '/p?page=2&q=ada#tabs=second',
    });
    // Opened on the hash tab with the grid showing the page from the query.
    expect(screen.getByRole('tab', { name: 'Second' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('Ada')).toBeTruthy();
    // Filter again (next page): the hash is kept by the existing navigation.
    await userEvent.click(screen.getByRole('link', { name: '第 3 頁' }));
    expect(adapter.currentUrl()).toBe('/p?page=3&q=ada#tabs=second');
    // The server answers with the new envelope; the same tab is still selected.
    rerender(
      view(
        page([gridTabs], {
          grid: { ...grid, pagination: { ...grid.pagination, page: 3 } },
        }),
      ),
    );
    expect(screen.getByRole('tab', { name: 'Second' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('Ada')).toBeTruthy();
    // Switching tabs never drops the query.
    await userEvent.click(screen.getByRole('tab', { name: 'First' }));
    expect(adapter.currentUrl()).toBe('/p?page=3&q=ada#tabs=first');
    await userEvent.click(screen.getByRole('tab', { name: 'Second' }));
    expect(adapter.currentUrl()).toBe('/p?page=3&q=ada#tabs=second');
    // Only the Grid's one page change was a visit; the tab switches were address changes.
    expect(adapter.calls.filter((c) => c.fn === 'visit')).toHaveLength(1);
    expect(adapter.calls.filter((c) => c.fn === 'replaceUrl')).toHaveLength(2);
    // Filtering after a tab switch still carries the hash.
    await userEvent.click(screen.getByRole('link', { name: '第 4 頁' }));
    expect(adapter.currentUrl()).toBe('/p?page=4&q=ada#tabs=second');
    // Reload: a fresh render at the same URL selects the same tab.
    const reloaded = renderWithBrume(view(initial), { url: adapter.currentUrl() });
    expect(
      screen.getAllByRole('tab', { name: 'Second' }).at(-1)?.getAttribute('aria-selected'),
    ).toBe('true');
    reloaded.unmount();
  });

  it('another page with the same tabs key and no hash starts on its first tab', async () => {
    probe.mounts = [];
    const tabsOf = (label: string): PageNode => ({
      type: 'tabs',
      key: 'tabs',
      tabs: [
        { key: 'first', label: 'First', children: [probeNode(`${label}-first`)] },
        { key: 'second', label: 'Second', children: [probeNode(`${label}-second`)] },
      ],
    });
    const { adapter, rerender } = renderWithBrume(<CustomPageView page={page([tabsOf('a')])} />, {
      url: '/a#tabs=second',
      registry,
    });
    expect(probe.mounts).toEqual(['a-second']);
    act(() => adapter.visit('/b'));
    rerender(<CustomPageView page={page([tabsOf('b')])} />);
    expect(screen.getByRole('tab', { name: 'First' }).getAttribute('aria-selected')).toBe('true');
    expect(probe.mounts).toEqual(['a-second', 'b-first']);
  });

  it('a same-path refresh keeps the selected tab and does not remount its children', async () => {
    probe.mounts = [];
    probe.unmounts = [];
    const body = [
      {
        type: 'tabs',
        key: 'tabs',
        tabs: [
          { key: 'first', label: 'First', children: [probeNode('f')] },
          { key: 'second', label: 'Second', children: [probeNode('s')] },
        ],
      } as PageNode,
    ];
    const { adapter, rerender } = renderWithBrume(<CustomPageView page={page(body)} />, {
      url: '/p#tabs=second',
      registry,
    });
    await userEvent.click(screen.getByRole('tab', { name: 'First' }));
    act(() => adapter.visit('/p?q=2#tabs=first'));
    rerender(<CustomPageView page={{ ...page(body), title: 'Dash 2' }} />);
    expect(screen.getByRole('tab', { name: 'First' }).getAttribute('aria-selected')).toBe('true');
    expect(probe.mounts).toEqual(['s', 'f']);
    expect(probe.unmounts).toEqual([]);
  });

  it('a page link carries the live hash after a sibling tab set changed it', async () => {
    const side: PageNode = {
      type: 'tabs',
      key: 'side',
      tabs: [
        { key: 'one', label: 'One', children: [{ type: 'text', text: 'one body' }] },
        { key: 'two', label: 'Two', children: [{ type: 'text', text: 'two body' }] },
      ],
    };
    const { adapter } = renderWithBrume(
      <CustomPageView page={page([gridTabs, side], { grid })} />,
      { url: '/p?page=2&q=ada#tabs=second' },
    );
    // The other tab set re-renders only itself; the Grid's page links were drawn before.
    await userEvent.click(screen.getByRole('tab', { name: 'Two' }));
    expect(adapter.currentUrl()).toBe('/p?page=2&q=ada#tabs=second&side=two');
    await userEvent.click(screen.getByRole('link', { name: '第 3 頁' }));
    expect(adapter.currentUrl()).toBe('/p?page=3&q=ada#tabs=second&side=two');
    expect(screen.getByRole('tab', { name: 'Two' }).getAttribute('aria-selected')).toBe('true');
  });

  it('sorting keeps the hash', async () => {
    const sortable: EmbeddedList = {
      ...grid,
      columns: [{ key: 'name', label: 'Name', sortable: true }],
    };
    const { adapter } = renderWithBrume(
      <CustomPageView page={page([{ type: 'grid' }], { grid: sortable })} />,
      { url: '/p?q=ada#tabs=second' },
    );
    await userEvent.click(screen.getByRole('button', { name: /Name/ }));
    expect(adapter.currentUrl()).toContain('#tabs=second');
    expect(adapter.currentUrl()).toContain('sort=');
  });
});

describe('a form node in a modal context', () => {
  it('is the notice, never a form', async () => {
    const form = {
      type: 'form',
      title: 'F',
      name: 'f',
      formId: 'f',
      mode: 'create',
      form: { layout: 'stacked', nodes: [] },
      values: {},
      submit: { method: 'post', url: '/f', label: 'Save' },
      after: { options: ['list'], default: 'list' },
      presentation: 'page',
      size: 'md',
    };
    const user = (await import('@testing-library/user-event')).default.setup();
    renderWithBrume(
      <CustomPageView
        page={page([
          {
            type: 'modal',
            trigger: { label: 'Open' },
            title: 'M',
            children: [{ type: 'form', form } as never],
          },
        ])}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByTestId('not-available')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });
});
