import type { HttpRequest, HttpResponse } from '@brume-ui/brume-react';
import type { FieldDef } from '@brume-ui/brume-schema';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeStructural, submitValues } from '../structural';
import { validateField } from '../validate';
import { setup } from './test-utils';

afterEach(() => vi.unstubAllGlobals());

const options = [
  { label: 'North', value: 'n', depth: 0 },
  { label: 'Taipei', value: 't', depth: 1 },
  { label: 'South', value: 's', depth: 0 },
];
const tree: Extract<FieldDef, { type: 'tree' }> = {
  type: 'tree',
  name: 'value',
  label: 'Regions',
  mode: 'leaves',
  treeUrl: '/regions',
  options: [],
  dialog: true,
  searchable: true,
};
const ok = (data: unknown): HttpResponse => ({ status: 200, data });
const whole = () => ok({ options });
/** Two pages: North + Taipei, then South. `q` filters by label. */
const paged = (req: HttpRequest) => {
  const q = String(req.query?.q ?? '').toLowerCase();
  if (q)
    return ok({
      options: options.filter((o) => o.label.toLowerCase().includes(q) && o.depth === 0),
      hasMore: false,
    });
  const second = req.query?.page === '2';
  return ok({ options: second ? options.slice(2) : options.slice(0, 2), hasMore: !second });
};
const requests = (adapter: ReturnType<typeof setup>['adapter']) =>
  adapter.calls.filter((c) => c.fn === 'request').map((c) => c.args[0] as HttpRequest);

it('loads a scoped tree on open, cancels changes and preserves selections during search', async () => {
  const user = userEvent.setup();
  const { onChange, adapter } = setup(tree, { value: ['s'] }, { respond: whole });
  expect(requests(adapter)).toEqual([]);
  const opener = screen.getByRole('button', { name: /Regions/ });
  await user.click(opener);
  await user.click(await screen.findByRole('treeitem', { name: /North/ }));
  await user.keyboard('{Escape}');
  expect(onChange).not.toHaveBeenCalled();
  await user.click(opener);
  await user.type(await screen.findByRole('searchbox'), 'Tai');
  await user.click(screen.getByRole('button', { name: 'Taipei' }));
  expect(document.activeElement).toBe(screen.getByRole('treeitem', { name: /Taipei/ }));
  await user.keyboard(' ');
  await user.click(screen.getByRole('button', { name: /Apply|套用/ }));
  expect(onChange).toHaveBeenCalledWith(['t', 's']);
});

it('preserves selected ids outside the current remote branch', async () => {
  const user = userEvent.setup();
  const { onChange } = setup(
    { ...tree, mode: 'independent' },
    { value: ['t'] },
    { respond: paged },
  );
  await user.click(screen.getByRole('button', { name: /Regions/ }));
  await user.click(await screen.findByRole('button', { name: /Next|下一頁/ }));
  await user.click(await screen.findByRole('treeitem', { name: /South/ }));
  await user.click(screen.getByRole('button', { name: /Apply|套用/ }));
  expect(onChange).toHaveBeenCalledWith(['t', 's']);
});

describe('remote requests', () => {
  it('go through the adapter, never a bare fetch', async () => {
    const fetched = vi.fn();
    vi.stubGlobal('fetch', fetched);
    const { adapter } = setup(tree, { value: [] }, { respond: whole });
    await userEvent.click(screen.getByRole('button', { name: /Regions/ }));
    await screen.findByRole('treeitem', { name: /North/ });
    expect(fetched).not.toHaveBeenCalled();
    const [request] = requests(adapter);
    expect(request).toMatchObject({ method: 'get', url: '/regions' });
    expect(request?.signal).toBeInstanceOf(AbortSignal);
  });

  it('send the search term and the page once the endpoint pages', async () => {
    const user = userEvent.setup();
    const { adapter } = setup(tree, { value: [] }, { respond: paged });
    await user.click(screen.getByRole('button', { name: /Regions/ }));
    await user.click(await screen.findByRole('button', { name: '下一頁' }));
    await screen.findByRole('treeitem', { name: /South/ });
    expect(requests(adapter).at(-1)?.query).toEqual({ page: '2' });
    expect((screen.getByRole('button', { name: '下一頁' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    await user.click(screen.getByRole('button', { name: '上一頁' }));
    await screen.findByRole('treeitem', { name: /North/ });
    await user.type(screen.getByRole('searchbox'), 'sou');
    await waitFor(() => expect(requests(adapter).at(-1)?.query).toEqual({ q: 'sou' }));
    await screen.findByRole('treeitem', { name: /South/ });
    expect(screen.queryByRole('treeitem', { name: /North/ })).toBeNull();
  });

  it.each([
    ['a failed status', { status: 500, data: {} }],
    ['a network error', { status: 0, data: { message: 'offline' } }],
    ['a malformed tree', ok({ options: [{ value: 'a', label: 'A', depth: 1 }] })],
    ['a non-tree body', ok({ options: 'nope' })],
  ])('show the load error for %s and keep Apply off', async (_name, response) => {
    const { onChange } = setup(tree, { value: ['s'] }, { respond: () => response });
    await userEvent.click(screen.getByRole('button', { name: /Regions/ }));
    expect((await screen.findByText('載入失敗')).getAttribute('role')).toBe('status');
    expect((screen.getByRole('button', { name: '套用' }) as HTMLButtonElement).disabled).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('refuse a URL that leaves the origin', async () => {
    const { adapter } = setup({ ...tree, treeUrl: '/\\evil.example/tree' }, { value: [] });
    await userEvent.click(screen.getByRole('button', { name: /Regions/ }));
    await screen.findByText('載入失敗');
    expect(requests(adapter)).toEqual([]);
  });
});

describe('dialog trigger', () => {
  it('counts the selection and carries the field id', () => {
    setup(tree, { value: ['t', 's'] });
    const opener = screen.getByRole('button', { name: '選擇 Regions (2)' });
    expect(opener.id).toBe('field-value');
    expect(opener.getAttribute('aria-invalid')).toBeNull();
    expect(opener.getAttribute('aria-describedby')).toBeNull();
  });

  it('is marked invalid and described by the error while the dialog is closed', async () => {
    setup(
      tree,
      { value: [], invalid: true, describedBy: 'field-value-error', errors: { '': ['必填'] } },
      { respond: whole },
    );
    const opener = screen.getByRole('button', { name: /Regions/ });
    expect(opener.getAttribute('aria-invalid')).toBe('true');
    expect(opener.getAttribute('aria-describedby')).toBe('field-value-error');
    await userEvent.click(opener);
    await screen.findByRole('treeitem', { name: /North/ });
    // One element per id: the tree inside the dialog does not reuse the trigger's.
    expect(document.querySelectorAll('#field-value')).toHaveLength(1);
  });

  it('applies through onBlur so the field validates', async () => {
    const { onBlur, onChange } = setup(tree, { value: [] }, { respond: whole });
    await userEvent.click(screen.getByRole('button', { name: /Regions/ }));
    await userEvent.click(await screen.findByRole('treeitem', { name: /South/ }));
    await userEvent.click(screen.getByRole('button', { name: '套用' }));
    expect(onChange).toHaveBeenCalledWith(['s']);
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['en', 'Select Regions (1)', 'Search', 'Apply'],
    ['zh-CN', '选择 Regions (1)', '搜索', '应用'],
  ] as const)('speaks %s from the catalog', async (locale, select, search, apply) => {
    setup(tree, { value: ['s'] }, { respond: whole, locale });
    await userEvent.click(screen.getByRole('button', { name: select }));
    await screen.findByRole('treeitem', { name: /North/ });
    expect(screen.getByRole('searchbox', { name: search })).toBeTruthy();
    expect(screen.getByRole('button', { name: apply })).toBeTruthy();
  });
});

describe('read-only', () => {
  it('shows the labels of a local tree', () => {
    setup(
      { ...tree, treeUrl: undefined, options, dialog: false },
      { value: ['t', 's'], readOnly: true },
    );
    expect(screen.getByText('Taipei、South')).toBeTruthy();
  });

  it('resolves the labels of a remote tree through the adapter', async () => {
    const { adapter } = setup(tree, { value: ['t', 's'], readOnly: true }, { respond: whole });
    expect(await screen.findByText('Taipei、South')).toBeTruthy();
    expect(requests(adapter)).toHaveLength(1);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('follows pages only until every selected id has a label', async () => {
    const { adapter } = setup(tree, { value: ['s'], readOnly: true }, { respond: paged });
    expect(await screen.findByText('South')).toBeTruthy();
    expect(requests(adapter).map((r) => r.query)).toEqual([{}, { page: '2' }]);
  });

  it('stops at the first page when it already names everything', async () => {
    const { adapter } = setup(tree, { value: ['t'], readOnly: true }, { respond: paged });
    expect(await screen.findByText('Taipei')).toBeTruthy();
    expect(requests(adapter)).toHaveLength(1);
  });

  it('keeps an id the tree no longer has, and asks for nothing without a selection', async () => {
    const first = setup(tree, { value: ['gone', 's'], readOnly: true }, { respond: whole });
    expect(await screen.findByText('gone、South')).toBeTruthy();
    first.unmount();
    const { adapter } = setup(tree, { value: [], readOnly: true }, { respond: whole });
    expect(screen.getByText('—')).toBeTruthy();
    expect(requests(adapter)).toEqual([]);
  });

  it('falls back to the ids with a retry when the labels cannot be loaded', async () => {
    let fail = true;
    setup(
      tree,
      { value: ['t'], readOnly: true },
      { respond: () => (fail ? { status: 500, data: {} } : whole()) },
    );
    const retry = await screen.findByRole('button', { name: '重試' });
    expect(screen.getByText('t')).toBeTruthy();
    fail = false;
    await userEvent.click(retry);
    expect(await screen.findByText('Taipei')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '重試' })).toBeNull();
  });
});

describe('a remote tree value on submit', () => {
  // The browser holds one page of the tree at most, so only the server can canonicalise it.
  it('is sent as selected instead of being emptied against the empty local options', () => {
    expect(normalizeStructural(tree, ['t', 's'])).toEqual(['t', 's']);
    expect(normalizeStructural({ ...tree, treeUrl: undefined }, ['t', 's'])).toEqual([]);
    const fields = [{ path: 'value', def: tree, active: true }];
    expect(submitValues(fields, { value: ['n', 's'] })).toEqual({ value: ['n', 's'] });
  });

  it('still fails required when empty, and a wrong shape is left for the server to reject', () => {
    const required = { ...tree, rules: [{ rule: 'required' as const, message: '必填' }] };
    expect(validateField(required, [])?.message).toBe('必填');
    expect(validateField(required, ['s'])).toBeNull();
    expect(normalizeStructural(tree, 'n,s')).toBe('n,s');
    expect(normalizeStructural(tree, ['n', 3])).toEqual(['n', 3]);
  });
});
