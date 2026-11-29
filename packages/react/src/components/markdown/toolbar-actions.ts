/**
 * Pure text transforms for the Markdown toolbar and keyboard. Each takes the textarea's text and
 * selection and returns the whole next text with the next selection; the editor applies the
 * difference through `execCommand` (native undo) or `setRangeText`. Nothing here touches the DOM.
 */

export type MarkdownAction =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'heading'
  | 'link'
  | 'quote'
  | 'code'
  | 'bulletList'
  | 'orderedList'
  | 'taskList'
  | 'table';

export interface EditResult {
  text: string;
  selStart: number;
  selEnd: number;
}

export interface ActionOptions {
  /** Inserted (and selected) when there is nothing selected. Default 「文字」. */
  placeholder?: string;
}

const DEFAULT_PLACEHOLDER = '文字';

const INLINE: Partial<Record<MarkdownAction, string>> = {
  bold: '**',
  italic: '*',
  strike: '~~',
  code: '`',
};

/** A run of `*` is italic when its length is odd (`**` bold, `***` both). */
function oddStars(run: string): boolean {
  return run.length % 2 === 1;
}

function leadingStars(s: string): string {
  return /^\*+/.exec(s)?.[0] ?? '';
}

function trailingStars(s: string): string {
  return /\*+$/.exec(s)?.[0] ?? '';
}

function toggleInline(
  text: string,
  start: number,
  end: number,
  marker: string,
  placeholder: string,
): EditResult {
  const selected = text.slice(start, end);
  const m = marker.length;
  const italic = marker === '*';

  // Markers inside the selection: 「**bold**」 selected.
  if (
    selected.length >= 2 * m &&
    selected.startsWith(marker) &&
    selected.endsWith(marker) &&
    (!italic || (oddStars(leadingStars(selected)) && oddStars(trailingStars(selected))))
  ) {
    const inner = selected.slice(m, selected.length - m);
    return {
      text: text.slice(0, start) + inner + text.slice(end),
      selStart: start,
      selEnd: start + inner.length,
    };
  }

  // Markers around the selection: 「**」 + bold + 「**」, only the bold selected.
  const before = text.slice(0, start);
  const after = text.slice(end);
  if (selected !== '' && before.endsWith(marker) && after.startsWith(marker)) {
    const surroundedItalic =
      !italic || (oddStars(trailingStars(before)) && oddStars(leadingStars(after)));
    if (surroundedItalic) {
      return {
        text: before.slice(0, before.length - m) + selected + after.slice(m),
        selStart: start - m,
        selEnd: end - m,
      };
    }
  }

  const body = selected === '' ? placeholder : selected;
  return {
    text: `${before}${marker}${body}${marker}${after}`,
    selStart: start + m,
    selEnd: start + m + body.length,
  };
}

function wrapCode(text: string, start: number, end: number, placeholder: string): EditResult {
  const selected = text.slice(start, end);
  if (!selected.includes('\n')) return toggleInline(text, start, end, '`', placeholder);
  // A multi-line selection becomes a fenced block on its own lines.
  const before = text.slice(0, start);
  const after = text.slice(end);
  const lead = before === '' || before.endsWith('\n') ? '' : '\n';
  const tail = after === '' || after.startsWith('\n') ? '' : '\n';
  const open = `${before}${lead}\`\`\`\n`;
  return {
    text: `${open}${selected}\n\`\`\`${tail}${after}`,
    selStart: open.length,
    selEnd: open.length + selected.length,
  };
}

function link(text: string, start: number, end: number, placeholder: string): EditResult {
  const selected = text.slice(start, end);
  const before = text.slice(0, start);
  const after = text.slice(end);
  if (/^https?:\/\/\S+$/i.test(selected)) {
    // A pasted address becomes the target; its text is chosen next.
    return {
      text: `${before}[${placeholder}](${selected})${after}`,
      selStart: start + 1,
      selEnd: start + 1 + placeholder.length,
    };
  }
  const label = selected === '' ? placeholder : selected;
  const url = 'https://';
  const urlStart = start + label.length + 3;
  return {
    text: `${before}[${label}](${url})${after}`,
    ...(selected === ''
      ? { selStart: start + 1, selEnd: start + 1 + label.length }
      : { selStart: urlStart, selEnd: urlStart + url.length }),
  };
}

// ---- line-prefix actions -------------------------------------------------------------------

const HEADING = /^(#{1,6}) /;
const QUOTE = /^> ?/;
const BULLET = /^[-*+] (?!\[[ xX]\] )/;
const TASK = /^[-*+] \[[ xX]\] /;
const ORDERED = /^\d+[.)] /;
const ANY_LIST = /^(?:[-*+] \[[ xX]\] |[-*+] |\d+[.)] )/;

interface Block {
  from: number;
  to: number;
  lines: string[];
}

/** The whole lines a selection touches (a selection ending at a line start excludes that line). */
function blockOf(text: string, start: number, end: number): Block {
  const from = text.lastIndexOf('\n', start - 1) + 1;
  let stop = end > start && text[end - 1] === '\n' ? end - 1 : end;
  const next = text.indexOf('\n', stop);
  stop = next === -1 ? text.length : next;
  return { from, to: stop, lines: text.slice(from, stop).split('\n') };
}

function applyLines(
  text: string,
  block: Block,
  lines: string[],
  start: number,
  end: number,
): EditResult {
  const joined = lines.join('\n');
  const next = text.slice(0, block.from) + joined + text.slice(block.to);
  if (start !== end)
    return { text: next, selStart: block.from, selEnd: block.from + joined.length };
  // A caret stays on its line, after the new prefix at least.
  const firstDelta = (lines[0] as string).length - (block.lines[0] as string).length;
  const caret = Math.max(block.from + Math.max(0, firstDelta), start + firstDelta);
  const clamped = Math.min(caret, block.from + joined.length);
  return { text: next, selStart: clamped, selEnd: clamped };
}

function prefixLines(
  text: string,
  start: number,
  end: number,
  has: RegExp,
  make: (index: number) => string,
): EditResult {
  const block = blockOf(text, start, end);
  const content = block.lines.filter((l) => l.trim() !== '');
  const empty = content.length === 0;
  const allHave = !empty && content.every((l) => has.test(l));
  let n = 0;
  const lines = block.lines.map((line) => {
    if (line.trim() === '' && !empty) return line;
    if (allHave) return line.replace(has, '');
    // Another list kind is replaced; a quote prefix is simply added.
    const base = has === QUOTE ? line : line.replace(ANY_LIST, '');
    return make(n++) + base;
  });
  return applyLines(text, block, lines, start, end);
}

function heading(text: string, start: number, end: number): EditResult {
  const block = blockOf(text, start, end);
  const level = HEADING.exec(block.lines[0] as string)?.[1]?.length ?? 0;
  const next = level === 2 ? '### ' : level === 3 ? '' : '## ';
  const lines = block.lines.map((line) =>
    line.trim() === '' && block.lines.length > 1 ? line : next + line.replace(HEADING, ''),
  );
  return applyLines(text, block, lines, start, end);
}

function table(text: string, start: number, end: number, placeholder: string): EditResult {
  const selected = text.slice(start, end);
  const before = text.slice(0, start);
  const after = text.slice(end);
  const cell = selected.includes('\n') || selected === '' ? placeholder : selected;
  const lead =
    before === '' ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const tail =
    after === '' ? '' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const head = `${before}${lead}| `;
  const body = `${cell} | ${placeholder} |\n| --- | --- |\n|  |  |`;
  return {
    text: `${head}${body}${tail}${after}`,
    selStart: head.length,
    selEnd: head.length + cell.length,
  };
}

export function applyAction(
  action: MarkdownAction,
  text: string,
  selStart: number,
  selEnd: number,
  options: ActionOptions = {},
): EditResult {
  const placeholder = options.placeholder ?? DEFAULT_PLACEHOLDER;
  const start = Math.max(0, Math.min(selStart, selEnd, text.length));
  const end = Math.max(0, Math.min(Math.max(selStart, selEnd), text.length));
  const marker = INLINE[action];
  switch (action) {
    case 'bold':
    case 'italic':
    case 'strike':
      return toggleInline(text, start, end, marker as string, placeholder);
    case 'code':
      return wrapCode(text, start, end, placeholder);
    case 'link':
      return link(text, start, end, placeholder);
    case 'heading':
      return heading(text, start, end);
    case 'quote':
      return prefixLines(text, start, end, QUOTE, () => '> ');
    case 'bulletList':
      return prefixLines(text, start, end, BULLET, () => '- ');
    case 'taskList':
      return prefixLines(text, start, end, TASK, () => '- [ ] ');
    case 'orderedList':
      return prefixLines(text, start, end, ORDERED, (i) => `${i + 1}. `);
    case 'table':
      return table(text, start, end, placeholder);
  }
}

// ---- Enter in a list -------------------------------------------------------------------------

const LIST_LINE = /^(\s*)(?:([-*+])|(\d+)([.)]))( \[[ xX]\])? (.*)$/;

/**
 * Enter at the caret of a list item: continue the list (ordered numbers count up, a task starts
 * unchecked), or end it when the item is empty. Null when the default newline should happen
 * (a selection, not a list line, or the caret before the item's marker).
 */
export function continueList(text: string, selStart: number, selEnd: number): EditResult | null {
  if (selStart !== selEnd) return null;
  const lineStart = text.lastIndexOf('\n', selStart - 1) + 1;
  const lineEndIdx = text.indexOf('\n', selStart);
  const lineEnd = lineEndIdx === -1 ? text.length : lineEndIdx;
  const line = text.slice(lineStart, lineEnd);
  const m = LIST_LINE.exec(line);
  if (!m) return null;
  const [, indent = '', bullet, num, delim, task, content = ''] = m;
  const markerLen = line.length - content.length;
  const caretInLine = selStart - lineStart;
  if (caretInLine < markerLen) return null;
  // Right after the marker of an item with text: a plain newline (no empty marker above the text).
  if (caretInLine === markerLen && content.trim() !== '') return null;

  if (content.trim() === '') {
    // An empty item ends the list: its marker goes, the line stays.
    return {
      text: text.slice(0, lineStart) + text.slice(lineEnd),
      selStart: lineStart,
      selEnd: lineStart,
    };
  }
  const marker = bullet ?? `${Number(num) + 1}${delim}`;
  const next = `\n${indent}${marker}${task ? ' [ ]' : ''} `;
  const caret = selStart + next.length;
  return {
    text: text.slice(0, selStart) + next + text.slice(selStart),
    selStart: caret,
    selEnd: caret,
  };
}
