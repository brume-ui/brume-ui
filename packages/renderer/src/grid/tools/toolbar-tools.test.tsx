import { ConfirmHost, type HttpRequest, type HttpResponse, toast } from '@brume-ui/brume-react';
import type { ActionDef, CustomPage, ListPage, PageNode } from '@brume-ui/brume-schema';
import { FRAGMENT_HEADER, SCHEMA_VERSION } from '@brume-ui/brume-schema';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { CustomPageView } from '../../page/custom-page';
import { renderWithBrume } from '../../test-utils';
import { GridView } from '../grid-view';

const sync: ActionDef = { key: 'sync', label: '同步庫存', icon: 'refresh-cw' };
const importDefaults: ActionDef = {
  key: 'import-defaults',
  label: '匯入預設值',
  confirm: { title: '匯入預設值？', confirmLabel: '匯入' },
};
const note: ActionDef = {
  key: 'note',
  label: '寫備註',
  form: { fields: [{ type: 'text', name: 'body', label: '內容' }], submitLabel: '送出' },
};

const base: ListPage = {
  type: 'list',
  title: '訂單',
  gridId: 'orders',
  columns: [
    { key: 'no', label: '編號', primary: true },
    { key: 'customer', label: '客戶' },
  ],
  rows: [{ id: 1, no: 'ORD-1', customer: 'Ada' }],
  pagination: { page: 2, perPage: 20, total: 30, lastPage: 2 },
  query: { perPage: 20, filters: {} },
  perPageOptions: [20],
  appliedFilters: [],
  actions: { row: [], batch: [], tools: [sync, importDefaults, note] },
  export: { url: '/admin/orders/_brume/export' },
  ordering: { mode: 'list', column: 'sort', direction: 'asc' },
  endpoints: {
    action: '/admin/orders/_brume/actions/{action}',
    reorder: '/admin/orders/_brume/reorder',
  },
};

const formPage = {
  type: 'form',
  title: '上傳物流單',
  name: 'Upload',
  formId: 'upload',
  mode: 'create',
  form: {
    layout: 'stacked',
    nodes: [{ type: 'field', field: { type: 'text', name: 'title', label: '單號' } }],
  },
  values: {},
  submit: { method: 'post', url: '/admin/orders/shipping', label: '上傳' },
  after: { options: ['list'], default: 'list' },
  presentation: 'modal',
  size: 'md',
};
const fragment = (nodes: PageNode[]): HttpResponse => ({
  status: 200,
  data: { schemaVersion: SCHEMA_VERSION, nodes },
});

type Adapter = ReturnType<typeof renderWithBrume>['adapter'];
const requests = (adapter: Adapter) =>
  adapter.calls.filter((c) => c.fn === 'request').map((c) => c.args[0] as HttpRequest);
const reloads = (adapter: Adapter) =>
  adapter.calls.filter((c) => c.fn === 'reload').map((c) => c.args);

function respond(req: HttpRequest): HttpResponse {
  if (req.url.startsWith('/admin/orders/shipping-form'))
    return { status: 200, data: { schemaVersion: SCHEMA_VERSION, page: formPage } };
  if (req.url === '/admin/orders/shipping') return { status: 200, data: { id: 1, urls: {} } };
  if (req.url.startsWith('/admin/orders/imports'))
    return fragment([{ type: 'text', text: '第一批匯入' }]);
  if (req.url.startsWith('/admin/orders/help'))
    return fragment([{ type: 'text', text: '延遲載入的說明' }]);
  return {
    status: 200,
    data: { feedback: { toast: { type: 'success', message: '完成' }, refresh: true } },
  };
}

function setup(page: ListPage, url = '/admin/orders') {
  const user = userEvent.setup();
  const result = renderWithBrume(
    <>
      <GridView page={page} />
      <ConfirmHost />
    </>,
    { url, respond },
  );
  return { user, ...result };
}

/** The toolbar's buttons and links (not the column or refresh icons), in DOM order. */
function toolbarControls(): string[] {
  const refresh = screen.getByRole('button', { name: '重新整理' });
  const bar = refresh.parentElement?.parentElement?.parentElement as HTMLElement;
  const icons = new Set(['重新整理', '顯示欄位']);
  return Array.from(bar.querySelectorAll<HTMLElement>('button, a'))
    .filter((el) => !icons.has(el.getAttribute('aria-label') ?? ''))
    .map((el) => el.textContent ?? '');
}

let toasts: { success: MockInstance; error: MockInstance };
beforeEach(() => {
  toasts = {
    success: vi.spyOn(toast, 'success').mockImplementation(() => {}),
    error: vi.spyOn(toast, 'error').mockImplementation(() => {}),
  };
});
afterEach(() => vi.restoreAllMocks());

describe('grid toolbar tools', () => {
  it('an action node renders the same button the action had without toolbar', () => {
    const plain = setup(base);
    const before = screen.getByRole('button', { name: '同步庫存' }).outerHTML;
    expect(toolbarControls()).toEqual([
      '調整順序',
      '同步庫存',
      '匯入預設值',
      '寫備註',
      '匯出 Excel',
    ]);
    plain.unmount();
    setup({ ...base, toolbar: [{ type: 'action', key: 'sync' }] });
    expect(screen.getByRole('button', { name: '同步庫存' }).outerHTML).toBe(before);
    // Only the actions the toolbar names are drawn.
    expect(toolbarControls()).toEqual(['調整順序', '同步庫存', '匯出 Excel']);
  });

  it('draws 「調整順序」 first, then the tools in declared order, then export', () => {
    setup({
      ...base,
      toolbar: [
        { type: 'button', label: '新增問答', href: '/admin/qas/create?order_id=1' },
        { type: 'action', key: 'sync' },
        {
          type: 'dialogForm',
          trigger: { label: '上傳物流單' },
          url: '/admin/orders/shipping-form',
        },
        {
          type: 'dropdown',
          trigger: { label: '＋新增' },
          items: [{ type: 'link', label: '紅利點數', href: '/admin/points/create?type=bonus' }],
        },
      ],
    });
    expect(toolbarControls()).toEqual([
      '調整順序',
      '新增問答',
      '同步庫存',
      '上傳物流單',
      '＋新增',
      '匯出 Excel',
    ]);
  });

  it('a dropdown holds links and actions; an action runs the existing confirm flow and reloads in place', async () => {
    const url = '/admin/orders?filter[status]=paid&page=2#tabs=second';
    const { user, adapter } = setup(
      {
        ...base,
        toolbar: [
          {
            type: 'dropdown',
            trigger: { label: '＋新增' },
            items: [
              { type: 'link', label: '紅利點數', href: '/admin/points/create?type=bonus' },
              { type: 'divider' },
              { type: 'action', key: 'import-defaults' },
            ],
          },
        ],
      },
      url,
    );
    await user.click(screen.getByRole('button', { name: '＋新增' }));
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual([
      '紅利點數',
      '匯入預設值',
    ]);
    await user.click(screen.getByRole('menuitem', { name: '匯入預設值' }));
    const confirm = await screen.findByRole('alertdialog', { name: '匯入預設值？' });
    await user.click(within(confirm).getByRole('button', { name: '匯入' }));
    await waitFor(() => expect(reloads(adapter)).toEqual([[{ only: ['envelope'] }]]));
    expect(requests(adapter)).toEqual([
      expect.objectContaining({
        method: 'post',
        url: '/admin/orders/_brume/actions/import-defaults',
        body: { target: 'tool', ids: [] },
      }),
    ]);
    expect(toasts.success).toHaveBeenCalledWith('完成');
    // The reload keeps the address: no visit, query and hash untouched.
    expect(adapter.calls.some((c) => c.fn === 'visit')).toBe(false);
    expect(adapter.currentUrl()).toBe(url);
  });

  it('dropdown link items are real links: same-origin visits in-app, newTab opens natively', async () => {
    const { user, adapter } = setup({
      ...base,
      toolbar: [
        {
          type: 'dropdown',
          trigger: { label: '＋新增' },
          items: [
            { type: 'link', label: '紅利點數', href: '/admin/points/create?type=bonus' },
            { type: 'link', label: '月報', href: '/admin/reports/monthly', newTab: true },
            { type: 'link', label: '壞連結', href: 'javascript:alert(1)' },
          ],
        },
      ],
    });
    await user.click(screen.getByRole('button', { name: '＋新增' }));
    const points = screen.getByRole('menuitem', { name: '紅利點數' });
    expect(points.tagName).toBe('A');
    expect(points.getAttribute('href')).toBe('/admin/points/create?type=bonus');
    const report = screen.getByRole('menuitem', { name: '月報' });
    expect(report.tagName).toBe('A');
    expect(report.getAttribute('target')).toBe('_blank');
    expect(report.getAttribute('rel')).toBe('noopener noreferrer');
    const bad = screen.getByRole('menuitem', { name: '壞連結' });
    expect(bad.tagName).not.toBe('A');
    expect(bad.getAttribute('aria-disabled')).toBe('true');
    await user.click(points);
    await waitFor(() =>
      expect(adapter.calls.filter((c) => c.fn === 'visit').map((c) => c.args[0])).toEqual([
        '/admin/points/create?type=bonus',
      ]),
    );
  });

  it.each([
    ['confirmed', '匯入'],
    ['cancelled', '取消'],
  ])(
    'a dropdown action whose confirm is %s hands focus back to the dropdown trigger',
    async (_, button) => {
      const { user } = setup({
        ...base,
        toolbar: [
          {
            type: 'dropdown',
            trigger: { label: '＋新增' },
            items: [{ type: 'action', key: 'import-defaults' }],
          },
        ],
      });
      await user.click(screen.getByRole('button', { name: '＋新增' }));
      await user.click(screen.getByRole('menuitem', { name: '匯入預設值' }));
      const confirm = await screen.findByRole('alertdialog', { name: '匯入預設值？' });
      await user.click(within(confirm).getByRole('button', { name: button }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('button', { name: '＋新增' })),
      );
    },
  );

  it('a dropdown action with a form opens the action form dialog and posts its input', async () => {
    const { user, adapter } = setup({
      ...base,
      toolbar: [
        {
          type: 'dropdown',
          trigger: { label: '更多' },
          items: [{ type: 'action', key: 'note' }],
        },
      ],
    });
    await user.click(screen.getByRole('button', { name: '更多' }));
    await user.click(screen.getByRole('menuitem', { name: '寫備註' }));
    const dialog = await screen.findByRole('dialog', { name: '寫備註' });
    await user.type(within(dialog).getByLabelText('內容'), 'hi');
    await user.click(within(dialog).getByRole('button', { name: '送出' }));
    await waitFor(() => expect(reloads(adapter)).toEqual([[{ only: ['envelope'] }]]));
    expect(requests(adapter)[0]).toMatchObject({
      method: 'post',
      url: '/admin/orders/_brume/actions/note',
      body: { target: 'tool', ids: [], input: { body: 'hi' } },
    });
  });

  it('a dropdown action with confirm and form asks first: cancel aborts, confirm opens the form; focus ends on the trigger', async () => {
    const remark: ActionDef = {
      key: 'remark',
      label: '寫給客戶',
      confirm: { title: '要通知客戶嗎？', confirmLabel: '繼續' },
      form: {
        title: '通知內容',
        fields: [
          {
            type: 'text',
            name: 'body',
            label: '內容',
            required: true,
            rules: [{ rule: 'required', message: '請填寫內容。' }],
          },
        ],
        submitLabel: '送出',
      },
    };
    const { user, adapter } = setup({
      ...base,
      actions: { ...base.actions, tools: [...base.actions.tools, remark] },
      toolbar: [
        {
          type: 'dropdown',
          trigger: { label: '更多' },
          items: [{ type: 'action', key: 'remark' }],
        },
      ],
    });
    const trigger = screen.getByRole('button', { name: '更多' });
    // Cancel the confirm: no form, nothing sent, focus back on the trigger.
    await user.click(trigger);
    await user.click(screen.getByRole('menuitem', { name: '寫給客戶' }));
    let confirm = await screen.findByRole('alertdialog', { name: '要通知客戶嗎？' });
    expect(screen.queryByRole('dialog', { name: '通知內容' })).toBeNull();
    await user.click(within(confirm).getByRole('button', { name: '取消' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.queryByRole('dialog', { name: '通知內容' })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(requests(adapter)).toEqual([]);
    // Confirm: the form opens on its first field, untouched, and stays there.
    await user.click(trigger);
    await user.click(screen.getByRole('menuitem', { name: '寫給客戶' }));
    confirm = await screen.findByRole('alertdialog', { name: '要通知客戶嗎？' });
    await user.click(within(confirm).getByRole('button', { name: '繼續' }));
    const dialog = await screen.findByRole('dialog', { name: '通知內容' });
    const field = within(dialog).getByLabelText(/^內容/);
    await waitFor(() => expect(document.activeElement).toBe(field));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.activeElement).toBe(field);
    expect(dialog.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0);
    await user.type(field, 'hi');
    await user.click(within(dialog).getByRole('button', { name: '送出' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '通知內容' })).toBeNull());
    expect(requests(adapter)).toEqual([
      expect.objectContaining({
        url: '/admin/orders/_brume/actions/remark',
        body: { target: 'tool', ids: [], input: { body: 'hi' } },
      }),
    ]);
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('an action key the page does not have, or a page without an action endpoint, draws nothing for it', () => {
    setup({
      ...base,
      endpoints: {},
      toolbar: [
        { type: 'action', key: 'sync' },
        {
          type: 'dropdown',
          trigger: { label: '更多' },
          items: [
            { type: 'link', label: '紅利點數', href: '/admin/points' },
            { type: 'action', key: 'sync' },
          ],
        },
      ],
    });
    expect(screen.queryByRole('button', { name: '同步庫存' })).toBeNull();
    expect(screen.getByRole('button', { name: '更多' })).toBeTruthy();
  });

  it('modal (static and lazy), dialogForm and dialogTable open the page dialogs', async () => {
    const { user, adapter } = setup({
      ...base,
      toolbar: [
        {
          type: 'modal',
          trigger: { label: '說明' },
          title: '匯入格式',
          children: [{ type: 'text', text: '每列一筆' }],
        },
        {
          type: 'modal',
          trigger: { label: '線上說明' },
          title: '線上說明',
          lazyUrl: '/admin/orders/help',
        },
        {
          type: 'dialogTable',
          trigger: { label: '匯入紀錄' },
          title: '最近的匯入',
          url: '/admin/orders/imports',
        },
        {
          type: 'dialogForm',
          trigger: { label: '上傳物流單' },
          url: '/admin/orders/shipping-form',
        },
      ],
    });
    expect(requests(adapter)).toHaveLength(0);

    const help = screen.getByRole('button', { name: '說明' });
    await user.click(help);
    expect((await screen.findByRole('dialog', { name: '匯入格式' })).textContent).toContain(
      '每列一筆',
    );
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(help);

    await user.click(screen.getByRole('button', { name: '線上說明' }));
    await screen.findByText('延遲載入的說明');
    expect(requests(adapter)[0]?.headers?.[FRAGMENT_HEADER]).toBe('1');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(screen.getByRole('button', { name: '匯入紀錄' }));
    expect((await screen.findByRole('dialog', { name: '最近的匯入' })).textContent).toContain(
      '第一批匯入',
    );
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(screen.getByRole('button', { name: '上傳物流單' }));
    await user.type(await screen.findByLabelText('單號'), 'SF-1');
    await user.click(screen.getByRole('button', { name: '上傳' }));
    await waitFor(() => expect(reloads(adapter)).toEqual([[{ only: ['envelope'] }]]));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(adapter.calls.some((c) => c.fn === 'visit')).toBe(false);
  });

  it('a toolbar button with an unsafe href is not drawn; strings stay text', () => {
    setup({
      ...base,
      toolbar: [
        { type: 'button', label: '<img src=x onerror=alert(1)>', href: '/admin/a' },
        { type: 'button', label: '壞', href: 'javascript:alert(1)' },
        { type: 'button', label: '別站', href: '//evil.example/x' },
      ],
    });
    expect(screen.getByRole('link', { name: '<img src=x onerror=alert(1)>' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: '壞' })).toBeNull();
    expect(screen.queryByRole('link', { name: '別站' })).toBeNull();
    expect(document.querySelector('img')).toBeNull();
  });
});

describe('button icon', () => {
  const iconFirst = (link: HTMLElement) => {
    const icon = link.querySelector('svg');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(icon?.nextSibling?.textContent).toBe('新增問答');
  };

  it('shows the icon before the label in a Grid toolbar', () => {
    setup({
      ...base,
      toolbar: [{ type: 'button', label: '新增問答', href: '/admin/qas/create', icon: 'plus' }],
    });
    iconFirst(screen.getByRole('link', { name: '新增問答' }));
  });

  it('shows the icon before the label on a page', () => {
    const page: CustomPage = {
      type: 'page',
      title: 'Dash',
      body: [{ type: 'button', label: '新增問答', href: '/admin/qas/create', icon: 'plus' }],
    };
    renderWithBrume(<CustomPageView page={page} />);
    iconFirst(screen.getByRole('link', { name: '新增問答' }));
  });
});
