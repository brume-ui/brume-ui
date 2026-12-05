import type { HttpRequest, HttpResponse } from '@brume-ui/brume-react';
import type { CustomPage, FieldDef, FormPage, PageNode } from '@brume-ui/brume-schema';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithBrume } from '../test-utils';
import { CustomPageView } from './custom-page';

const text = (name: string, label = 'Name'): FieldDef => ({ type: 'text', name, label });

function form(formId: string, fields: FieldDef[] = [text('name')], extra: Partial<FormPage> = {}) {
  const page: FormPage = {
    type: 'form',
    title: `Form ${formId}`,
    name: formId,
    formId,
    mode: 'create',
    form: { layout: 'stacked', nodes: fields.map((field) => ({ type: 'field', field })) },
    values: {},
    submit: { method: 'post', url: `/forms/${formId}`, label: `Save ${formId}` },
    after: { options: ['list'], default: 'list' },
    presentation: 'page',
    size: 'md',
    ...extra,
  } as FormPage;
  return page;
}
const pageOf = (body: PageNode[]): CustomPage => ({ type: 'page', title: 'Dash', body });
const node = (f: FormPage): PageNode => ({ type: 'form', form: f });
const ok = (extra = {}): HttpResponse => ({
  status: 200,
  data: { id: 1, urls: { edit: '/e' }, ...extra },
});
const requests = (calls: Array<{ fn: string; args: unknown[] }>) =>
  calls.filter((c) => c.fn === 'request').map((c) => c.args[0] as HttpRequest);

describe('embedded forms', () => {
  it('keeps two same-named fields apart: errors, typed values, ids and the page URL', async () => {
    const user = userEvent.setup();
    const { adapter } = renderWithBrume(
      <CustomPageView page={pageOf([node(form('a')), node(form('b'))])} />,
      {
        url: '/admin/dash?q=1#tabs=x',
        respond: (req) =>
          req.url === '/forms/a'
            ? { status: 422, data: { errors: { name: ['Name is taken'] } } }
            : ok(),
      },
    );
    const a = screen.getByRole('group', { name: 'Form a' });
    const b = screen.getByRole('group', { name: 'Form b' });
    const inputA = within(a).getByLabelText('Name') as HTMLInputElement;
    const inputB = within(b).getByLabelText('Name') as HTMLInputElement;
    expect(inputA.id).not.toBe('');
    expect(inputA.id).not.toBe(inputB.id);
    await user.type(inputB, 'typed in b');
    await user.type(inputA, 'bad');
    await user.click(within(a).getByRole('button', { name: 'Save a' }));
    await waitFor(() => expect(within(a).getAllByText('Name is taken').length).toBeGreaterThan(0));
    expect(within(b).queryByText('Name is taken')).toBeNull();
    expect(inputB.value).toBe('typed in b');
    expect(inputA.value).toBe('bad');
    expect(adapter.currentUrl()).toBe('/admin/dash?q=1#tabs=x');
    expect(adapter.calls.some((c) => c.fn === 'visit' || c.fn === 'reload')).toBe(false);
    const sent = requests(adapter.calls);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ method: 'post', url: '/forms/a' });
    // a label click reaches its own input only
    await user.click(within(b).getByText('Name'));
    expect(document.activeElement).toBe(inputB);
  });

  it('reloads the page envelope after a success without a server redirect', async () => {
    const user = userEvent.setup();
    const { adapter } = renderWithBrume(<CustomPageView page={pageOf([node(form('a'))])} />, {
      respond: () => ok(),
    });
    await user.type(screen.getByLabelText('Name'), 'x');
    await user.click(screen.getByRole('button', { name: 'Save a' }));
    await waitFor(() =>
      expect(adapter.calls.filter((c) => c.fn === 'reload').map((c) => c.args)).toEqual([
        [{ only: ['envelope'] }],
      ]),
    );
    expect(adapter.calls.some((c) => c.fn === 'visit')).toBe(false);
    // saved values are the new baseline: the form is no longer dirty
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
  });

  it('follows the server redirect instead of reloading; an unsafe one reloads instead', async () => {
    const user = userEvent.setup();
    let redirect = '/admin/done';
    const { adapter } = renderWithBrume(<CustomPageView page={pageOf([node(form('a'))])} />, {
      respond: () => ok({ feedback: { redirect } }),
    });
    await user.click(screen.getByRole('button', { name: 'Save a' }));
    await waitFor(() => expect(adapter.calls.some((c) => c.fn === 'visit')).toBe(true));
    expect(adapter.calls.find((c) => c.fn === 'visit')?.args[0]).toBe('/admin/done');
    expect(adapter.calls.some((c) => c.fn === 'reload')).toBe(false);
    redirect = 'javascript:alert(1)';
    await user.click(screen.getByRole('button', { name: 'Save a' }));
    await waitFor(() => expect(requests(adapter.calls)).toHaveLength(2));
    // The save succeeded: the page shows the new data rather than nothing happening.
    await waitFor(() => expect(adapter.calls.some((c) => c.fn === 'reload')).toBe(true));
    expect(adapter.calls.filter((c) => c.fn === 'visit')).toHaveLength(1);
  });

  describe('followAfter', () => {
    const follow = (f: FormPage): PageNode => ({ type: 'form', form: f, followAfter: true });
    const saveTo = (value: FormPage['after']['default'], extra: Partial<FormPage> = {}) =>
      form('a', [text('name')], { after: { options: [value], default: value }, ...extra });
    const saveWith = async (
      body: PageNode,
      response: HttpResponse,
      url = '/admin/categories?sort=name#tabs=b',
    ) => {
      const user = userEvent.setup();
      const rendered = renderWithBrume(<CustomPageView page={pageOf([body])} />, {
        url,
        respond: () => response,
      });
      await user.click(screen.getByRole('button', { name: 'Save a' }));
      await waitFor(() =>
        expect(rendered.adapter.calls.some((c) => c.fn === 'visit' || c.fn === 'reload')).toBe(
          true,
        ),
      );
      await act(async () => {});
      return rendered.adapter.calls
        .filter((c) => c.fn === 'visit' || c.fn === 'reload')
        .map((c) => (c.fn === 'visit' ? `visit ${c.args[0]}` : 'reload'));
    };

    it('visits urls[after.default] instead of reloading', async () => {
      expect(await saveWith(follow(saveTo('edit')), ok({ urls: { edit: '/e/1' } }))).toEqual([
        'visit /e/1',
      ]);
    });

    it('after list uses urls.list, then the form’s listUrl', async () => {
      expect(
        await saveWith(follow(saveTo('list')), ok({ urls: { edit: '/e', list: '/l' } })),
      ).toEqual(['visit /l']);
      cleanup();
      expect(
        await saveWith(follow(saveTo('list', { listUrl: '/list' })), ok({ urls: { edit: '/e' } })),
      ).toEqual(['visit /list']);
    });

    it('a server redirect still wins', async () => {
      expect(
        await saveWith(
          follow(saveTo('edit')),
          ok({ urls: { edit: '/e' }, feedback: { redirect: '/r' } }),
        ),
      ).toEqual(['visit /r']);
    });

    it('without the flag the page reloads', async () => {
      expect(await saveWith(node(saveTo('edit')), ok({ urls: { edit: '/e/1' } }))).toEqual([
        'reload',
      ]);
    });

    it('an unsafe or missing target reloads', async () => {
      expect(
        await saveWith(follow(saveTo('edit')), ok({ urls: { edit: 'javascript:alert(1)' } })),
      ).toEqual(['reload']);
      cleanup();
      expect(await saveWith(follow(saveTo('view')), ok({ urls: { edit: '/e' } }))).toEqual([
        'reload',
      ]);
    });

    it('a target that is the current page (path and query) reloads', async () => {
      expect(
        await saveWith(
          follow(saveTo('list')),
          ok({ urls: { edit: '/e', list: '/admin/categories?sort=name' } }),
        ),
      ).toEqual(['reload']);
    });
  });

  describe('while the reload is awaited', () => {
    it('the fields are disabled, and focus lands on the first field of the new form', async () => {
      const user = userEvent.setup();
      const { adapter, rerender } = renderWithBrume(
        <CustomPageView page={pageOf([node(form('a', [text('name'), text('code', 'Code')]))])} />,
        { respond: () => ok() },
      );
      await user.type(screen.getByLabelText('Code'), 'x{Enter}');
      await waitFor(() => expect(adapter.calls.some((c) => c.fn === 'reload')).toBe(true));
      expect(screen.getByLabelText('Name').matches(':disabled')).toBe(true);
      expect(screen.getByLabelText('Code').matches(':disabled')).toBe(true);
      rerender(
        <CustomPageView page={pageOf([node(form('a', [text('name'), text('code', 'Code')]))])} />,
      );
      const name = screen.getByLabelText('Name') as HTMLInputElement;
      expect(name.matches(':disabled')).toBe(false);
      expect(document.activeElement).toBe(name);
    });

    it('focus that moved elsewhere meanwhile is left alone', async () => {
      const user = userEvent.setup();
      const { adapter, rerender } = renderWithBrume(
        <>
          <button type="button">elsewhere</button>
          <CustomPageView page={pageOf([node(form('a'))])} />
        </>,
        { respond: () => ok() },
      );
      await user.type(screen.getByLabelText('Name'), 'x{Enter}');
      await waitFor(() => expect(adapter.calls.some((c) => c.fn === 'reload')).toBe(true));
      screen.getByRole('button', { name: 'elsewhere' }).focus();
      rerender(
        <>
          <button type="button">elsewhere</button>
          <CustomPageView page={pageOf([node(form('a'))])} />
        </>,
      );
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'elsewhere' }));
    });

    it('a reload that never lands stops being awaited: later refreshes keep what was typed', async () => {
      const user = userEvent.setup();
      const { adapter, rerender } = renderWithBrume(
        <CustomPageView page={pageOf([node(form('a'))])} />,
        { respond: () => ok(), requestTimeoutMs: 40 },
      );
      const input = () => screen.getByLabelText('Name') as HTMLInputElement;
      await user.type(input(), 'first{Enter}');
      await waitFor(() => expect(adapter.calls.some((c) => c.fn === 'reload')).toBe(true));
      expect(input().matches(':disabled')).toBe(true);
      await waitFor(() => expect(input().matches(':disabled')).toBe(false));
      expect(document.activeElement).toBe(input());
      await user.clear(input());
      await user.type(input(), 'second');
      // An unrelated envelope refresh (a Grid sort) brings the same form again.
      rerender(<CustomPageView page={pageOf([node(form('a'))])} />);
      expect(input().value).toBe('second');
    });
  });

  it('draws no sticky save bar and asks before closing the tab only while dirty', async () => {
    const user = userEvent.setup();
    const { container } = renderWithBrume(<CustomPageView page={pageOf([node(form('a'))])} />);
    expect(container.querySelector('[class*="sticky"]')).toBeNull();
    expect(screen.queryByText('放棄變更')).toBeNull();
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);
    await user.type(screen.getByLabelText('Name'), 'x');
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });

  it('one form being dirty does not mark an untouched sibling dirty after it is saved', async () => {
    const user = userEvent.setup();
    renderWithBrume(<CustomPageView page={pageOf([node(form('a')), node(form('b'))])} />, {
      respond: () => ok(),
    });
    await user.type(
      within(screen.getByRole('group', { name: 'Form a' })).getByLabelText('Name'),
      'x',
    );
    await user.click(screen.getByRole('button', { name: 'Save a' }));
    await waitFor(() => {
      const e = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(false);
    });
  });

  it('keeps typed values when the same form arrives again in a refreshed envelope', async () => {
    const user = userEvent.setup();
    const { rerender } = renderWithBrume(<CustomPageView page={pageOf([node(form('a'))])} />);
    await user.type(screen.getByLabelText('Name'), 'mine');
    rerender(
      <CustomPageView
        page={pageOf([node(form('a', [text('name')], { values: { name: 'server' } }))])}
      />,
    );
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('mine');
  });

  it('uses the form’s own endpoints for remote options and uploads, not the page URL', async () => {
    const fields: FieldDef[] = [
      { type: 'select', name: 'cat', label: 'Category', remote: { url: '/forms/a/options' } },
      {
        type: 'upload',
        name: 'files',
        label: 'Files',
        kind: 'file',
        multiple: true,
        accept: [],
        maxSize: 1000,
        sortable: false,
      } as FieldDef,
    ];
    const respond = vi.fn((req: HttpRequest): HttpResponse => {
      if (req.url === '/forms/a/upload')
        return {
          status: 200,
          data: { token: 't', name: 'f.txt', size: 1, mime: 'text/plain', expiresAt: 'x' },
        };
      return { status: 200, data: { options: [] } };
    });
    const { container, adapter } = renderWithBrume(
      <CustomPageView page={pageOf([node(form('a', fields, { uploadUrl: '/forms/a/upload' }))])} />,
      { url: '/admin/somewhere-else', respond },
    );
    fireEvent.click(screen.getByRole('combobox', { name: 'Category' }));
    await waitFor(() =>
      expect(requests(adapter.calls).some((r) => r.url === '/forms/a/options')).toBe(true),
    );
    fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, {
      target: { files: [new File(['a'], 'f.txt')] },
    });
    await waitFor(() =>
      expect(requests(adapter.calls).some((r) => r.url === '/forms/a/upload')).toBe(true),
    );
    for (const r of requests(adapter.calls)) expect(r.url).not.toContain('somewhere-else');
  });

  it('a saved create form shows its defaults again after the reload, with one request', async () => {
    const user = userEvent.setup();
    const { adapter, rerender } = renderWithBrume(
      <CustomPageView page={pageOf([node(form('a'))])} />,
      { respond: () => ok() },
    );
    const input = () => screen.getByLabelText('Name') as HTMLInputElement;
    await user.type(input(), 'first');
    await user.click(screen.getByRole('button', { name: 'Save a' }));
    await waitFor(() => expect(adapter.calls.some((c) => c.fn === 'reload')).toBe(true));
    // not before the reload has delivered the new schema
    expect(input().value).toBe('first');
    rerender(<CustomPageView page={pageOf([node(form('a'))])} />);
    expect(input().value).toBe('');
    expect(requests(adapter.calls)).toHaveLength(1);
  });

  it('a saved edit form shows the reloaded, normalised values', async () => {
    const user = userEvent.setup();
    const edit = (value: string) =>
      form('a', [text('name')], { mode: 'edit', values: { name: value } });
    const { adapter, rerender } = renderWithBrume(
      <CustomPageView page={pageOf([node(edit('old'))])} />,
      { respond: () => ok() },
    );
    const input = () => screen.getByLabelText('Name') as HTMLInputElement;
    await user.clear(input());
    await user.type(input(), '  typed  ');
    await user.click(screen.getByRole('button', { name: 'Save a' }));
    await waitFor(() => expect(adapter.calls.some((c) => c.fn === 'reload')).toBe(true));
    expect(input().value).toBe('  typed  ');
    rerender(<CustomPageView page={pageOf([node(edit('typed'))])} />);
    expect(input().value).toBe('typed');
  });

  it('only the saved form remounts; a sibling keeps its typed value', async () => {
    const user = userEvent.setup();
    const { adapter, rerender } = renderWithBrume(
      <CustomPageView page={pageOf([node(form('a')), node(form('b'))])} />,
      { respond: () => ok() },
    );
    const a = screen.getByRole('group', { name: 'Form a' });
    const b = screen.getByRole('group', { name: 'Form b' });
    await user.type(within(a).getByLabelText('Name'), 'x');
    await user.type(within(b).getByLabelText('Name'), 'keep me');
    await user.click(within(a).getByRole('button', { name: 'Save a' }));
    await waitFor(() => expect(adapter.calls.some((c) => c.fn === 'reload')).toBe(true));
    rerender(<CustomPageView page={pageOf([node(form('a')), node(form('b'))])} />);
    const a2 = screen.getByRole('group', { name: 'Form a' });
    const b2 = screen.getByRole('group', { name: 'Form b' });
    expect((within(a2).getByLabelText('Name') as HTMLInputElement).value).toBe('');
    expect((within(b2).getByLabelText('Name') as HTMLInputElement).value).toBe('keep me');
  });

  describe('Enter', () => {
    const setup = () =>
      renderWithBrume(
        <CustomPageView
          page={pageOf([
            node(
              form('a', [
                text('name'),
                { type: 'textarea', name: 'bio', label: 'Bio' } as FieldDef,
              ]),
            ),
          ])}
        />,
        { respond: () => ok() },
      );

    it('in a single-line input submits once', async () => {
      const user = userEvent.setup();
      const { adapter } = setup();
      await user.type(screen.getByLabelText('Name'), 'x{Enter}');
      await waitFor(() => expect(requests(adapter.calls)).toHaveLength(1));
      await act(async () => {});
      expect(requests(adapter.calls)).toHaveLength(1);
    });

    it('in a textarea does not submit', async () => {
      const user = userEvent.setup();
      const { adapter } = setup();
      await user.type(screen.getByLabelText('Bio'), 'a{Enter}b');
      await act(async () => {});
      expect(requests(adapter.calls)).toHaveLength(0);
    });

    it('during IME composition does not submit', async () => {
      const { adapter } = setup();
      const input = screen.getByLabelText('Name');
      fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
      fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
      await act(async () => {});
      expect(requests(adapter.calls)).toHaveLength(0);
    });
  });
});

describe('embedded form: a click on its save button of an untouched form', () => {
  it('lands (nothing moves between press and click), validates both required fields, sends nothing', async () => {
    const user = userEvent.setup();
    const required = (name: string, label: string): FieldDef => ({
      type: 'text',
      name,
      label,
      required: true,
      rules: [{ rule: 'required', message: `Fill in ${label}.` }],
    });
    const { adapter } = renderWithBrume(
      <CustomPageView
        page={pageOf([
          node(form('a', [required('customer', 'Customer'), required('amount', 'Amount')])),
        ])}
      />,
      { respond: () => ok() },
    );
    const group = screen.getByRole('group', { name: 'Form a' });
    const customer = within(group).getByLabelText(/^Customer/);
    await user.click(customer);
    const save = within(group).getByRole('button', { name: 'Save a' });
    let atPress = '';
    let atClick = '';
    save.addEventListener('pointerdown', () => {
      atPress = group.innerHTML;
    });
    save.addEventListener(
      'click',
      () => {
        atClick = group.innerHTML;
      },
      { capture: true },
    );
    await user.click(save);
    expect(atClick).toBe(atPress);
    await waitFor(() => expect(customer.getAttribute('aria-invalid')).toBe('true'));
    expect(
      within(group)
        .getByLabelText(/^Amount/)
        .getAttribute('aria-invalid'),
    ).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(customer));
    expect(requests(adapter.calls)).toEqual([]);
  });
});
