import { type HttpRequest, type HttpResponse, REQUEST_TIMEOUT_MS } from '@brume-ui/brume-react';
import {
  type CustomPage,
  FORM_HEADER,
  type PageNode,
  SCHEMA_VERSION,
} from '@brume-ui/brume-schema';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithBrume } from '../test-utils';
import { CustomPageView } from './custom-page';

const formPage = {
  type: 'form',
  title: 'New note',
  name: 'Note',
  formId: 'note',
  mode: 'create',
  form: {
    layout: 'stacked',
    nodes: [{ type: 'field', field: { type: 'text', name: 'title', label: 'Title' } }],
  },
  values: {},
  submit: { method: 'post', url: '/notes', label: 'Create note' },
  after: { options: ['list'], default: 'list' },
  presentation: 'modal',
  size: 'md',
};
const node = (extra = {}): PageNode => ({
  type: 'dialogForm',
  trigger: { label: 'New note' },
  url: '/notes/create',
  ...extra,
});
const pageOf = (body: PageNode[]): CustomPage => ({ type: 'page', title: 'Dash', body });
const calls = (list: Array<{ fn: string; args: unknown[] }>) =>
  list.filter((c) => c.fn === 'request').map((c) => c.args[0] as HttpRequest);

describe('dialogForm', () => {
  it('loads the form with the form header on opening, saves, closes and reloads the page', async () => {
    const user = userEvent.setup();
    const { adapter } = renderWithBrume(<CustomPageView page={pageOf([node()])} />, {
      respond: (req) =>
        req.method === 'get'
          ? { status: 200, data: { schemaVersion: SCHEMA_VERSION, page: formPage } }
          : { status: 200, data: { id: 5, urls: { edit: '/notes/5/edit' } } },
    });
    expect(calls(adapter.calls)).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'New note' }));
    await screen.findByRole('dialog', { name: 'New note' });
    const load = calls(adapter.calls)[0];
    expect(load).toMatchObject({ method: 'get', url: '/notes/create' });
    expect(load?.headers?.[FORM_HEADER]).toBe('1');
    await user.type(await screen.findByLabelText('Title'), 'hi');
    await user.click(screen.getByRole('button', { name: 'Create note' }));
    await waitFor(() => expect(adapter.calls.some((c) => c.fn === 'reload')).toBe(true));
    expect(adapter.calls.find((c) => c.fn === 'reload')?.args).toEqual([{ only: ['envelope'] }]);
    expect(calls(adapter.calls)[1]).toMatchObject({ method: 'post', url: '/notes' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(adapter.calls.some((c) => c.fn === 'visit')).toBe(false);
  });

  it('follows a server redirect instead of reloading', async () => {
    const user = userEvent.setup();
    const { adapter } = renderWithBrume(<CustomPageView page={pageOf([node()])} />, {
      respond: (req) =>
        req.method === 'get'
          ? { status: 200, data: { schemaVersion: SCHEMA_VERSION, page: formPage } }
          : {
              status: 200,
              data: { id: 5, urls: { edit: '/e' }, feedback: { redirect: '/admin/notes' } },
            },
    });
    await user.click(screen.getByRole('button', { name: 'New note' }));
    await user.type(await screen.findByLabelText('Title'), 'hi');
    await user.click(screen.getByRole('button', { name: 'Create note' }));
    await waitFor(() => expect(adapter.calls.some((c) => c.fn === 'visit')).toBe(true));
    expect(adapter.calls.some((c) => c.fn === 'reload')).toBe(false);
  });

  it('shows a load error with retry, and reopening loads again', async () => {
    const user = userEvent.setup();
    const answers: HttpResponse[] = [
      { status: 500, data: {} },
      { status: 200, data: { schemaVersion: SCHEMA_VERSION, page: formPage } },
      { status: 200, data: { schemaVersion: SCHEMA_VERSION, page: formPage } },
    ];
    const { adapter } = renderWithBrume(<CustomPageView page={pageOf([node()])} />, {
      respond: () => answers.shift() as HttpResponse,
    });
    await user.click(screen.getByRole('button', { name: 'New note' }));
    const shell = await screen.findByRole('dialog', { name: 'New note' });
    expect(shell.textContent).toContain('操作沒有完成');
    await user.click(screen.getByRole('button', { name: '重試' }));
    await screen.findByLabelText('Title');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'New note' }));
    await screen.findByLabelText('Title');
    expect(calls(adapter.calls)).toHaveLength(3);
  });

  it('a request that never answers leaves the dialog closable', async () => {
    const user = userEvent.setup();
    renderWithBrume(<CustomPageView page={pageOf([node()])} />, {
      respond: () => new Promise<HttpResponse>(() => {}),
    });
    await user.click(screen.getByRole('button', { name: 'New note' }));
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('an unsafe URL leaves the trigger disabled and never loads', async () => {
    const respond = vi.fn(() => ({ status: 200, data: {} }));
    renderWithBrume(<CustomPageView page={pageOf([node({ url: 'javascript:alert(1)' })])} />, {
      respond,
    });
    const button = screen.getByRole('button', { name: 'New note' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    await userEvent.setup().click(button);
    expect(respond).not.toHaveBeenCalled();
  });

  it('size maps onto the dialog', async () => {
    const user = userEvent.setup();
    renderWithBrume(<CustomPageView page={pageOf([node({ size: 'sm' })])} />, {
      respond: () => ({ status: 200, data: { schemaVersion: SCHEMA_VERSION, page: formPage } }),
    });
    await user.click(screen.getByRole('button', { name: 'New note' }));
    expect((await screen.findByRole('dialog')).className).toContain('420px');
  });

  describe('after a save', () => {
    const answer = (data: object) => (req: HttpRequest) =>
      req.method === 'get'
        ? { status: 200, data: { schemaVersion: SCHEMA_VERSION, page: formPage } }
        : { status: 200, data: { id: 5, urls: { edit: '/e' }, ...data } };

    it.each([
      ['an unsafe server redirect', { feedback: { redirect: 'javascript:alert(1)' } }, 'list'],
      ['an unsafe view URL', { urls: { edit: '/e', view: 'javascript:alert(1)' } }, 'view'],
    ])('%s is not followed: the dialog closes and the page reloads', async (_n, data, after) => {
      const user = userEvent.setup();
      const { adapter } = renderWithBrume(<CustomPageView page={pageOf([node()])} />, {
        respond: (req) => {
          const res = answer(data)(req);
          if (req.method === 'get')
            return {
              ...res,
              data: {
                schemaVersion: SCHEMA_VERSION,
                page: { ...formPage, after: { options: [after], default: after } },
              },
            };
          return res;
        },
      });
      await user.click(screen.getByRole('button', { name: 'New note' }));
      await user.type(await screen.findByLabelText('Title'), 'hi');
      await user.click(screen.getByRole('button', { name: 'Create note' }));
      await waitFor(() => expect(adapter.calls.some((c) => c.fn === 'reload')).toBe(true));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(adapter.calls.some((c) => c.fn === 'visit')).toBe(false);
    });
  });

  describe('a load that never answers', () => {
    afterEach(() => vi.useRealTimers());

    it('shows the timeout error with retry after REQUEST_TIMEOUT_MS and aborts the request', async () => {
      vi.useFakeTimers();
      const signals: AbortSignal[] = [];
      const { adapter } = renderWithBrume(<CustomPageView page={pageOf([node()])} />, {
        respond: (req) => {
          if (req.signal) signals.push(req.signal);
          return new Promise<HttpResponse>(() => {});
        },
      });
      fireEvent.click(screen.getByRole('button', { name: 'New note' }));
      const loading = screen.getByRole('dialog', { name: 'New note' });
      await act(async () => vi.advanceTimersByTime(REQUEST_TIMEOUT_MS - 1));
      expect(screen.queryByRole('alert')).toBeNull();
      await act(async () => vi.advanceTimersByTime(1));
      // Loading, the error and the retry's loading are one dialog: the shell is not swapped.
      const dialog = screen.getByRole('dialog', { name: 'New note' });
      expect(dialog).toBe(loading);
      expect(screen.getByRole('alert').textContent).toBe('伺服器太久沒有回應，請再試一次。');
      expect(signals[0]?.aborted).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: '重試' }));
      expect(calls(adapter.calls)).toHaveLength(2);
      expect(screen.getByRole('dialog', { name: 'New note' })).toBe(dialog);
    });

    it('closing before the timeout leaves no timer behind', async () => {
      vi.useFakeTimers();
      renderWithBrume(<CustomPageView page={pageOf([node()])} />, {
        respond: () => new Promise<HttpResponse>(() => {}),
      });
      const before = vi.getTimerCount();
      fireEvent.click(screen.getByRole('button', { name: 'New note' }));
      expect(vi.getTimerCount()).toBeGreaterThan(before);
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      await act(async () => vi.advanceTimersByTime(1000));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(vi.getTimerCount()).toBe(before);
    });
  });

  it('a cross-origin URL shows an error and is never requested', async () => {
    const user = userEvent.setup();
    const respond = vi.fn(() => ({ status: 200, data: {} }));
    renderWithBrume(
      <CustomPageView page={pageOf([node({ url: 'https://evil.example/notes/create' })])} />,
      { respond },
    );
    await user.click(screen.getByRole('button', { name: 'New note' }));
    await screen.findByRole('dialog', { name: 'New note' });
    expect(screen.getByRole('alert').textContent).toBe('這個內容位於其他網站，無法在此載入。');
    expect(screen.queryByRole('button', { name: '重試' })).toBeNull();
    expect(respond).not.toHaveBeenCalled();
  });
});
