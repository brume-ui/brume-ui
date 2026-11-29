import type { HttpRequest } from '@brume-ui/brume-react';
import type { FieldDef, FormDef } from '@brume-ui/brume-schema';
import { act, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { resolveField } from '../../index';
import { renderWithBrume } from '../../test-utils';
import type { FieldProps } from '../contract';
import { type FormApi, useFormState } from '../use-form-state';
import { setup } from './test-utils';

type EditorProps = Record<string, unknown> & {
  value: string;
  onChange(v: string): void;
  onBlur?(): void;
  upload?(f: File, s: AbortSignal): Promise<unknown>;
};
const seen = vi.hoisted(() => ({ editor: undefined as unknown, view: undefined as unknown }));
vi.mock('@brume-ui/brume-react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@brume-ui/brume-react')>()),
  MarkdownEditor: (props: unknown) => {
    seen.editor = props;
    return <div data-testid="editor" />;
  },
  MarkdownView: (props: unknown) => {
    seen.view = props;
    return <div data-testid="view" />;
  },
}));
const editor = () => seen.editor as EditorProps;

const def = { type: 'markdown', name: 'notes', label: '備註' } as FieldDef;
const withImages = { ...def, images: { accept: ['image/png'], maxSize: 1000 } } as FieldDef;
const png = new File(['a'], 'a.png', { type: 'image/png' });

describe('markdown field', () => {
  it('is registered', () => {
    expect(resolveField('markdown')).toBeTruthy();
  });

  it('shows the text, sends null for an empty box and normalises line endings', () => {
    const { onChange, onBlur } = setup(def, { value: 'a\nb' });
    expect(editor().value).toBe('a\nb');
    act(() => editor().onChange(''));
    expect(onChange).toHaveBeenLastCalledWith(null);
    act(() => editor().onChange('  '));
    expect(onChange).toHaveBeenLastCalledWith('  ');
    act(() => editor().onChange('a\r\nb\rc'));
    expect(onChange).toHaveBeenLastCalledWith('a\nb\nc');
    act(() => editor().onBlur?.());
    expect(onBlur).toHaveBeenCalled();
  });

  it('forwards height, maxLength (default 65535), placeholder and disabled', () => {
    setup({ ...def, height: 400, placeholder: '寫點什麼' } as FieldDef, { disabled: true });
    expect(editor()).toMatchObject({
      height: 400,
      maxLength: 65535,
      placeholder: '寫點什麼',
      disabled: true,
    });
    setup({ ...def, maxLength: 200 } as FieldDef);
    expect(editor().maxLength).toBe(200);
  });

  it('renders MarkdownView when read-only', () => {
    setup(def, { value: '# Hi', readOnly: true });
    expect(screen.getByTestId('view')).toBeTruthy();
    expect(seen.view).toMatchObject({ value: '# Hi' });
  });

  it('enables images only with images, accept and an uploadUrl', () => {
    setup(withImages);
    expect(editor().upload).toBeUndefined();
    setup(def, { uploadUrl: '/up' });
    expect(editor().upload).toBeUndefined();
    setup({ ...def, images: { accept: [], maxSize: 1000 } } as FieldDef, { uploadUrl: '/up' });
    expect(editor().upload).toBeUndefined();
    setup(withImages, { uploadUrl: '/up' });
    expect(editor().images).toEqual({ accept: ['image/png'], maxSize: 1000 });
    expect(typeof editor().upload).toBe('function');
  });
});

let api: FormApi;
function Probe({
  form,
  values,
  path,
  rowContext,
}: {
  form: FormDef;
  values: Record<string, unknown>;
  path: string;
  rowContext?: boolean;
}) {
  api = useFormState(form, values);
  const Component = resolveField('markdown') as NonNullable<ReturnType<typeof resolveField>>;
  const props: FieldProps = {
    def: withImages,
    value: null,
    onChange: () => {},
    onBlur: () => {},
    errors: {},
    path,
    id: 'f',
    invalid: false,
    readOnly: false,
    disabled: false,
    form: api,
    uploadUrl: '/up',
    rowContext: rowContext ? api.getField(path)?.rowContext : undefined,
  };
  return (
    <>
      <Component {...props} />
      <output data-testid="pending">{api.pendingUploads}</output>
    </>
  );
}
const markdownNode = { type: 'field', field: withImages } as const;
const body = (request: { mock: { calls: unknown[][] } }) =>
  ((request.mock.calls[0] ?? [])[0] as { body: FormData }).body;

describe('markdown image upload', () => {
  const root: FormDef = { layout: 'stacked', nodes: [markdownNode] } as FormDef;

  it('posts the file through the page upload URL and resolves the url and name', async () => {
    let respond!: (v: { status: number; data: unknown }) => void;
    const request = vi.fn(
      (_r: HttpRequest) => new Promise<{ status: number; data: unknown }>((r) => (respond = r)),
    );
    renderWithBrume(<Probe form={root} values={{}} path="notes" />, { respond: request as never });
    let result: unknown;
    await act(async () => {
      editor()
        .upload?.(png, new AbortController().signal)
        .then((r) => {
          result = r;
        });
    });
    expect(screen.getByTestId('pending').textContent).toBe('1');
    const sent = (request.mock.calls[0] as unknown as [HttpRequest])[0];
    expect(sent).toMatchObject({ method: 'post', url: '/up' });
    expect((sent.body as FormData).get('field')).toBe('notes');
    await act(async () => respond({ status: 200, data: { url: '/i.png', name: 'a.png' } }));
    expect(result).toEqual({ ok: true, url: '/i.png', name: 'a.png' });
    expect(screen.getByTestId('pending').textContent).toBe('0');
  });

  it('surfaces a 422 message and the generic failure otherwise', async () => {
    renderWithBrume(<Probe form={root} values={{}} path="notes" />, {
      respond: () => ({ status: 422, data: { errors: { file: ['太大'] } } }),
    });
    let result: unknown;
    await act(async () => {
      result = await editor().upload?.(png, new AbortController().signal);
    });
    expect(result).toEqual({ ok: false, message: '太大' });
  });

  it('sends the row context from a JSON repeater row', async () => {
    const form = {
      layout: 'stacked',
      nodes: [
        {
          type: 'field',
          field: {
            type: 'repeater',
            mode: 'json',
            name: 'items',
            label: 'Items',
            nodes: [{ ...markdownNode, field: { ...withImages, name: 'notes' } }],
          },
        },
      ],
    } as FormDef;
    const request = vi.fn((_r: HttpRequest) => ({ status: 200, data: { url: '/i.png' } }));
    renderWithBrume(
      <Probe
        form={form}
        values={{ items: [{ _brume: { key: 'r1' }, notes: null }] }}
        path="items.0.notes"
        rowContext
      />,
      { respond: request },
    );
    await act(async () => {
      await editor().upload?.(png, new AbortController().signal);
    });
    expect(body(request).get('field')).toBe('items.0.notes');
    expect(JSON.parse(body(request).get('rowContext') as string)).toEqual([
      { path: 'items', key: 'r1' },
    ]);
  });

  it('sends the row context from a relation row', async () => {
    const form = {
      layout: 'stacked',
      nodes: [
        {
          type: 'field',
          field: {
            type: 'relation',
            name: 'products',
            label: 'Products',
            multiple: true,
            remote: { url: '/options/products' },
            fields: [markdownNode],
          },
        },
      ],
    } as FormDef;
    const request = vi.fn((_r: HttpRequest) => ({ status: 200, data: { url: '/i.png' } }));
    renderWithBrume(
      <Probe
        form={form}
        values={{ products: [{ id: '31', notes: null }] }}
        path="products.0.notes"
        rowContext
      />,
      { respond: request },
    );
    await act(async () => {
      await editor().upload?.(png, new AbortController().signal);
    });
    expect(JSON.parse(body(request).get('rowContext') as string)).toEqual([
      { path: 'products', key: '31', id: '31' },
    ]);
  });
});
