import { micromark } from 'micromark';
import { gfm, gfmHtml } from 'micromark-extension-gfm';

/**
 * Markdown to HTML. This module is the lazy chunk's only entry: the editor and the view load it
 * on first use, so apps that show no Markdown never download micromark.
 *
 * Safe by construction. micromark does not render raw HTML unless `allowDangerousHtml` is set
 * (source HTML is escaped to text), and drops dangerous protocols unless `allowDangerousProtocol`
 * is set. Its own protocol list is wider than ours (irc, ircs, xmpp for links), so a second pass
 * over the parser's own `<a href` and `<img src` openings keeps only http, https and mailto links
 * and http, https and relative images. Every `<` in text or code is already `&lt;`, so those
 * openings can only have come from the parser.
 */

// Ruling: a URL without a scheme counts as relative, protocol-relative `//host/path` included (it
// reaches the same hosts as https). Tests pin this; do not tighten it without changing them.
const LINK_SCHEMES = new Set(['http', 'https', 'mailto']);
const IMAGE_SCHEMES = new Set(['http', 'https']);

function allowed(url: string, schemes: Set<string>): boolean {
  // Browsers ignore control characters and spaces inside a scheme.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point.
  const compact = url.replace(/[\u0000- ]/g, '');
  const scheme = /^([a-z][a-z\d+.-]*):/i.exec(compact);
  return !scheme || schemes.has((scheme[1] as string).toLowerCase());
}

export function renderMarkdown(source: string): string {
  const html = micromark(source, {
    extensions: [gfm()],
    htmlExtensions: [gfmHtml()],
  });
  return html
    .replace(/<a href="([^"]*)"/g, (_m, href: string) =>
      allowed(href, LINK_SCHEMES) && href !== ''
        ? `<a href="${href}" target="_blank" rel="noopener noreferrer"`
        : '<a',
    )
    .replace(/<img src="([^"]*)"/g, (_m, src: string) =>
      allowed(src, IMAGE_SCHEMES) && src !== '' ? `<img src="${src}"` : '<img',
    );
}
