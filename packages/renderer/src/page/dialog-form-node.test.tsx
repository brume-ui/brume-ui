import type { HttpRequest, HttpResponse } from '@brume-ui/brume-react';
import {
  type CustomPage,
  FORM_HEADER,
  type PageNode,
  SCHEMA_VERSION,
} from '@brume-ui/brume-schema';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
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
    await screen.findByRole('alert');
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
});
