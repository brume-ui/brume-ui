// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter } from '../../memory-adapter';
import { BrumeProvider } from '../../provider';
import {
  MarkdownEditor,
  type MarkdownEditorProps,
  modifierName,
  replaceText,
} from './markdown-editor';
import { markdownChunk } from './markdown-view';

let width = 0;
const resizeCallbacks: (() => void)[] = [];

beforeEach(() => {
  width = 0;
  resizeCallbacks.length = 0;
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => width,
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        resizeCallbacks.push(cb);
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (document as { execCommand?: unknown }).execCommand;
});

function Harness({
  initial = '',
  onValue,
  ...rest
}: { initial?: string; onValue?(v: string): void } & Partial<MarkdownEditorProps>) {
  const [value, setValue] = useState(initial);
  return (
    <MarkdownEditor
      id="body"
      {...rest}
      value={value}
      onChange={(v) => {
        setValue(v);
        onValue?.(v);
      }}
    />
  );
}

function renderEditor(props: Parameters<typeof Harness>[0] = {}) {
  return render(
    <BrumeProvider adapter={createMemoryAdapter()}>
      <Harness {...props} />
    </BrumeProvider>,
  );
}

function area(): HTMLTextAreaElement {
  return document.getElementById('body') as HTMLTextAreaElement;
}

function select(start: number, end = start) {
  const el = area();
  el.focus();
  el.setSelectionRange(start, end);
}

function press(init: KeyboardEventInit & { key: string }) {
  return fireEvent.keyDown(area(), init);
}

describe('toolbar', () => {
  it('is a toolbar with one tab stop and arrow-key roving', () => {
    renderEditor();
    const bar = screen.getByRole('toolbar');
    const buttons = Array.from(bar.querySelectorAll('button'));
    expect(buttons.length).toBe(11);
    expect(buttons.map((b) => b.tabIndex)).toEqual([0, ...Array(10).fill(-1)]);
    buttons[0]?.focus();
    fireEvent.keyDown(bar, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(buttons[1]);
    expect(buttons[1]?.tabIndex).toBe(0);
    expect(buttons[0]?.tabIndex).toBe(-1);
    fireEvent.keyDown(bar, { key: 'End' });
    expect(document.activeElement).toBe(buttons[10]);
    fireEvent.keyDown(bar, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(buttons[0]);
    fireEvent.keyDown(bar, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(buttons[10]);
    fireEvent.keyDown(bar, { key: 'Home' });
    expect(document.activeElement).toBe(buttons[0]);
  });

  it('applies an action to the selection through the setRangeText fallback', () => {
    const onValue = vi.fn();
    renderEditor({ initial: 'hello world', onValue });
    select(6, 11);
    fireEvent.click(screen.getByRole('button', { name: /^粗體/ }));
    expect(area().value).toBe('hello **world**');
    expect(onValue).toHaveBeenLastCalledWith('hello **world**');
    expect(area().selectionStart).toBe(8);
    expect(area().selectionEnd).toBe(13);
    // Toggles off.
    fireEvent.click(screen.getByRole('button', { name: /^粗體/ }));
    expect(area().value).toBe('hello world');
  });

  it('inserts a placeholder on an empty selection', () => {
    renderEditor();
    fireEvent.click(screen.getByRole('button', { name: /^斜體/ }));
    expect(area().value).toBe('*文字*');
    expect(area().value.slice(area().selectionStart, area().selectionEnd)).toBe('文字');
  });

  it('prefixes every line of a multi-line selection', () => {
    renderEditor({ initial: 'a\nb\nc' });
    select(0, 5);
    fireEvent.click(screen.getByRole('button', { name: '項目清單' }));
    expect(area().value).toBe('- a\n- b\n- c');
  });

  it('keeps the selection mid-click: mousedown on a button does not take focus away', () => {
    renderEditor({ initial: 'x' });
    const button = screen.getByRole('button', { name: /^粗體/ });
    expect(fireEvent.mouseDown(button)).toBe(false); // default prevented
  });
});

describe('edits go through execCommand when it works', () => {
  it('uses insertText on the focused textarea and keeps the selection it computed', () => {
    const exec = vi.fn((cmd: string, _ui?: boolean, text?: string) => {
      const el = document.activeElement as HTMLTextAreaElement;
      if (cmd === 'insertText')
        el.setRangeText(text ?? '', el.selectionStart, el.selectionEnd, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    });
    (document as unknown as { execCommand: typeof exec }).execCommand = exec;
    const setRange = vi.spyOn(HTMLTextAreaElement.prototype, 'setRangeText');
    renderEditor({ initial: 'ab cd' });
    select(3, 5);
    fireEvent.click(screen.getByRole('button', { name: /^粗體/ }));
    expect(exec).toHaveBeenCalledTimes(1);
    expect(exec.mock.calls[0]).toEqual(['insertText', false, '**cd**']);
    expect(area().value).toBe('ab **cd**');
    expect(area().selectionStart).toBe(5);
    expect(area().selectionEnd).toBe(7);
    // The mocked execCommand performed the edit itself; the fallback ran only inside it.
    expect(setRange).toHaveBeenCalledTimes(1);
  });

  it('falls back to setRangeText when execCommand refuses', () => {
    const exec = vi.fn(() => false);
    (document as unknown as { execCommand: typeof exec }).execCommand = exec;
    renderEditor({ initial: 'ab' });
    select(0, 2);
    fireEvent.click(screen.getByRole('button', { name: /^粗體/ }));
    expect(exec).toHaveBeenCalled();
    expect(area().value).toBe('**ab**');
  });

  it('falls back when execCommand throws', () => {
    (document as unknown as { execCommand: () => never }).execCommand = () => {
      throw new Error('nope');
    };
    renderEditor({ initial: 'ab' });
    select(0, 2);
    fireEvent.click(screen.getByRole('button', { name: /^粗體/ }));
    expect(area().value).toBe('**ab**');
  });

  it('replaceText edits only the changed range and never splits a surrogate pair', () => {
    const el = document.createElement('textarea');
    document.body.append(el);
    el.value = 'a😀b';
    replaceText(el, { text: 'a😁b', selStart: 3, selEnd: 3 });
    expect(el.value).toBe('a😁b');
    el.remove();
  });
});

describe('keyboard', () => {
  it.each([
    ['b', '**文字**'],
    ['i', '*文字*'],
    ['k', '[文字](https://)'],
  ])('Ctrl+%s runs its action', (key, expected) => {
    renderEditor();
    press({ key, ctrlKey: true });
    expect(area().value).toBe(expected);
  });

  it('on Apple platforms Cmd+B works and the default is prevented; Ctrl+B is left to the browser', () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    renderEditor({ initial: 'x' });
    select(0, 1);
    expect(press({ key: 'b', ctrlKey: true })).toBe(true);
    expect(area().value).toBe('x');
    expect(press({ key: 'b', metaKey: true })).toBe(false);
    expect(area().value).toBe('**x**');
  });

  it('elsewhere Ctrl+B works and Meta+B is left alone', () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('Win32');
    renderEditor({ initial: 'x' });
    select(0, 1);
    expect(press({ key: 'b', metaKey: true })).toBe(true);
    expect(area().value).toBe('x');
    expect(press({ key: 'b', ctrlKey: true })).toBe(false);
    expect(area().value).toBe('**x**');
  });

  it('leaves other Ctrl combinations alone', () => {
    renderEditor({ initial: 'x' });
    expect(press({ key: 'z', ctrlKey: true })).toBe(true);
    expect(press({ key: 'b', ctrlKey: true, shiftKey: true })).toBe(true);
    expect(area().value).toBe('x');
  });

  it('Enter continues a list item and ends the list on an empty item', () => {
    renderEditor({ initial: '- one' });
    select(5);
    expect(press({ key: 'Enter' })).toBe(false);
    expect(area().value).toBe('- one\n- ');
    expect(press({ key: 'Enter' })).toBe(false);
    expect(area().value).toBe('- one\n');
  });

  it('Enter outside a list, and Shift+Enter, keep the browser default', () => {
    renderEditor({ initial: 'plain' });
    select(5);
    expect(press({ key: 'Enter' })).toBe(true);
    area().value = '- a';
    select(3);
    expect(press({ key: 'Enter', shiftKey: true })).toBe(true);
  });

  it('never intercepts Tab', () => {
    renderEditor({ initial: '- a' });
    select(3);
    expect(press({ key: 'Tab' })).toBe(true);
    expect(press({ key: 'Tab', shiftKey: true })).toBe(true);
    expect(area().value).toBe('- a');
  });
});

describe('reveal (a form focusing the field)', () => {
  it('a hidden textarea on the preview tab: the reveal event shows the edit tab', () => {
    renderEditor({ initial: 'x' });
    fireEvent.click(screen.getByRole('tab', { name: '預覽' }));
    expect(area().closest('[hidden]')).not.toBeNull();
    area().dispatchEvent(new CustomEvent('brume:reveal', { bubbles: true }));
    expect(area().closest('[hidden]')).toBeNull();
    expect(screen.getByRole('tab', { name: '編輯' }).getAttribute('aria-selected')).toBe('true');
    area().focus();
    expect(document.activeElement).toBe(area());
  });
});

describe('IME composition', () => {
  it('ignores shortcuts and Enter while a key event reports isComposing', () => {
    renderEditor({ initial: '- a' });
    select(3);
    expect(press({ key: 'Enter', isComposing: true })).toBe(true);
    expect(press({ key: 'b', ctrlKey: true, isComposing: true })).toBe(true);
    expect(press({ key: 'Enter', keyCode: 229 })).toBe(true);
    expect(area().value).toBe('- a');
  });

  it('ignores shortcuts, Enter and toolbar clicks between compositionstart and compositionend', () => {
    renderEditor({ initial: '- a' });
    select(3);
    fireEvent.compositionStart(area());
    expect(press({ key: 'Enter' })).toBe(true);
    press({ key: 'b', ctrlKey: true });
    fireEvent.click(screen.getByRole('button', { name: /^粗體/ }));
    expect(area().value).toBe('- a');
    fireEvent.compositionEnd(area());
    press({ key: 'Enter' });
    expect(area().value).toBe('- a\n- ');
  });
});

describe('disabled and read-only', () => {
  it('disabled: textarea and every tool are disabled', () => {
    renderEditor({ initial: 'x', disabled: true });
    expect(area().disabled).toBe(true);
    for (const b of screen.getByRole('toolbar').querySelectorAll('button')) {
      expect((b as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it('read-only: text is selectable but nothing edits it', () => {
    renderEditor({ initial: 'x', readOnly: true });
    expect(area().readOnly).toBe(true);
    for (const b of screen.getByRole('toolbar').querySelectorAll('button')) {
      expect((b as HTMLButtonElement).disabled).toBe(true);
    }
    select(0, 1);
    press({ key: 'b', ctrlKey: true });
    expect(area().value).toBe('x');
  });

  it('shows invalid and wires aria attributes onto the textarea', () => {
    renderEditor({ invalid: true, 'aria-describedby': 'hint', 'aria-required': true });
    expect(area().getAttribute('aria-invalid')).toBe('true');
    expect(area().getAttribute('aria-describedby')).toBe('hint');
    expect(area().getAttribute('aria-required')).toBe('true');
  });
});

describe('counter', () => {
  it('appears from 90 % of maxLength and counts code points', () => {
    const { rerender } = render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <MarkdownEditor id="body" value={'😀'.repeat(8)} onChange={() => {}} maxLength={10} />
      </BrumeProvider>,
    );
    expect(screen.queryByText(/\/ 10/)).toBeNull();
    rerender(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <MarkdownEditor id="body" value={'😀'.repeat(9)} onChange={() => {}} maxLength={10} />
      </BrumeProvider>,
    );
    const counter = screen.getByText('9 / 10 字');
    expect(counter.hasAttribute('data-over')).toBe(false);
    expect(area().getAttribute('aria-describedby')).toContain(counter.id);
    rerender(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <MarkdownEditor id="body" value={'😀'.repeat(11)} onChange={() => {}} maxLength={10} />
      </BrumeProvider>,
    );
    expect(screen.getByText('11 / 10 字').hasAttribute('data-over')).toBe(true);
  });

  it('is absent without maxLength', () => {
    renderEditor({ initial: 'x'.repeat(500) });
    expect(screen.queryByText(/字$/)).toBeNull();
  });
});

describe('layout and preview', () => {
  it('below 720 px: two tabs, the preview loads when first shown', async () => {
    const load = vi.spyOn(markdownChunk, 'load');
    width = 500;
    renderEditor({ initial: '**bold**' });
    const edit = screen.getByRole('tab', { name: '編輯' });
    const preview = screen.getByRole('tab', { name: '預覽' });
    expect(edit.getAttribute('aria-selected')).toBe('true');
    expect(area().closest('[role="tabpanel"]')?.hasAttribute('hidden')).toBe(false);
    expect(load).not.toHaveBeenCalled();
    fireEvent.click(preview);
    await waitFor(() =>
      expect(document.querySelector('.br-markdown strong')?.textContent).toBe('bold'),
    );
    expect(load).toHaveBeenCalled();
    expect(area().closest('[role="tabpanel"]')?.hasAttribute('hidden')).toBe(true);
    // The textarea stays mounted across tabs.
    expect(area()).not.toBeNull();
    fireEvent.click(edit);
    expect(area().closest('[role="tabpanel"]')?.hasAttribute('hidden')).toBe(false);
  });

  it('arrow keys move between the tabs', () => {
    width = 500;
    renderEditor();
    const list = screen.getByRole('tablist');
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: '預覽' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(list, { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: '編輯' }).getAttribute('aria-selected')).toBe('true');
  });

  it('from 720 px: side by side, no tabs, preview follows the text after the debounce', async () => {
    width = 900;
    renderEditor({ initial: '# one' });
    expect(screen.queryByRole('tablist')).toBeNull();
    await waitFor(() => expect(document.querySelector('.br-markdown h1')?.textContent).toBe('one'));
    fireEvent.change(area(), { target: { value: '# two' } });
    // Not yet: the preview waits 150 ms after the last change.
    expect(document.querySelector('.br-markdown h1')?.textContent).toBe('one');
    await waitFor(() => expect(document.querySelector('.br-markdown h1')?.textContent).toBe('two'));
  });

  it('switches layout when its own width changes, keeping the textarea element', () => {
    width = 500;
    renderEditor({ initial: 'x' });
    const el = area();
    expect(screen.getByRole('tablist')).toBeTruthy();
    width = 800;
    act(() => {
      for (const cb of resizeCallbacks) cb();
    });
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(area()).toBe(el);
  });

  it('a failed preview chunk shows a retry that loads again', async () => {
    width = 900;
    const real = markdownChunk.load.bind(markdownChunk);
    const load = vi
      .spyOn(markdownChunk, 'load')
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementation(real);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderEditor({ initial: '# hi' });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('預覽載入失敗');
    fireEvent.click(screen.getByRole('button', { name: '重試' }));
    await waitFor(() => expect(document.querySelector('.br-markdown h1')?.textContent).toBe('hi'));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('preview of hostile source holds no executable markup', async () => {
    width = 900;
    renderEditor({ initial: '<script>alert(1)</script>\n\n[x](javascript:alert(1))' });
    await waitFor(() => expect(document.querySelector('.br-markdown')).not.toBeNull());
    const root = document.querySelector('.br-markdown') as HTMLElement;
    expect(root.querySelector('script')).toBeNull();
    expect(root.querySelector('a')?.hasAttribute('href')).toBe(false);
  });
});

describe('images', () => {
  const images = { accept: ['image/png', 'image/jpeg'], maxSize: 1000 };
  const png = (name = 'cat.png', size = 10) =>
    new File([new Uint8Array(size)], name, { type: 'image/png' });

  function imageButton() {
    return screen.getByRole('button', { name: '插入圖片' });
  }

  it('offers the button only with both images and upload', () => {
    const { unmount } = renderEditor({ images });
    expect(screen.queryByRole('button', { name: '插入圖片' })).toBeNull();
    unmount();
    renderEditor({ upload: vi.fn() });
    expect(screen.queryByRole('button', { name: '插入圖片' })).toBeNull();
  });

  it('button opens the file input; a chosen file is uploaded and the placeholder replaced', async () => {
    let resolve!: (v: { ok: true; url: string; name?: string }) => void;
    const upload = vi.fn(
      (_file: File, _signal: AbortSignal) =>
        new Promise<{ ok: true; url: string; name?: string }>((r) => (resolve = r)),
    );
    renderEditor({ initial: 'before after', images, upload });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const click = vi.spyOn(input, 'click').mockImplementation(() => {});
    fireEvent.click(imageButton());
    expect(click).toHaveBeenCalled();
    select(7);
    fireEvent.change(input, { target: { files: [png()] } });
    expect(area().value).toBe('before ![上傳中… 1]()after');
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload.mock.calls[0]?.[1]).toBeInstanceOf(AbortSignal);
    await act(async () => resolve({ ok: true, url: '/files/cat.png', name: 'cat.png' }));
    expect(area().value).toBe('before ![cat](/files/cat.png)after');
  });

  it('paste of an image file uploads it; paste of text is left alone', async () => {
    const upload = vi.fn(async () => ({
      ok: true as const,
      url: 'https://cdn.example.com/a b.png',
    }));
    renderEditor({ images, upload });
    const file = png('shot.png');
    const prevented = !fireEvent.paste(area(), {
      clipboardData: { files: [file], types: ['Files'] },
    });
    expect(prevented).toBe(true);
    await waitFor(() => expect(area().value).toBe('![shot](https://cdn.example.com/a%20b.png)'));
    const textPaste = fireEvent.paste(area(), {
      clipboardData: { files: [], types: ['text/plain'] },
    });
    expect(textPaste).toBe(true);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('drop of an image file uploads it; any file drag is kept from opening in the page', async () => {
    const upload = vi.fn(async () => ({ ok: true as const, url: '/a.png' }));
    const { container } = renderEditor({ images, upload });
    const root = container.firstElementChild as HTMLElement;
    expect(fireEvent.dragOver(root, { dataTransfer: { types: ['Files'] } })).toBe(false);
    expect(fireEvent.dragOver(root, { dataTransfer: { types: ['text/plain'] } })).toBe(true);
    expect(
      fireEvent.drop(root, { dataTransfer: { types: ['Files'], files: [png('d.png')] } }),
    ).toBe(false);
    await waitFor(() => expect(area().value).toBe('![d](/a.png)'));
  });

  it('drop without image upload still stops the browser opening the file', () => {
    const { container } = renderEditor();
    const root = container.firstElementChild as HTMLElement;
    expect(fireEvent.drop(root, { dataTransfer: { types: ['Files'], files: [png()] } })).toBe(
      false,
    );
    expect(area().value).toBe('');
  });

  it('rejects a wrong type and an oversize file before uploading', async () => {
    const upload = vi.fn();
    renderEditor({ images, upload });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'a.gif', { type: 'image/gif' })] },
    });
    expect((await screen.findByRole('alert')).textContent).toContain('不支援這種檔案格式');
    fireEvent.change(input, { target: { files: [png('big.png', 5000)] } });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('檔案超過'));
    expect(upload).not.toHaveBeenCalled();
    expect(area().value).toBe('');
    expect(area().getAttribute('aria-describedby')).toContain(screen.getByRole('alert').id);
  });

  it('a failed upload removes the placeholder and shows the message', async () => {
    const upload = vi.fn(async () => ({ ok: false as const, message: '伺服器拒絕了這張圖片' }));
    renderEditor({ initial: 'text', images, upload });
    select(4);
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [png()] },
    });
    expect((await screen.findByRole('alert')).textContent).toBe('伺服器拒絕了這張圖片');
    expect(area().value).toBe('text');
  });

  it('a thrown upload counts as failed', async () => {
    const upload = vi.fn(async () => {
      throw new Error('boom');
    });
    renderEditor({ images, upload });
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [png()] },
    });
    expect((await screen.findByRole('alert')).textContent).toContain('上傳失敗');
    expect(area().value).toBe('');
  });

  it.each(['javascript:alert(1)', 'data:image/png;base64,AAAA', ''])(
    'an unsafe returned URL (%j) is refused',
    async (url) => {
      const upload = vi.fn(async () => ({ ok: true as const, url }));
      renderEditor({ images, upload });
      fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
        target: { files: [png()] },
      });
      expect((await screen.findByRole('alert')).textContent).toContain('上傳失敗');
      expect(area().value).toBe('');
    },
  );

  it('escapes brackets in the name and parentheses in the URL', async () => {
    const upload = vi.fn(async () => ({
      ok: true as const,
      url: '/a(1).png',
      name: 'x[1]y.png',
    }));
    renderEditor({ images, upload });
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [png()] },
    });
    await waitFor(() => expect(area().value).toBe('![x 1 y](/a%281%29.png)'));
  });

  function uploadWithResolver() {
    let resolve!: (v: { ok: true; url: string }) => void;
    const upload = vi.fn(() => new Promise<{ ok: true; url: string }>((r) => (resolve = r)));
    return { upload, resolve: (v: { ok: true; url: string }) => resolve(v) };
  }
  const choose = () =>
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [png()] },
    });
  const typed = (value: string, inputType: string) =>
    fireEvent.input(area(), { target: { value }, inputType });

  it('placeholder lost through UNDO: the finished upload is inserted at the caret', async () => {
    const { upload, resolve } = uploadWithResolver();
    const onValue = vi.fn();
    renderEditor({ images, upload, onValue });
    choose();
    typed('rewritten', 'historyUndo');
    select(3);
    await act(async () => resolve({ ok: true, url: '/a.png' }));
    expect(area().value).toBe('rew![cat](/a.png)ritten');
    expect(onValue).toHaveBeenLastCalledWith('rew![cat](/a.png)ritten');
  });

  it('a placeholder deleted by hand cancels the upload: nothing is inserted', async () => {
    const { upload, resolve } = uploadWithResolver();
    renderEditor({ images, upload });
    choose();
    typed('', 'deleteContentBackward');
    await act(async () => resolve({ ok: true, url: '/a.png' }));
    expect(area().value).toBe('');
  });

  it('select-all and paste over the placeholder cancels the upload', async () => {
    const { upload, resolve } = uploadWithResolver();
    renderEditor({ images, upload });
    choose();
    typed('pasted', 'insertFromPaste');
    select(6);
    await act(async () => resolve({ ok: true, url: '/a.png' }));
    expect(area().value).toBe('pasted');
  });

  it('a value replaced from outside cancels the upload', async () => {
    const { upload, resolve } = uploadWithResolver();
    const onChange = vi.fn();
    const view = (value: string) => (
      <BrumeProvider adapter={createMemoryAdapter()}>
        <MarkdownEditor
          id="body"
          value={value}
          onChange={onChange}
          images={images}
          upload={upload}
        />
      </BrumeProvider>
    );
    const { rerender } = render(view(''));
    choose();
    rerender(view('![上傳中… 1]()'));
    rerender(view('from the server'));
    onChange.mockClear();
    await act(async () => resolve({ ok: true, url: '/a.png' }));
    expect(area().value).toBe('from the server');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a failed upload whose placeholder is gone inserts nothing', async () => {
    let resolve!: (v: { ok: false; message: string }) => void;
    const upload = vi.fn(() => new Promise<{ ok: false; message: string }>((r) => (resolve = r)));
    renderEditor({ images, upload });
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [png()] },
    });
    fireEvent.change(area(), { target: { value: 'rewritten' } });
    await act(async () => resolve({ ok: false, message: 'no' }));
    expect(area().value).toBe('rewritten');
  });

  it('a placeholder brought back by undo after its upload finished is stripped on blur and reported', async () => {
    const upload = vi.fn(async () => ({ ok: true as const, url: '/a.png' }));
    const onValue = vi.fn();
    renderEditor({ images, upload, onValue });
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [png()] },
    });
    await waitFor(() => expect(area().value).toBe('![cat](/a.png)'));
    // What native undo does: the old text, placeholder included, returns.
    fireEvent.change(area(), { target: { value: 'a ![上傳中… 1]() b' } });
    expect(area().value).toContain('![上傳中… 1]()');
    fireEvent.blur(area());
    expect(area().value).toBe('a  b');
    expect(onValue).toHaveBeenLastCalledWith('a  b');
  });

  it('keeps the caret in place when stale placeholders before it are stripped', async () => {
    const upload = vi.fn(async () => ({ ok: true as const, url: '/a.png' }));
    renderEditor({ images, upload });
    choose();
    await waitFor(() => expect(area().value).toBe('![cat](/a.png)'));
    typed('![上傳中… 1]()abc', 'historyUndo');
    select(12); // after "a"
    fireEvent.blur(area());
    expect(area().value).toBe('abc');
    expect([area().selectionStart, area().selectionEnd]).toEqual([1, 1]);
  });

  it('never strips a look-alike placeholder this editor did not create', () => {
    const onBlur = vi.fn();
    const onValue = vi.fn();
    renderEditor({
      initial: 'saved ![上傳中… 3]() text',
      images,
      upload: vi.fn(),
      onBlur,
      onValue,
    });
    fireEvent.blur(area());
    expect(area().value).toBe('saved ![上傳中… 3]() text');
    expect(onValue).not.toHaveBeenCalled();
    expect(onBlur).toHaveBeenCalled();
  });

  it('a placeholder still in flight survives a blur', () => {
    const upload = vi.fn(() => new Promise<never>(() => {}));
    renderEditor({ images, upload });
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [png()] },
    });
    fireEvent.blur(area());
    expect(area().value).toBe('![上傳中… 1]()');
  });

  it('strips a stale placeholder when another upload settles, keeping the one in flight', async () => {
    const resolvers: ((v: { ok: true; url: string }) => void)[] = [];
    const upload = vi.fn(() => new Promise<{ ok: true; url: string }>((r) => resolvers.push(r)));
    renderEditor({ images, upload });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [png('one.png')] } });
    fireEvent.change(input, { target: { files: [png('two.png')] } });
    await act(async () => resolvers[0]?.({ ok: true, url: '/1.png' }));
    // A copy of the finished placeholder comes back, as after an undo.
    typed(`${area().value}![上傳中… 1]()`, 'historyUndo');
    await act(async () => resolvers[1]?.({ ok: true, url: '/2.png' }));
    expect(area().value).toBe('![one](/1.png)![two](/2.png)');
  });

  it('aborts uploads in flight on unmount and never reports back', async () => {
    let signal!: AbortSignal;
    let resolve!: (v: { ok: true; url: string }) => void;
    const upload = vi.fn((_file: File, s: AbortSignal) => {
      signal = s;
      return new Promise<{ ok: true; url: string }>((r) => (resolve = r));
    });
    const { unmount } = renderEditor({ images, upload });
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [png()] },
    });
    expect(signal.aborted).toBe(false);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => resolve({ ok: true, url: '/a.png' }));
    expect(error).not.toHaveBeenCalled();
  });

  it('marks the editor busy while uploading', async () => {
    let resolve!: (v: { ok: true; url: string }) => void;
    const upload = vi.fn(() => new Promise<{ ok: true; url: string }>((r) => (resolve = r)));
    const { container } = renderEditor({ images, upload });
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [png()] },
    });
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute('aria-busy')).toBe('true');
    await act(async () => resolve({ ok: true, url: '/a.png' }));
    expect(root.hasAttribute('aria-busy')).toBe(false);
  });

  it('read-only ignores image paste and drop', () => {
    const upload = vi.fn();
    const { container } = renderEditor({ images, upload, readOnly: true });
    fireEvent.paste(area(), { clipboardData: { files: [png()], types: ['Files'] } });
    fireEvent.drop(container.firstElementChild as HTMLElement, {
      dataTransfer: { types: ['Files'], files: [png()] },
    });
    expect(upload).not.toHaveBeenCalled();
  });
});

describe('fix round 1', () => {
  const images = { accept: ['image/png'], maxSize: 1000 };
  const png = (name: string) => new File([new Uint8Array(4)], name, { type: 'image/png' });
  const fileInput = () => document.querySelector('input[type="file"]') as HTMLInputElement;

  it('two uploads resolving in reverse order keep each name next to its own URL', async () => {
    const resolvers: ((v: { ok: true; url: string }) => void)[] = [];
    const upload = vi.fn(
      (_f: File, _s: AbortSignal) =>
        new Promise<{ ok: true; url: string }>((r) => {
          resolvers.push(r);
        }),
    );
    renderEditor({ images, upload });
    fireEvent.change(fileInput(), { target: { files: [png('one.png'), png('two.png')] } });
    expect(area().value).toContain('![上傳中… 1]()');
    expect(area().value).toContain('![上傳中… 2]()');
    await act(async () => resolvers[1]?.({ ok: true, url: '/two.png' }));
    await act(async () => resolvers[0]?.({ ok: true, url: '/one.png' }));
    expect(area().value).toContain('![one](/one.png)');
    expect(area().value).toContain('![two](/two.png)');
    expect(area().value.indexOf('one')).toBeLessThan(area().value.indexOf('two'));
  });

  it('a failure removes only its own placeholder while another upload is pending', async () => {
    const resolvers: ((v: { ok: boolean; url?: string; message?: string }) => void)[] = [];
    const upload = vi.fn(
      (_f: File, _s: AbortSignal) =>
        new Promise<{ ok: true; url: string } | { ok: false; message: string }>((r) => {
          resolvers.push(r as never);
        }),
    );
    renderEditor({ images, upload });
    fireEvent.change(fileInput(), { target: { files: [png('a.png'), png('b.png')] } });
    await act(async () => resolvers[0]?.({ ok: false, message: 'nope' }));
    expect(area().value).toBe('![上傳中… 2]()');
    await act(async () => resolvers[1]?.({ ok: true, url: '/b.png' }));
    expect(area().value).toBe('![b](/b.png)');
  });

  it('the image insert refocuses the textarea so execCommand (native undo) is used', () => {
    const exec = vi.fn((cmd: string, _ui?: boolean, text?: string) => {
      const el = document.activeElement as HTMLTextAreaElement;
      el.setRangeText(text ?? '', el.selectionStart, el.selectionEnd, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return cmd === 'insertText';
    });
    (document as unknown as { execCommand: typeof exec }).execCommand = exec;
    renderEditor({ initial: 'ab', images, upload: vi.fn(() => new Promise<never>(() => {})) });
    select(1);
    const button = screen.getByRole('button', { name: '插入圖片' });
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.change(fileInput(), { target: { files: [png('a.png')] } });
    expect(exec).toHaveBeenCalledWith('insertText', false, '![上傳中… 1]()');
    expect(area().value).toBe('a![上傳中… 1]()b');
    expect(document.activeElement).toBe(area());
  });

  it('toolbar actions use execCommand even when the button had focus', () => {
    const exec = vi.fn((_c: string, _u?: boolean, text?: string) => {
      const el = document.activeElement as HTMLTextAreaElement;
      el.setRangeText(text ?? '', el.selectionStart, el.selectionEnd, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    });
    (document as unknown as { execCommand: typeof exec }).execCommand = exec;
    renderEditor({ initial: 'ab' });
    select(0, 2);
    const button = screen.getByRole('button', { name: /^粗體/ });
    button.focus();
    fireEvent.click(button);
    expect(exec).toHaveBeenCalledTimes(1);
    expect(area().value).toBe('**ab**');
  });

  it('never double-applies when execCommand claims success with a different result', () => {
    (document as unknown as { execCommand: () => boolean }).execCommand = () => {
      const el = document.activeElement as HTMLTextAreaElement;
      el.setRangeText('WRONG', el.selectionStart, el.selectionEnd, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    };
    const onValue = vi.fn();
    renderEditor({ initial: 'ab', onValue });
    select(0, 2);
    fireEvent.click(screen.getByRole('button', { name: /^粗體/ }));
    expect(area().value).toBe('**ab**');
    expect(onValue).toHaveBeenLastCalledWith('**ab**');
  });

  it('tab navigation works when the id contains selector characters', () => {
    width = 500;
    render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <MarkdownEditor id="a.b:c[0]" value="" onChange={() => {}} />
      </BrumeProvider>,
    );
    const list = screen.getByRole('tablist');
    expect(() => fireEvent.keyDown(list, { key: 'ArrowRight' })).not.toThrow();
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: '預覽' }));
    fireEvent.keyDown(list, { key: 'Home' });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: '編輯' }));
  });

  it('paste with text and an image keeps the text paste and does not upload', () => {
    const upload = vi.fn();
    renderEditor({ images, upload });
    const both = fireEvent.paste(area(), {
      clipboardData: { files: [png('x.png')], types: ['text/plain', 'Files'] },
    });
    expect(both).toBe(true);
    expect(upload).not.toHaveBeenCalled();
  });

  it('modifierName: ⌘ on Apple platforms, Ctrl elsewhere', () => {
    expect(modifierName('MacIntel')).toBe('⌘');
    expect(modifierName('iPhone')).toBe('⌘');
    expect(modifierName('Win32')).toBe('Ctrl+');
    expect(modifierName('')).toBe('Ctrl+');
  });

  it('toolbar labels show the platform modifier', () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    renderEditor();
    expect(screen.getByRole('button', { name: '粗體 (⌘B)' })).toBeTruthy();
  });
});
