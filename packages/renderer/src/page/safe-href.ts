/** The server's rule for a button link: an absolute http(s) URL, or a path with a single leading "/". */
export function isButtonHref(href: string): boolean {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is rejected.
  if (/[\u0000-\u0020\u007f\\]/.test(href)) return false;
  if (/^\/(?![/\\])/.test(href)) return true;
  if (!/^https?:\/\/[^/?#]/i.test(href)) return false;
  try {
    return new URL(href).hostname !== '';
  } catch {
    return false;
  }
}

/** What an unsafe URL becomes before it reaches a brume-react component: a scheme they never follow. */
export const INERT_HREF = 'about:invalid';

/** `href` when it passes the button-link rule, otherwise a URL no component follows. */
export const checkedHref = (href: string): string => (isButtonHref(href) ? href : INERT_HREF);

/**
 * Whether `url` (already a button link) stays on this origin. Lazy content and dialog forms are
 * fetched with the session's CSRF header, which must never be sent to another site.
 */
export function isSameOrigin(url: string): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return new URL(url, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}
