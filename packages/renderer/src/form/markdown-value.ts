/** Line endings as the server stores them: `\r\n` and a lone `\r` become `\n`. */
export const normalizeMarkdownText = (text: string): string => text.replace(/\r\n?/g, '\n');

/** Code points after line-ending normalisation, the unit `maxLength` counts in. */
export const markdownLength = (text: string): number => {
  let count = 0;
  for (const _ of normalizeMarkdownText(text)) count++;
  return count;
};

export const MARKDOWN_MAX_LENGTH = 65_535;

/** The submitted value: normalised line endings, `null` when only JS-trim whitespace is left. */
export function submitMarkdown(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const text = normalizeMarkdownText(value);
  return text.trim() === '' ? null : text;
}

/** An object point with both coordinates blank (null, missing or empty after JS-trim) is `null`. */
export function submitMap(value: unknown): unknown {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
  const { lat, lng } = value as Record<string, unknown>;
  const blank = (bound: unknown) =>
    bound == null || (typeof bound === 'string' && bound.trim() === '');
  return blank(lat) && blank(lng) ? null : value;
}
