import { describe, expect, it } from 'vitest';
import { applyAction, continueList, type MarkdownAction } from './toolbar-actions';

/** `|` marks the caret, `[ ]` brackets mark the selection, in the same notation for input and output. */
function parse(spec: string): { text: string; s: number; e: number } {
  const open = spec.indexOf('⟦');
  if (open !== -1) {
    const close = spec.indexOf('⟧');
    const text = spec.slice(0, open) + spec.slice(open + 1, close) + spec.slice(close + 1);
    return { text, s: open, e: close - 1 };
  }
  const caret = spec.indexOf('|');
  return { text: spec.replace('|', ''), s: caret, e: caret };
}

function show(r: { text: string; selStart: number; selEnd: number }): string {
  if (r.selStart === r.selEnd) return `${r.text.slice(0, r.selStart)}|${r.text.slice(r.selStart)}`;
  return `${r.text.slice(0, r.selStart)}⟦${r.text.slice(r.selStart, r.selEnd)}⟧${r.text.slice(r.selEnd)}`;
}

function run(action: MarkdownAction, spec: string): string {
  const { text, s, e } = parse(spec);
  return show(applyAction(action, text, s, e));
}

describe('applyAction: inline', () => {
  it.each<[MarkdownAction, string, string]>([
    ['bold', 'a ⟦word⟧ b', 'a **⟦word⟧** b'],
    ['bold', 'a **⟦word⟧** b', 'a ⟦word⟧ b'],
    ['bold', 'a ⟦**word**⟧ b', 'a ⟦word⟧ b'],
    ['bold', 'a | b', 'a **⟦文字⟧** b'],
    ['italic', 'a ⟦word⟧ b', 'a *⟦word⟧* b'],
    ['italic', 'a *⟦word⟧* b', 'a ⟦word⟧ b'],
    ['italic', 'a **⟦word⟧** b', 'a ***⟦word⟧*** b'],
    ['italic', 'a ***⟦word⟧*** b', 'a **⟦word⟧** b'],
    ['italic', 'a ⟦**word**⟧ b', 'a *⟦**word**⟧* b'],
    ['bold', 'a *⟦word⟧* b', 'a ***⟦word⟧*** b'],
    ['strike', 'a ⟦word⟧ b', 'a ~~⟦word⟧~~ b'],
    ['strike', 'a ~~⟦word⟧~~ b', 'a ⟦word⟧ b'],
    ['code', 'a ⟦word⟧ b', 'a `⟦word⟧` b'],
    ['code', 'a `⟦word⟧` b', 'a ⟦word⟧ b'],
    ['code', 'a |', 'a `⟦文字⟧`'],
  ])('%s: %s', (action, input, output) => {
    expect(run(action, input)).toBe(output);
  });

  it('wraps a multi-line selection in code as a fenced block', () => {
    expect(run('code', 'x\n⟦a\nb⟧\ny')).toBe('x\n```\n⟦a\nb⟧\n```\ny');
  });

  it('keeps astral characters intact', () => {
    expect(run('bold', '⟦😀 𠮷⟧')).toBe('**⟦😀 𠮷⟧**');
  });

  it('uses a given placeholder', () => {
    const r = applyAction('bold', '', 0, 0, { placeholder: 'text' });
    expect(show(r)).toBe('**⟦text⟧**');
  });
});

describe('applyAction: link', () => {
  it.each<[string, string]>([
    ['a ⟦site⟧ b', 'a [site](⟦https://⟧) b'],
    ['a | b', 'a [⟦文字⟧](https://) b'],
    ['a ⟦https://example.com/x⟧ b', 'a [⟦文字⟧](https://example.com/x) b'],
  ])('%s', (input, output) => {
    expect(run('link', input)).toBe(output);
  });
});

describe('applyAction: line prefixes', () => {
  it.each<[MarkdownAction, string, string]>([
    ['quote', 'a|', '> a|'],
    ['quote', '> a|', 'a|'],
    ['quote', '⟦a\nb⟧', '⟦> a\n> b⟧'],
    ['quote', '⟦> a\n> b⟧', '⟦a\nb⟧'],
    ['quote', '⟦> a\nb⟧', '⟦> > a\n> b⟧'],
    ['bulletList', 'a|', '- a|'],
    ['bulletList', '- a|', 'a|'],
    ['bulletList', '⟦a\nb⟧', '⟦- a\n- b⟧'],
    ['bulletList', '⟦a\n\nb⟧', '⟦- a\n\n- b⟧'],
    ['bulletList', '⟦1. a\n2. b⟧', '⟦- a\n- b⟧'],
    ['bulletList', '⟦- [ ] a⟧', '⟦- a⟧'],
    ['orderedList', '⟦a\nb\nc⟧', '⟦1. a\n2. b\n3. c⟧'],
    ['orderedList', '⟦1. a\n2. b⟧', '⟦a\nb⟧'],
    ['orderedList', '⟦- a\n- b⟧', '⟦1. a\n2. b⟧'],
    ['taskList', '⟦a\nb⟧', '⟦- [ ] a\n- [ ] b⟧'],
    ['taskList', '⟦- [ ] a\n- [x] b⟧', '⟦a\nb⟧'],
    ['taskList', '⟦- a⟧', '⟦- [ ] a⟧'],
    ['bulletList', '|', '- |'],
    ['bulletList', 'x\n⟦a\nb⟧\ny', 'x\n⟦- a\n- b⟧\ny'],
    ['bulletList', 'x\n⟦a\n⟧b', 'x\n⟦- a⟧\nb'],
  ])('%s: %s', (action, input, output) => {
    expect(run(action, input)).toBe(output);
  });

  it('a caret in the middle of a line keeps its place relative to the text', () => {
    expect(run('bulletList', 'ab|cd')).toBe('- ab|cd');
  });
});

describe('applyAction: heading', () => {
  it.each<[string, string]>([
    ['a|', '## a|'],
    ['## a|', '### a|'],
    ['### a|', 'a|'],
    ['# a|', '## a|'],
    ['#### a|', '## a|'],
    ['⟦a\nb⟧', '⟦## a\n## b⟧'],
    ['⟦## a\n## b⟧', '⟦### a\n### b⟧'],
    ['x\na|\ny', 'x\n## a|\ny'],
  ])('%s', (input, output) => {
    expect(run('heading', input)).toBe(output);
  });

  it('cycles none, ##, ###, none', () => {
    let r = applyAction('heading', 'a', 1, 1);
    expect(r.text).toBe('## a');
    r = applyAction('heading', r.text, r.selStart, r.selEnd);
    expect(r.text).toBe('### a');
    r = applyAction('heading', r.text, r.selStart, r.selEnd);
    expect(r.text).toBe('a');
  });
});

describe('applyAction: table', () => {
  it('inserts a table on its own lines and selects the first header', () => {
    expect(run('table', '|')).toBe('| ⟦文字⟧ | 文字 |\n| --- | --- |\n|  |  |');
    expect(run('table', 'a|\nb')).toBe('a\n\n| ⟦文字⟧ | 文字 |\n| --- | --- |\n|  |  |\n\nb');
  });

  it('uses a single-line selection as the first header', () => {
    expect(run('table', '⟦Name⟧')).toBe('| ⟦Name⟧ | 文字 |\n| --- | --- |\n|  |  |');
  });
});

describe('applyAction: bounds', () => {
  it('clamps an out-of-range or reversed selection', () => {
    expect(applyAction('bold', 'ab', 5, 9).text).toBe('ab**文字**');
    const r = applyAction('bold', 'ab', 2, 0);
    expect(r.text).toBe('**ab**');
  });
});

describe('continueList', () => {
  it.each<[string, string | null]>([
    ['- a|', '- a\n- |'],
    ['* a|', '* a\n* |'],
    ['  - a|', '  - a\n  - |'],
    ['1. a|', '1. a\n2. |'],
    ['9) a|', '9) a\n10) |'],
    ['- [x] a|', '- [x] a\n- [ ] |'],
    ['- a|\n', '- a\n- |\n'],
    ['- a|\nb', '- a\n- |\nb'],
    ['- |', '|'],
    ['- |a', null],
    ['1. |a', null],
    ['- [ ] |a', null],
    ['- a|b', '- a\n- |b'],
    ['x\n1. |', 'x\n|'],
    ['- [ ] |', '|'],
    ['plain|', null],
    ['-a|', null],
    ['| - a', null],
    ['- a| b', '- a\n- | b'],
  ])('%s', (input, output) => {
    const { text, s, e } = parse(input);
    const r = continueList(text, s, e);
    expect(r === null ? null : show(r)).toBe(output);
  });

  it('does nothing for a range selection', () => {
    expect(continueList('- ab', 2, 4)).toBeNull();
  });
});
