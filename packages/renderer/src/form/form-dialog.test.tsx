import { ConfirmHost, type HttpResponse } from '@brume-ui/brume-react';
import type { FormPage } from '@brume-ui/brume-schema';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithBrume } from '../test-utils';
import { FormDialog } from './form-dialog';

const page: FormPage = {
  type: 'form',
  title: 'Edit',
  name: 'Item',
  formId: 'items',
  mode: 'edit',
  form: {
    layout: 'stacked',
    nodes: [{ type: 'field', field: { type: 'text', name: 'name', label: 'Name' } }],
  },
  values: { name: 'old' },
  submit: { method: 'put', url: '/items/1', label: 'Save' },
  after: { options: ['edit', 'list'], default: 'edit' },
  presentation: 'modal',
  size: 'md',
};
it('locks synchronous double submit, retains dirty on cancellation, and never calls onSaved', async () => {
  let finish!: (res: HttpResponse) => void;
  const respond = vi.fn(
    () =>
      new Promise<HttpResponse>((resolve) => {
        finish = resolve;
      }),
  );
  const onSaved = vi.fn();
  renderWithBrume(
    <>
      <ConfirmHost />
      <FormDialog page={page} open onOpenChange={() => {}} onSaved={onSaved} />
    </>,
    { respond },
  );
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'changed' } });
  const input = screen.getByLabelText('Name');
  act(() => {
    fireEvent.keyDown(input, { key: 'Enter', metaKey: true });
    fireEvent.keyDown(input, { key: 'Enter', metaKey: true });
  });
  expect(respond).toHaveBeenCalledTimes(1);
  await act(async () =>
    finish({
      status: 200,
      data: { cancelled: true, feedback: { toast: { type: 'info', message: 'Stopped' } } },
    }),
  );
  expect(onSaved).not.toHaveBeenCalled();
  expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('changed');
  fireEvent.keyDown(input, { key: 'Escape' });
  await waitFor(() => expect(screen.getByRole('alertdialog')).toBeTruthy());
  fireEvent.click(screen.getByRole('button', { name: '放棄變更' }));
});
it('ignores IME save and focuses errors after validation renders', async () => {
  const respond = vi.fn();
  const required = {
    ...page,
    values: { name: '' },
    form: {
      ...page.form,
      nodes: [
        {
          type: 'field' as const,
          field: {
            type: 'text' as const,
            name: 'name',
            label: 'Name',
            rules: [{ rule: 'required' as const, message: 'Required' }],
          },
        },
      ],
    },
  };
  renderWithBrume(<FormDialog page={required} open onOpenChange={() => {}} onSaved={() => {}} />, {
    respond,
  });
  fireEvent.keyDown(screen.getByLabelText('Name'), {
    key: 'Enter',
    metaKey: true,
    isComposing: true,
  });
  expect(respond).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.getAllByText('Required')[0]).toBeTruthy());
  expect(document.activeElement).toBe(screen.getByLabelText('Name'));
  expect(respond).not.toHaveBeenCalled();
});
it('successful saving resets dirty before onSaved and later Escape closes directly', async () => {
  const onSaved = vi.fn(),
    onOpenChange = vi.fn();
  renderWithBrume(<FormDialog page={page} open onOpenChange={onOpenChange} onSaved={onSaved} />, {
    respond: () => ({ status: 200, data: { id: 1, urls: { edit: '/items/1' } } }),
  });
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'saved' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(onSaved).toHaveBeenCalledWith({ id: 1, urls: { edit: '/items/1' } }, 'edit'),
  );
  fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Escape' });
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(screen.queryByRole('alertdialog')).toBeNull();
});
it('reenables fields before focusing a 422 field and shows unclaimed errors', async () => {
  renderWithBrume(<FormDialog page={page} open onOpenChange={() => {}} onSaved={() => {}} />, {
    respond: () => ({
      status: 422,
      data: { message: 'Invalid', errors: { name: ['Name wrong'], total: ['Total wrong'] } },
    }),
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Name')));
  expect(screen.getByText('Total wrong')).toBeTruthy();
});
it('respects editable arrow keys and confirms dirty Alt navigation from the footer', async () => {
  const prev = vi.fn();
  renderWithBrume(
    <>
      <ConfirmHost />
      <FormDialog page={page} open onOpenChange={() => {}} onSaved={() => {}} nav={{ prev }} />
    </>,
  );
  fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'ArrowUp' });
  expect(prev).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'dirty' } });
  fireEvent.keyDown(screen.getByRole('button', { name: 'Save' }), { key: 'ArrowUp', altKey: true });
  expect(prev).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.getByRole('alertdialog')).toBeTruthy());
  fireEvent.click(screen.getByRole('button', { name: '放棄變更' }));
  await waitFor(() => expect(prev).toHaveBeenCalledTimes(1));
});
it('does not apply an old request to a newly loaded page, even for the same record', async () => {
  let finish!: (res: HttpResponse) => void;
  const onSaved = vi.fn();
  const result = renderWithBrume(
    <FormDialog page={page} open onOpenChange={() => {}} onSaved={onSaved} />,
    {
      respond: () =>
        new Promise<HttpResponse>((resolve) => {
          finish = resolve;
        }),
    },
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  result.rerender(
    <FormDialog
      page={{ ...page, values: { name: 'reloaded' } }}
      open
      onOpenChange={() => {}}
      onSaved={onSaved}
    />,
  );
  await act(async () => finish({ status: 200, data: { id: 1, urls: { edit: '/items/1' } } }));
  expect(onSaved).not.toHaveBeenCalled();
  expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('reloaded');
});
it('focuses the summary for a server error without a declared field', async () => {
  renderWithBrume(<FormDialog page={page} open onOpenChange={() => {}} onSaved={() => {}} />, {
    respond: () => ({
      status: 422,
      data: { message: 'Invalid', errors: { total: ['Total wrong'] } },
    }),
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('alert')));
});
it('persists the selected after-save choice and gives that choice to onSaved', async () => {
  const onSaved = vi.fn();
  const user = userEvent.setup();
  const result = renderWithBrume(
    <FormDialog page={page} open onOpenChange={() => {}} onSaved={onSaved} />,
    { respond: () => ({ status: 200, data: { id: 1, urls: { edit: '/items/1' } } }) },
  );
  await user.click(screen.getByRole('combobox', { name: '儲存後' }));
  await user.click(screen.getByRole('option', { name: '回到列表' }));
  expect(localStorage.getItem('brume.form.items.after')).toBe('list');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(onSaved).toHaveBeenCalledWith({ id: 1, urls: { edit: '/items/1' } }, 'list'),
  );
  result.rerender(<FormDialog page={null} open onOpenChange={() => {}} onSaved={onSaved} />);
  result.rerender(<FormDialog page={page} open onOpenChange={() => {}} onSaved={onSaved} />);
  expect(screen.getByRole('combobox', { name: '儲存後' }).textContent).toBe('回到列表');
  localStorage.removeItem('brume.form.items.after');
});

function NavigationHarness({ loadNext }: { loadNext?(): Promise<FormPage> }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<FormPage | null>(page);
  return (
    <>
      <ConfirmHost />
      <button
        type="button"
        onClick={() => {
          setCurrent(page);
          setOpen(true);
        }}
      >
        Open item
      </button>
      <FormDialog
        page={current}
        open={open}
        onOpenChange={setOpen}
        onSaved={() => setOpen(false)}
        nav={{
          next: () => {
            if (loadNext) {
              setCurrent(null);
              void loadNext().then(setCurrent);
              return;
            }
            setCurrent({
              ...page,
              record: { id: 2 },
              description: 'Record two',
              values: { name: 'second' },
            });
          },
        }}
      />
    </>
  );
}

it('restores the original opener after record replacement and dirty discard', async () => {
  const user = userEvent.setup();

  renderWithBrume(<NavigationHarness />, {
    respond: () => ({ status: 200, data: { id: 1, urls: { edit: '/items/1' } } }),
  });
  const opener = screen.getByRole('button', { name: 'Open item' });
  await user.click(opener);
  await user.type(screen.getByLabelText('Name'), ' first');
  await user.keyboard('{Meta>}{Enter}{/Meta}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(opener));
  await user.click(opener);
  await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
  await waitFor(() =>
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('second'),
  );
  await user.type(screen.getByLabelText('Name'), ' changed');
  await user.keyboard('{Escape}');
  await user.click(await screen.findByRole('button', { name: '放棄變更' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(opener));
});

it('restores the original opener after loading a different record', async () => {
  const user = userEvent.setup();
  let finish!: (next: FormPage) => void;
  renderWithBrume(
    <NavigationHarness
      loadNext={() =>
        new Promise((resolve) => {
          finish = resolve;
        })
      }
    />,
  );
  const opener = screen.getByRole('button', { name: 'Open item' });
  await user.click(opener);
  await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
  await screen.findByRole('dialog', { name: '載入中' });
  await act(async () => finish({ ...page, record: { id: 2 }, values: { name: 'loaded' } }));
  await waitFor(() =>
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('loaded'),
  );
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(opener));
});

it('restores the original opener when closed while the next record is loading', async () => {
  const user = userEvent.setup();
  renderWithBrume(<NavigationHarness loadNext={() => new Promise(() => {})} />);
  const opener = screen.getByRole('button', { name: 'Open item' });
  await user.click(opener);
  await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
  await screen.findByRole('dialog', { name: '載入中' });
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(opener));
});

it('hides record navigation in create mode even when callbacks exist', () => {
  renderWithBrume(
    <FormDialog
      page={{ ...page, mode: 'create' }}
      open
      onOpenChange={() => {}}
      onSaved={() => {}}
      nav={{ prev: vi.fn(), next: vi.fn() }}
    />,
  );
  expect(screen.queryByRole('button', { name: '上一筆' })).toBeNull();
  expect(screen.queryByRole('button', { name: '下一筆' })).toBeNull();
});
it('omits unavailable navigation on edit instead of rendering disabled controls', () => {
  renderWithBrume(
    <FormDialog
      page={page}
      open
      onOpenChange={() => {}}
      onSaved={() => {}}
      nav={{ next: vi.fn() }}
    />,
  );
  expect(screen.queryByRole('button', { name: '上一筆' })).toBeNull();
  expect(screen.getByRole('button', { name: '下一筆' })).toBeTruthy();
});

/** A FormDialog whose page arrives after opening (the loading stand-in first), as a Grid's is. */
function LoadingThenForm({
  create,
  onFinish,
}: {
  create: FormPage;
  onFinish(finish: () => void): void;
}) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<FormPage | null>(null);
  onFinish(() => setLoaded(create));
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        New
      </button>
      <FormDialog
        open={open}
        page={loaded}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setLoaded(null);
        }}
        onSaved={() => {}}
      />
    </>
  );
}

it('opening a create form (loading stand-in, then the form) shows no error until a real blur', async () => {
  // Defect C: the stand-in's close auto-focus ran after the loaded dialog focused its first field,
  // took focus to the opener and back, and the blur marked the required field as touched.
  const user = userEvent.setup();
  const create: FormPage = {
    ...page,
    title: 'New item',
    mode: 'create',
    values: { name: '', code: '' },
    form: {
      layout: 'stacked',
      nodes: [
        {
          type: 'field',
          field: {
            type: 'text',
            name: 'name',
            label: 'Name',
            required: true,
            rules: [{ rule: 'required', message: 'Fill in a name.' }],
          },
        },
        { type: 'field', field: { type: 'text', name: 'code', label: 'Code' } },
      ],
    },
  };
  let finish!: () => void;
  renderWithBrume(
    <>
      <ConfirmHost />
      <LoadingThenForm
        create={create}
        onFinish={(f) => {
          finish = f;
        }}
      />
    </>,
  );
  await user.click(screen.getByRole('button', { name: 'New' }));
  await screen.findByRole('dialog', { name: '載入中' });
  await act(async () => finish());
  const name = await screen.findByLabelText(/^Name/);
  await waitFor(() => expect(document.activeElement).toBe(name));
  // Past the stand-in's deferred close auto-focus.
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(document.activeElement).toBe(name);
  const dialog = screen.getByRole('dialog', { name: 'New item' });
  expect(dialog.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0);
  expect(screen.queryByText('Fill in a name.')).toBeNull();
  // A real blur still validates.
  await user.tab();
  expect(document.activeElement).toBe(screen.getByLabelText('Code'));
  await waitFor(() => expect(name.getAttribute('aria-invalid')).toBe('true'));
  expect(screen.getAllByText('Fill in a name.').length).toBeGreaterThan(0);
});

describe('leaving a field for 取消 or close (cancel after a clean open)', () => {
  const required: FormPage = {
    ...page,
    title: 'New item',
    mode: 'create',
    values: { name: '', code: '' },
    form: {
      layout: 'stacked',
      nodes: [
        {
          type: 'field',
          field: {
            type: 'text',
            name: 'name',
            label: 'Name',
            required: true,
            rules: [{ rule: 'required', message: 'Fill in a name.' }],
          },
        },
        { type: 'field', field: { type: 'text', name: 'code', label: 'Code' } },
      ],
    },
  };
  async function openClean() {
    const user = userEvent.setup();
    let finish!: () => void;
    renderWithBrume(
      <>
        <ConfirmHost />
        <LoadingThenForm
          create={required}
          onFinish={(f) => {
            finish = f;
          }}
        />
      </>,
    );
    await user.click(screen.getByRole('button', { name: 'New' }));
    await screen.findByRole('dialog', { name: '載入中' });
    await act(async () => finish());
    const name = await screen.findByLabelText(/^Name/);
    await waitFor(() => expect(document.activeElement).toBe(name));
    const dialog = screen.getByRole('dialog', { name: 'New item' });
    // Records whether the error ever showed, however briefly.
    const seen = { error: false };
    const watch = new MutationObserver(() => {
      if (dialog.textContent?.includes('Fill in a name.')) seen.error = true;
    });
    watch.observe(dialog, { subtree: true, childList: true, characterData: true });
    return { user, name, dialog, seen, stop: () => watch.disconnect() };
  }

  it.each([
    ['取消', '取消'],
    ['the close button', '關閉'],
  ])('a click on %s closes the dialog without ever showing an error', async (_, label) => {
    const { user, dialog, seen, stop, name } = await openClean();
    await user.click(within(dialog).getByRole('button', { name: label }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New item' })).toBeNull());
    stop();
    expect(seen.error).toBe(false);
    expect(name.getAttribute('aria-invalid')).not.toBe('true');
  });

  it('focus moving to 取消 from the keyboard validates the field it left; Enter then closes', async () => {
    const { user, dialog, stop, name } = await openClean();
    const cancel = within(dialog).getByRole('button', { name: '取消' });
    act(() => cancel.focus());
    expect(document.activeElement).toBe(cancel);
    await waitFor(() => expect(name.getAttribute('aria-invalid')).toBe('true'));
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New item' })).toBeNull());
    stop();
  });

  it('Tab from the only field of a single-choice dialog lands on 取消 and validates the field', async () => {
    const user = userEvent.setup();
    const single: FormPage = {
      ...required,
      form: {
        layout: 'stacked',
        nodes: [required.form.nodes[0] as FormPage['form']['nodes'][number]],
      },
      values: { name: '' },
      after: { options: ['list'], default: 'list' },
    };
    renderWithBrume(<FormDialog page={single} open onOpenChange={() => {}} onSaved={vi.fn()} />);
    const name = screen.getByLabelText(/^Name/);
    act(() => name.focus());
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '取消' }));
    await waitFor(() => expect(name.getAttribute('aria-invalid')).toBe('true'));
  });

  it('a real blur to another field, or to the save button, still validates', async () => {
    const { user, dialog, stop, name } = await openClean();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByLabelText('Code'));
    await waitFor(() => expect(name.getAttribute('aria-invalid')).toBe('true'));
    stop();
    void dialog;
  });

  it('focus moving from the field to 儲存 validates it', async () => {
    const { dialog, stop, name } = await openClean();
    act(() => within(dialog).getByRole('button', { name: 'Save' }).focus());
    await waitFor(() => expect(name.getAttribute('aria-invalid')).toBe('true'));
    stop();
  });
});

describe('a click on 儲存 of an untouched form (save after a clean open)', () => {
  const twoRequired: FormPage = {
    ...page,
    title: 'New order',
    mode: 'create',
    values: { customer: '', amount: '' },
    form: {
      layout: 'stacked',
      nodes: [
        {
          type: 'field',
          field: {
            type: 'text',
            name: 'customer',
            label: 'Customer',
            required: true,
            rules: [{ rule: 'required', message: 'Fill in the customer.' }],
          },
        },
        {
          type: 'field',
          field: {
            type: 'text',
            name: 'amount',
            label: 'Amount',
            required: true,
            rules: [{ rule: 'required', message: 'Fill in the amount.' }],
          },
        },
      ],
    },
  };

  it('nothing moves between the press and the click; the click validates both fields and focuses the first', async () => {
    const user = userEvent.setup();
    const respond = vi.fn();
    let finish!: () => void;
    renderWithBrume(
      <>
        <ConfirmHost />
        <LoadingThenForm
          create={twoRequired}
          onFinish={(f) => {
            finish = f;
          }}
        />
      </>,
      { respond },
    );
    await user.click(screen.getByRole('button', { name: 'New' }));
    await screen.findByRole('dialog', { name: '載入中' });
    await act(async () => finish());
    const customer = await screen.findByLabelText(/^Customer/);
    await waitFor(() => expect(document.activeElement).toBe(customer));
    const dialog = screen.getByRole('dialog', { name: 'New order' });
    const save = within(dialog).getByRole('button', { name: 'Save' });
    // In a browser any error drawn during the press moves 儲存 from under the pointer and the click
    // is lost. So: at the click, the form must still look exactly as it did at the press.
    let atPress = '';
    let atClick = '';
    save.addEventListener('pointerdown', () => {
      atPress = dialog.innerHTML;
    });
    save.addEventListener(
      'click',
      () => {
        atClick = dialog.innerHTML;
      },
      { capture: true },
    );
    await user.click(save);
    expect(atClick).toBe(atPress);
    // The click itself validated every field: both errors, focus on the first invalid one.
    await waitFor(() => expect(customer.getAttribute('aria-invalid')).toBe('true'));
    expect(screen.getByLabelText(/^Amount/).getAttribute('aria-invalid')).toBe('true');
    expect(screen.getAllByText('Fill in the customer.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Fill in the amount.').length).toBeGreaterThan(0);
    await waitFor(() => expect(document.activeElement).toBe(customer));
    expect(respond).not.toHaveBeenCalled();
  });

  it('a mouse press on another field still validates the field left, once the press is over', async () => {
    const user = userEvent.setup();
    let finish!: () => void;
    renderWithBrume(
      <>
        <ConfirmHost />
        <LoadingThenForm
          create={twoRequired}
          onFinish={(f) => {
            finish = f;
          }}
        />
      </>,
    );
    await user.click(screen.getByRole('button', { name: 'New' }));
    await act(async () => finish());
    const customer = await screen.findByLabelText(/^Customer/);
    await waitFor(() => expect(document.activeElement).toBe(customer));
    await user.click(screen.getByLabelText(/^Amount/));
    await waitFor(() => expect(customer.getAttribute('aria-invalid')).toBe('true'));
    expect(screen.getByLabelText(/^Amount/).getAttribute('aria-invalid')).not.toBe('true');
  });
});
it('without submit the dialog has no save button or after selector, only cancel', async () => {
  const respond = vi.fn();
  const { submit: _omit, ...readOnly } = page;
  renderWithBrume(<FormDialog page={readOnly} open onOpenChange={() => {}} onSaved={vi.fn()} />, {
    respond,
  });
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  expect(screen.queryByText('儲存後')).toBeNull();
  expect(screen.getByRole('button', { name: '取消' })).toBeTruthy();
  fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Enter', ctrlKey: true });
  await act(async () => {});
  expect(respond).not.toHaveBeenCalled();
});
it('with a single after-save option hides the picker and gives that option to onSaved', async () => {
  localStorage.setItem('brume.form.items.after', 'list');
  const onSaved = vi.fn();
  renderWithBrume(
    <FormDialog
      page={{ ...page, after: { options: ['edit'], default: 'edit' } }}
      open
      onOpenChange={() => {}}
      onSaved={onSaved}
    />,
    { respond: () => ({ status: 200, data: { id: 1, urls: { edit: '/items/1' } } }) },
  );
  expect(screen.queryByText('儲存後')).toBeNull();
  expect(screen.queryByRole('combobox', { name: '儲存後' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(onSaved).toHaveBeenCalledWith({ id: 1, urls: { edit: '/items/1' } }, 'edit'),
  );
  localStorage.removeItem('brume.form.items.after');
});
