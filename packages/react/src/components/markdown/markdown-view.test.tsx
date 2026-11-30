// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter } from '../../memory-adapter';
import { BrumeProvider } from '../../provider';
import { MarkdownContent, MarkdownView, markdownChunk } from './markdown-view';

function view(value: string | null) {
  return render(
    <BrumeProvider adapter={createMemoryAdapter()}>
      <MarkdownView value={value} />
    </BrumeProvider>,
  );
}

describe('MarkdownView', () => {
  it('renders the Markdown', async () => {
    view('# Title\n\n- [x] done\n\n| a |\n|---|\n| 1 |');
    await waitFor(() =>
      expect(document.querySelector('.br-markdown h1')?.textContent).toBe('Title'),
    );
    expect(document.querySelector('.br-markdown table')).not.toBeNull();
    expect(document.querySelector('.br-markdown input[type="checkbox"]')).not.toBeNull();
  });

  it('names every task-list checkbox after its own item text, nested items included', async () => {
    view('- [x] 茶葉**裝罐**\n  - [ ] 內袋 &amp; 封口\n- [ ] 外盒貼標\n- [ ] ![](/p.png)\n');
    await waitFor(() => expect(document.querySelector('.br-markdown input')).not.toBeNull());
    const boxes = [...document.querySelectorAll<HTMLInputElement>('.br-markdown input')];
    expect(boxes.map((box) => box.getAttribute('aria-label'))).toEqual([
      '茶葉裝罐',
      '內袋 & 封口',
      '外盒貼標',
      '待辦項目',
    ]);
    expect(boxes.map((box) => box.checked)).toEqual([true, false, false, false]);
    // A rendered task list is a record, not a form: none can be toggled.
    expect(boxes.every((box) => box.disabled)).toBe(true);
  });

  it.each([null, '', '  \n\t'])('shows the standard empty dash for %j', (value) => {
    view(value);
    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.getByText('沒有內容')).toBeTruthy();
    expect(document.querySelector('.br-markdown')).toBeNull();
  });

  it('shows hostile source as text: no script, no on* attribute, no unsafe URL', async () => {
    view(
      [
        '<script>alert(1)</script>',
        '<img src=x onerror=alert(1)>',
        '[a](javascript:alert(1))',
        '![b](data:text/html,<script>alert(1)</script>)',
        '<vbscript:msgbox(1)>',
        '[c](&#106;avascript&colon;alert(1))',
      ].join('\n\n'),
    );
    await waitFor(() => expect(document.querySelector('.br-markdown')).not.toBeNull());
    const root = document.querySelector('.br-markdown') as HTMLElement;
    expect(root.querySelector('script, iframe, object, embed')).toBeNull();
    for (const el of root.querySelectorAll('*'))
      for (const name of el.getAttributeNames()) expect(name.startsWith('on')).toBe(false);
    for (const a of root.querySelectorAll('a')) expect(a.hasAttribute('href')).toBe(false);
    for (const img of root.querySelectorAll('img')) expect(img.hasAttribute('src')).toBe(false);
    expect(root.textContent).toContain('<script>alert(1)</script>');
  });

  it('does not touch the source text it was given', () => {
    const source = '<b>x</b>';
    view(source);
    expect(source).toBe('<b>x</b>');
  });

  it('forwards className', async () => {
    render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <MarkdownView value="x" className="extra" />
      </BrumeProvider>,
    );
    await waitFor(() => expect(document.querySelector('.br-markdown.extra')).not.toBeNull());
    vi.restoreAllMocks();
  });
});

describe('MarkdownContent memoisation', () => {
  it('does not render again when the parent re-renders with the same value', async () => {
    const renderMarkdown = vi.fn((s: string) => `<p>${s}</p>`);
    vi.spyOn(markdownChunk, 'load').mockResolvedValue({ renderMarkdown });
    const tree = (value: string, other: number) => (
      <BrumeProvider adapter={createMemoryAdapter()}>
        <span>{other}</span>
        <MarkdownContent value={value} />
      </BrumeProvider>
    );
    const { rerender } = render(tree('a', 0));
    await waitFor(() => expect(document.querySelector('.br-markdown')?.textContent).toBe('a'));
    const calls = renderMarkdown.mock.calls.length;
    rerender(tree('a', 1));
    rerender(tree('a', 2));
    expect(renderMarkdown.mock.calls.length).toBe(calls);
    rerender(tree('b', 2));
    expect(renderMarkdown.mock.calls.length).toBe(calls + 1);
    vi.restoreAllMocks();
  });
});

describe('in-view # links', () => {
  const NOTE = 'text[^a]\n\n[^a]: note';
  const two = () =>
    render(
      <BrumeProvider adapter={createMemoryAdapter()}>
        <div data-testid="one">
          <MarkdownView value={NOTE} />
        </div>
        <div data-testid="two">
          <MarkdownView value={NOTE} />
        </div>
      </BrumeProvider>,
    );

  it('a footnote link focuses the element in its own view and leaves location.hash alone', async () => {
    window.location.hash = '#/route';
    two();
    await waitFor(() => expect(document.querySelectorAll('a[data-footnote-ref]').length).toBe(2));
    const second = screen.getByTestId('two');
    const link = second.querySelector('a[data-footnote-ref]') as HTMLAnchorElement;
    const notPrevented = fireEvent.click(link);
    expect(notPrevented).toBe(false);
    expect(window.location.hash).toBe('#/route');
    const target = second.querySelector('#user-content-fn-a') as HTMLElement;
    expect(document.activeElement).toBe(target);
    expect(target.getAttribute('tabindex')).toBe('-1');
  });

  it('the back-link returns to the reference in the same view', async () => {
    two();
    await waitFor(() =>
      expect(document.querySelectorAll('a[data-footnote-backref]').length).toBe(2),
    );
    const first = screen.getByTestId('one');
    fireEvent.click(first.querySelector('a[data-footnote-backref]') as HTMLAnchorElement);
    expect(document.activeElement).toBe(first.querySelector('#user-content-fnref-a'));
  });

  it('leaves ordinary links alone', async () => {
    view('[x](https://example.com)');
    await waitFor(() => expect(document.querySelector('.br-markdown a')).not.toBeNull());
    const link = document.querySelector('.br-markdown a') as HTMLAnchorElement;
    link.addEventListener('click', (e) => e.preventDefault(), { once: true });
    expect(fireEvent.click(link)).toBe(false); // only our own listener prevented it
  });
});
