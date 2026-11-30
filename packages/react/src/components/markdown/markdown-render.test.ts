// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './markdown-render';

function mount(source: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = renderMarkdown(source);
  return root;
}

const HOSTILE: [string, string][] = [
  ['script tag', '<script>alert(1)</script>'],
  ['img onerror', '<img src=x onerror=alert(1)>'],
  ['inline html block', '<div onclick="x()">hi</div>'],
  ['javascript link', '[x](javascript:alert(1))'],
  ['mixed case javascript link', '[x](JaVaScRiPt:alert(1))'],
  ['entity obfuscated javascript link', '[x](&#106;avascript&colon;alert(1))'],
  ['tab obfuscated link', '[x](java\tscript:alert(1))'],
  ['tab obfuscated link in angle brackets', '[x](<java\tscript:alert(1)>)'],
  ['data image', '![x](data:text/html,<script>alert(1)</script>)'],
  ['vbscript autolink', '<vbscript:msgbox(1)>'],
  ['file link', '[x](file:///etc/passwd)'],
  ['irc link', '[x](irc://host/chan)'],
  ['xmpp link', '[x](xmpp:a@b.c)'],
  ['reference link', '[x][r]\n\n[r]: javascript:alert(1)'],
  ['html in link title', '[x](/a "<script>alert(1)</script>")'],
  ['svg image', '![x](javascript:alert(1))'],
  ['image onerror in alt', '![" onerror="alert(1)](/a.png)'],
];

describe('renderMarkdown: hostile input', () => {
  it.each(HOSTILE)('%s yields no executable markup and no unsafe URL', (_name, source) => {
    const html = renderMarkdown(source);
    const root = mount(source);
    expect(root.querySelector('script, iframe, object, embed, style, svg, form')).toBeNull();
    for (const el of root.querySelectorAll('*')) {
      for (const attr of el.getAttributeNames()) expect(attr.startsWith('on')).toBe(false);
    }
    for (const a of root.querySelectorAll('[href]')) {
      expect(a.getAttribute('href') ?? '').toMatch(/^(https?:|mailto:|[^:]*$)/i);
    }
    for (const img of root.querySelectorAll('img')) {
      const src = img.getAttribute('src');
      if (src !== null) expect(src).toMatch(/^(https?:|[^:]*$)/i);
    }
    expect(html).not.toMatch(/(href|src)="\s*(javascript|vbscript|data|file|irc|xmpp):/i);
  });

  it('shows raw HTML as text', () => {
    const root = mount('<script>alert(1)</script>');
    expect(root.textContent).toContain('<script>alert(1)</script>');
    expect(root.querySelector('script')).toBeNull();
  });

  it('drops the href of an unsafe link but keeps its text', () => {
    const root = mount('[click](javascript:alert(1))');
    const a = root.querySelector('a');
    expect(a?.hasAttribute('href')).toBe(false);
    expect(a?.textContent).toBe('click');
  });

  it('drops the src of an unsafe image', () => {
    expect(
      mount('![x](data:image/png;base64,AAAA)').querySelector('img')?.hasAttribute('src'),
    ).toBe(false);
  });

  it('rejects protocols micromark itself would allow (irc, xmpp)', () => {
    expect(mount('[x](irc://h/c)').querySelector('a')?.hasAttribute('href')).toBe(false);
    expect(mount('[x](xmpp:a@b.c)').querySelector('a')?.hasAttribute('href')).toBe(false);
  });
});

describe('renderMarkdown: allowed URLs', () => {
  it.each([
    ['https', '[x](https://example.com/a?b=1&c=2)', 'https://example.com/a?b=1&c=2'],
    ['http', '[x](http://example.com)', 'http://example.com'],
    ['mailto', '[x](mailto:a@example.com)', 'mailto:a@example.com'],
    ['relative path', '[x](/docs/a)', '/docs/a'],
    ['relative with colon after slash', '[x](docs/a:b)', 'docs/a:b'],
    ['fragment', '[x](#top)', '#top'],
  ])('keeps a %s link', (_n, source, href) => {
    expect(mount(source).querySelector('a')?.getAttribute('href')).toBe(href);
  });

  it('keeps http, https and relative images', () => {
    for (const src of ['https://e.com/a.png', 'http://e.com/a.png', '/a.png', 'a/b.png']) {
      expect(mount(`![alt](${src})`).querySelector('img')?.getAttribute('src')).toBe(src);
    }
  });

  it('gives every link rel and target', () => {
    const root = mount('[a](https://e.com) <https://f.com> www.g.com');
    const links = root.querySelectorAll('a');
    expect(links.length).toBe(3);
    for (const a of links) {
      expect(a.getAttribute('rel')).toBe('noopener noreferrer');
      expect(a.getAttribute('target')).toBe('_blank');
    }
  });

  it('does not add rel/target to text that merely looks like an anchor', () => {
    const html = renderMarkdown('`<a href="x">` and <a href="y">z</a>');
    expect(html).not.toMatch(/<a href="x"/);
    expect(html).toContain('&lt;a href=&quot;y&quot;&gt;');
    expect(mount('<a href="y">z</a>').querySelector('a')).toBeNull();
  });
});

describe('renderMarkdown: CommonMark + GFM', () => {
  it('renders headings, emphasis and code', () => {
    const root = mount('# T\n\n**b** *i* `c`\n\n```\nx < y\n```');
    expect(root.querySelector('h1')?.textContent).toBe('T');
    expect(root.querySelector('strong')?.textContent).toBe('b');
    expect(root.querySelector('em')?.textContent).toBe('i');
    expect(root.querySelector('pre code')?.textContent).toBe('x < y\n');
  });

  it('renders tables, strikethrough and task lists', () => {
    const root = mount('| a | b |\n|---|---|\n| 1 | 2 |\n\n~~gone~~\n\n- [x] done\n- [ ] todo');
    expect(root.querySelectorAll('table th').length).toBe(2);
    expect(root.querySelector('del')?.textContent).toBe('gone');
    const boxes = root.querySelectorAll('input[type="checkbox"]');
    expect(boxes.length).toBe(2);
    expect((boxes[0] as HTMLInputElement).checked).toBe(true);
    expect((boxes[0] as HTMLInputElement).disabled).toBe(true);
  });

  it('turns single newlines into soft breaks, as CommonMark does', () => {
    expect(renderMarkdown('a\nb')).toBe('<p>a\nb</p>');
  });

  it('returns an empty string for an empty source', () => {
    expect(renderMarkdown('')).toBe('');
  });
});

describe('renderMarkdown: protocol-relative URLs (ruling: allowed, same reach as https)', () => {
  it('keeps a protocol-relative link and image', () => {
    expect(mount('[x](//example.com)').querySelector('a')?.getAttribute('href')).toBe(
      '//example.com',
    );
    expect(mount('![x](//example.com/a.png)').querySelector('img')?.getAttribute('src')).toBe(
      '//example.com/a.png',
    );
  });
});

describe('renderMarkdown: tab-obfuscated scheme', () => {
  it('parses the angle-bracket form as a link and drops its href', () => {
    const a = mount('[x](<java\tscript:alert(1)>)').querySelector('a');
    expect(a).not.toBeNull();
    expect(a?.hasAttribute('href')).toBe(false);
  });
});

describe('renderMarkdown: footnotes', () => {
  const source = 'text[^a]\n\n[^a]: note';

  it('keeps in-page anchors in the page (no target, no rel)', () => {
    const root = mount(source);
    const inPage = root.querySelectorAll('a[href^="#"]');
    expect(inPage.length).toBe(2);
    for (const a of inPage) {
      expect(a.hasAttribute('target')).toBe(false);
      expect(a.hasAttribute('rel')).toBe(false);
    }
  });

  it('hides the heading with the prefixed utility and uses the given labels', () => {
    const root = mount('x');
    root.innerHTML = renderMarkdown(source, { footnotes: 'Notes', footnoteBack: 'Back up' });
    const h = root.querySelector('section[data-footnotes] h2');
    expect(h?.textContent).toBe('Notes');
    expect(h?.getAttribute('class')).toBe('br:sr-only');
    expect(root.querySelector('[data-footnote-backref]')?.getAttribute('aria-label')).toBe(
      'Back up',
    );
  });

  it('defaults to Traditional Chinese labels', () => {
    const root = mount(source);
    expect(root.querySelector('section h2')?.textContent).toBe('腳註');
  });
});

describe('renderMarkdown: images', () => {
  it('sends no referrer and loads lazily', () => {
    const img = mount('![a](https://e.com/a.png)').querySelector('img');
    expect(img?.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(img?.getAttribute('loading')).toBe('lazy');
  });
});
