import { ConfirmHost, type HttpResponse } from '@brume-ui/brume-react';
import type { FormPage } from '@brume-ui/brume-schema';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { BrumePageView } from '../render-page';
import { renderWithBrume } from '../test-utils';
import { FormPageView } from './form-page';

const page: FormPage = {
  type: 'form',
  title: 'Edit item',
  name: 'Item',
  formId: 'items',
  mode: 'edit',
  presentation: 'page',
  size: 'md',
  listUrl: '/items',
  values: { name: 'old' },
  submit: { method: 'put', url: '/items/1', label: 'Save' },
  after: { options: ['edit', 'list'], default: 'edit' },
  form: {
    layout: 'stacked',
    sections: 'tabs',
    nodes: [1, 2, 3].map((n) => ({
      type: 'section',
      key: `s${n}`,
      title: `Section ${n}`,
      children:
        n === 2
          ? [
              {
                type: 'field',
                field: {
                  type: 'text',
                  name: 'name',
                  label: 'Name',
                  rules: [{ rule: 'required', message: 'Required' }],
                },
              },
            ]
          : [],
    })),
  },
};
it('stacks sections, marks section errors, and focuses its heading', async () => {
  renderWithBrume(<FormPageView page={page} />);
  expect(screen.queryByRole('tab')).toBeNull();
  const link = screen.getByRole('link', { name: 'Section 2' });
  fireEvent.click(link);
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Section 2' }));
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(screen.getByRole('link', { name: 'Section 2（有錯誤）' })).toBeTruthy(),
  );
});
it('sidebar link with unsaved changes asks first and cancellation keeps the guard', async () => {
  const { adapter } = renderWithBrume(
    <>
      <ConfirmHost />
      <FormPageView page={page} />
    </>,
  );
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'changed' } });
  act(() => adapter.visit('/admin'));
  await screen.findByRole('alertdialog');
  fireEvent.click(screen.getByRole('button', { name: '取消' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  act(() => adapter.visit('/admin'));
  await screen.findByRole('alertdialog');
  fireEvent.click(screen.getByRole('button', { name: '放棄變更' }));
  await waitFor(() => expect(adapter.currentUrl()).toBe('/admin'));
});
it('discards only after confirmation and restores initial values', async () => {
  renderWithBrume(
    <>
      <ConfirmHost />
      <FormPageView page={page} />
    </>,
  );
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'changed' } });
  expect(screen.getByText('有未儲存的變更')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '捨棄變更' }));
  await screen.findByRole('alertdialog');
  fireEvent.click(screen.getByRole('button', { name: '放棄變更' }));
  await waitFor(() =>
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('old'),
  );
});
it.each([undefined, '/priority'])(
  'successful edit redirects without prompting, feedback %s',
  async (redirect) => {
    const { adapter } = renderWithBrume(
      <>
        <ConfirmHost />
        <FormPageView page={page} />
      </>,
      {
        respond: () => ({
          status: 200,
          data: { id: 1, urls: { edit: '/items/1/edit' }, feedback: { redirect } },
        }),
      },
    );
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'changed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(adapter.currentUrl()).toBe(redirect ?? '/items/1/edit'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  },
);
it('keeps values on same record rerender and ignores IME shortcuts', () => {
  const respond = vi.fn();
  const { rerender } = renderWithBrume(<FormPageView page={page} />, { respond });
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'changed' } });
  rerender(<FormPageView page={{ ...page, values: { name: 'server' } }} />);
  expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('changed');
  fireEvent.keyDown(document, { key: 'Enter', metaKey: true, isComposing: true });
  expect(respond).not.toHaveBeenCalled();
});
it('dispatches form envelopes', () => {
  renderWithBrume(<BrumePageView envelope={{ schemaVersion: '0.3.0', page }} />);
  expect(screen.getByLabelText('Name')).toBeTruthy();
});
it('clean navigation and partial reload bypass confirmation; dirty unload uses the native prompt', () => {
  const { adapter } = renderWithBrume(<FormPageView page={page} />);
  act(() => adapter.visit('/clean'));
  expect(adapter.currentUrl()).toBe('/clean');
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'changed' } });
  act(() => adapter.visit('/clean', { only: ['page'] }));
  expect(adapter.calls.filter((call) => call.fn === 'visit')).toHaveLength(2);
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(screen.queryByRole('alertdialog')).toBeNull();
});
it('tracks visible sections using IntersectionObserver', () => {
  let notify!: IntersectionObserverCallback;
  const disconnect = vi.fn();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: IntersectionObserverCallback) {
        notify = callback;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  try {
    const { unmount } = renderWithBrume(<FormPageView page={page} />);
    const heading = screen.getByRole('heading', { name: 'Section 3' });
    act(() =>
      notify(
        [
          {
            target: heading,
            isIntersecting: true,
            boundingClientRect: { top: 20 },
          } as unknown as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver,
      ),
    );
    expect(screen.getByRole('link', { name: 'Section 3' }).getAttribute('aria-current')).toBe(
      'true',
    );
    unmount();
    expect(disconnect).toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
it('rejects unsafe feedback redirects and ignores late success after changing records', async () => {
  let finish!: (value: HttpResponse) => void;
  const { adapter, rerender } = renderWithBrume(<FormPageView page={page} />, {
    respond: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  rerender(
    <FormPageView
      page={{
        ...page,
        submit: { method: 'put' as const, label: 'Save', url: '/items/2' },
        values: { name: 'second' },
      }}
    />,
  );
  await act(async () => finish({ status: 200, data: { id: 1, urls: { edit: '/stale' } } }));
  expect(adapter.calls.some((call) => call.fn === 'visit')).toBe(false);
  expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('second');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await act(async () =>
    finish({
      status: 200,
      data: { id: 2, urls: { edit: '/safe' }, feedback: { redirect: 'javascript:alert(1)' } },
    }),
  );
  expect(adapter.calls.some((call) => call.fn === 'visit')).toBe(false);
});
it('global shortcut saves once while the request is pending', async () => {
  let finish!: (value: HttpResponse) => void;
  const respond = vi.fn(
    () =>
      new Promise<HttpResponse>((resolve) => {
        finish = resolve;
      }),
  );
  renderWithBrume(<FormPageView page={page} />, { respond });
  act(() => {
    fireEvent.keyDown(document, { key: 'Enter', metaKey: true });
    fireEvent.keyDown(document, { key: 'Enter', metaKey: true });
  });
  expect(respond).toHaveBeenCalledTimes(1);
  await act(async () => finish({ status: 200, data: { cancelled: true } }));
});
it('global shortcut accepts Ctrl+Enter as well; plain Enter does not save', async () => {
  const respond = vi.fn(() => ({ status: 200, data: { cancelled: true } }));
  renderWithBrume(<FormPageView page={page} />, { respond });
  act(() => {
    fireEvent.keyDown(document, { key: 'Enter' });
  });
  expect(respond).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.keyDown(document, { key: 'Enter', ctrlKey: true });
  });
  expect(respond).toHaveBeenCalledTimes(1);
});
it.each(['list', 'create', 'view'] as const)(
  'redirects after %s, including listUrl fallback',
  async (after) => {
    const { adapter } = renderWithBrume(
      <FormPageView page={{ ...page, after: { default: after, options: [after] } }} />,
      {
        respond: () => ({ status: 200, data: { id: 1, urls: { create: '/new', view: '/show' } } }),
      },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(adapter.currentUrl()).toBe(
        after === 'list' ? '/items' : after === 'create' ? '/new' : '/show',
      ),
    );
  },
);
it('deduplicates blocked visits while confirming and ignores confirmation after unmount', async () => {
  const { adapter, rerender } = renderWithBrume(
    <>
      <ConfirmHost />
      <FormPageView page={page} />
    </>,
  );
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'changed' } });
  act(() => {
    adapter.visit('/first');
    adapter.visit('/second');
  });
  await screen.findByRole('alertdialog');
  rerender(<ConfirmHost />);
  fireEvent.click(screen.getByRole('button', { name: '放棄變更' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(adapter.calls.filter((call) => call.fn === 'visit')).toHaveLength(0);
});
it('preserves pending edits across a same-record refresh and allows retry', async () => {
  const pending: Array<(value: HttpResponse) => void> = [];
  const respond = vi.fn(() => new Promise<HttpResponse>((resolve) => pending.push(resolve)));
  const { adapter, rerender } = renderWithBrume(<FormPageView page={page} />, { respond });
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'mine' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  rerender(<FormPageView page={{ ...page, values: { name: 'server refresh' } }} />);
  await act(async () => pending[0]?.({ status: 200, data: { cancelled: true } }));
  expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('mine');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(respond).toHaveBeenCalledTimes(2);
  await act(async () => pending[1]?.({ status: 200, data: { id: 1, urls: { edit: '/saved' } } }));
  expect(adapter.currentUrl()).toBe('/saved');
});
it('allows discard after a pending same-record refresh finishes', async () => {
  let finish!: (value: HttpResponse) => void;
  const { rerender } = renderWithBrume(
    <>
      <ConfirmHost />
      <FormPageView page={page} />
    </>,
    {
      respond: () =>
        new Promise<HttpResponse>((resolve) => {
          finish = resolve;
        }),
    },
  );
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'mine' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  rerender(
    <>
      <ConfirmHost />
      <FormPageView page={{ ...page }} />
    </>,
  );
  await act(async () => finish({ status: 503, data: { message: 'Try again' } }));
  fireEvent.click(screen.getByRole('button', { name: '捨棄變更' }));
  await screen.findByRole('alertdialog');
  fireEvent.click(screen.getByRole('button', { name: '放棄變更' }));
  await waitFor(() =>
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('old'),
  );
});
it('applies successful same-record refreshed saves', async () => {
  let finish!: (value: HttpResponse) => void;
  const { adapter, rerender } = renderWithBrume(<FormPageView page={page} />, {
    respond: () =>
      new Promise<HttpResponse>((resolve) => {
        finish = resolve;
      }),
  });
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'mine' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  rerender(<FormPageView page={{ ...page }} />);
  await act(async () => finish({ status: 200, data: { id: 1, urls: { edit: '/saved' } } }));
  expect(adapter.currentUrl()).toBe('/saved');
});
it('isolates records sharing a generic submit URL while a save is pending', async () => {
  let finish!: (value: HttpResponse) => void;
  const first = {
    ...page,
    record: { id: 1 },
    submit: { method: 'put' as const, label: 'Save', url: '/items/save' },
  };
  const { adapter, rerender } = renderWithBrume(<FormPageView page={first} />, {
    respond: () =>
      new Promise<HttpResponse>((resolve) => {
        finish = resolve;
      }),
  });
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'first edit' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  rerender(<FormPageView page={{ ...first, record: { id: 2 }, values: { name: 'second' } }} />);
  expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('second');
  await act(async () => finish({ status: 200, data: { id: 1, urls: { edit: '/stale' } } }));
  expect(adapter.calls.filter((call) => call.fn === 'visit')).toHaveLength(0);
  expect((screen.getByLabelText('Name') as HTMLInputElement).disabled).toBe(false);
});
it('a completed old record request cannot unlock a newer record save', async () => {
  const pending: Array<(value: HttpResponse) => void> = [];
  const { adapter, rerender } = renderWithBrume(
    <FormPageView page={{ ...page, record: { id: 1 } }} />,
    { respond: () => new Promise<HttpResponse>((resolve) => pending.push(resolve)) },
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  rerender(<FormPageView page={{ ...page, record: { id: 2 }, values: { name: 'second' } }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await act(async () => pending[0]?.({ status: 200, data: { id: 1, urls: { edit: '/stale' } } }));
  expect((screen.getByLabelText('Name') as HTMLInputElement).disabled).toBe(true);
  expect(adapter.calls.filter((call) => call.fn === 'visit')).toHaveLength(0);
  await act(async () => pending[1]?.({ status: 200, data: { id: 2, urls: { edit: '/second' } } }));
  expect(adapter.currentUrl()).toBe('/second');
});

it('full-page form: a first click on the save bar of an untouched form lands and validates both required fields', async () => {
  const user = userEvent.setup();
  const respond = vi.fn();
  const required = (name: string, label: string) => ({
    type: 'field' as const,
    field: {
      type: 'text' as const,
      name,
      label,
      required: true,
      rules: [{ rule: 'required' as const, message: `Fill in ${label}.` }],
    },
  });
  renderWithBrume(
    <FormPageView
      page={{
        ...page,
        mode: 'create',
        values: { customer: '', amount: '' },
        form: {
          layout: 'stacked',
          nodes: [required('customer', 'Customer'), required('amount', 'Amount')],
        },
      }}
    />,
    { respond },
  );
  const customer = screen.getByLabelText(/^Customer/);
  await user.click(customer);
  const save = screen.getByRole('button', { name: 'Save' });
  let atPress = '';
  let atClick = '';
  save.addEventListener('pointerdown', () => {
    atPress = document.body.innerHTML;
  });
  save.addEventListener(
    'click',
    () => {
      atClick = document.body.innerHTML;
    },
    { capture: true },
  );
  await user.click(save);
  expect(atClick).toBe(atPress);
  await waitFor(() => expect(customer.getAttribute('aria-invalid')).toBe('true'));
  expect(screen.getByLabelText(/^Amount/).getAttribute('aria-invalid')).toBe('true');
  await waitFor(() => expect(document.activeElement).toBe(customer));
  expect(respond).not.toHaveBeenCalled();
});
it('without submit renders read-only: no save, no after selector, Ctrl+Enter sends nothing', async () => {
  const respond = vi.fn();
  const { submit: _omit, ...readOnly } = page;
  renderWithBrume(<FormPageView page={readOnly} />, { respond });
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  expect(screen.queryByLabelText('儲存後')).toBeNull();
  const input = screen.getByLabelText('Name');
  fireEvent.change(input, { target: { value: 'changed' } });
  fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
  fireEvent.keyDown(input, { key: 'Enter' });
  await act(async () => {});
  expect(respond).not.toHaveBeenCalled();
  expect(screen.getByRole('link', { name: '回到列表' })).toBeTruthy();
});
it.each([
  [['list'], 'list'],
  [[], 'list'],
] as const)(
  'with options %j hides the after-save picker and still saves with that choice',
  async (options, fallback) => {
    localStorage.setItem('brume.form.items.after', 'edit');
    const { adapter } = renderWithBrume(
      <FormPageView page={{ ...page, after: { default: fallback, options: [...options] } }} />,
      { respond: () => ({ status: 200, data: { id: 1, urls: {} } }) },
    );
    expect(screen.queryByLabelText('儲存後')).toBeNull();
    expect(screen.queryByText('儲存後')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(adapter.currentUrl()).toBe('/items'));
    localStorage.removeItem('brume.form.items.after');
  },
);
it('with two after-save options still shows the picker', () => {
  renderWithBrume(<FormPageView page={page} />);
  expect(screen.getByLabelText('儲存後')).toBeTruthy();
});
