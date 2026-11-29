import { createTranslator } from '@brume-ui/brume-react';
import type { FieldDef, FormNode } from '@brume-ui/brume-schema';
import { describe, expect, it } from 'vitest';
import { evaluateCondition } from './conditions';
import { withRequiredSliderMinimums } from './row-defaults';
import { submitValues } from './structural';
import { collectValueFields, validateConditionDeclarations } from './traversal';
import { builtInError, validateField } from './validate';

const t = createTranslator('zh-TW');
const def = (type: string, extra: Record<string, unknown> = {}): FieldDef =>
  ({ type, name: 'v', label: 'V', ...extra }) as unknown as FieldDef;
const map = (extra: Record<string, unknown> = {}) => def('map', { provider: 'leaflet', ...extra });
const markdown = (extra: Record<string, unknown> = {}) => def('markdown', extra);
const required = { rules: [{ rule: 'required', message: '必填' }] };
const node = (field: FieldDef): FormNode => ({ type: 'field', field });

describe('map validation', () => {
  const ok: unknown[] = [
    null,
    undefined,
    {},
    { lat: '', lng: '' },
    { lat: null, lng: null },
    { lat: '25.0339', lng: '121.5645' },
    { lat: '+25', lng: '-121.1234567' },
    { lat: '90', lng: '180' },
    { lat: '-90', lng: '-180' },
    { lat: '0', lng: '-0' },
  ];
  it.each(ok)('accepts %j', (value) => {
    expect(validateField(map(), value, t)).toBeNull();
  });

  const bad = (...items: Array<[string, string]>) => ({
    message: items[0]?.[1],
    items: items.map(([suffix, message]) => ({ suffix, message })),
  });
  const latRange: [string, string] = ['lat', t('validation.map.latRange')];
  const syntax = (bound: string): [string, string] => [bound, t('validation.map.syntax')];
  const wrongType = (bound: string): [string, string] => [bound, `V${t('common.hasError')}`];
  const lngRequired: [string, string] = ['lng', t('validation.map.lngRequired')];
  const latRequired: [string, string] = ['lat', t('validation.map.latRequired')];
  it.each([
    [{ lat: '91', lng: '1' }, bad(latRange)],
    [{ lat: '-90.0000001', lng: '1' }, bad(latRange)],
    [{ lat: '1', lng: '181' }, bad(['lng', t('validation.map.lngRange')])],
    [{ lat: '1', lng: '-180.5' }, bad(['lng', t('validation.map.lngRange')])],
    [{ lat: '1e2', lng: '1' }, bad(syntax('lat'))],
    [{ lat: ' 25', lng: '1' }, bad(syntax('lat'))],
    [{ lat: '25 ', lng: '1' }, bad(syntax('lat'))],
    [{ lat: '25.12345678', lng: '1' }, bad(syntax('lat'))],
    [{ lat: '1,5', lng: '1' }, bad(syntax('lat'))],
    [{ lat: '.5', lng: '1' }, bad(syntax('lat'))],
    [{ lat: '25.', lng: '1' }, bad(syntax('lat'))],
    [{ lat: 'abc', lng: '1' }, bad(syntax('lat'))],
    [{ lat: 25, lng: '1' }, bad(wrongType('lat'))],
    [{ lat: '1', lng: 121 }, bad(wrongType('lng'))],
    [{ lat: '1', lng: ['1'] }, bad(wrongType('lng'))],
    // One valid + one blank.
    [{ lat: '25.03' }, bad(lngRequired)],
    [{ lat: '25.03', lng: '' }, bad(lngRequired)],
    [{ lat: '25.03', lng: '  ' }, bad(lngRequired)],
    [{ lng: '121.5' }, bad(latRequired)],
    [{ lat: null, lng: '121.5' }, bad(latRequired)],
    // One bad + one blank: two independent errors.
    [{ lat: '91', lng: '' }, bad(latRange, lngRequired)],
    [{ lat: '91' }, bad(latRange, lngRequired)],
    [{ lat: ' ', lng: 'abc' }, bad(latRequired, syntax('lng'))],
    // Both bad.
    [{ lat: '91', lng: 'abc' }, bad(latRange, syntax('lng'))],
    [{ lat: 'x', lng: '181' }, bad(syntax('lat'), ['lng', t('validation.map.lngRange')])],
  ])('rejects %j', (value, error) => {
    expect(validateField(map(), value, t)).toEqual(error);
  });

  it.each([['x'], ['25,121'], [1], [true], [[]], [['25', '121']]])(
    'rejects the wrong shape %j on the field itself',
    (value) => {
      expect(validateField(map(), value, t)).toEqual({ message: `V${t('common.hasError')}` });
    },
  );

  it('required with both blank is one field-level error; one blank error is on the blank bound', () => {
    const d = map(required);
    for (const value of [null, {}, { lat: '', lng: '' }, { lat: ' ', lng: null }])
      expect(validateField(d, value, t)).toEqual({ message: '必填' });
    expect(validateField(d, { lat: '25' }, t)).toEqual(bad(lngRequired));
    expect(validateField(d, { lat: '25', lng: '121' }, t)).toBeNull();
  });

  it('an empty string is a wrong-shape field error, null and undefined are empty', () => {
    expect(validateField(map(), '', t)).toEqual({ message: `V${t('common.hasError')}` });
    expect(validateField(map(), null, t)).toBeNull();
    expect(validateField(map(), undefined, t)).toBeNull();
  });

  it('is exempt from non-required rules and skipped when read-only or disabled', () => {
    expect(
      validateField(map({ rules: [{ rule: 'maxLength', value: 1, message: 'm' }] }), {
        lat: '25',
        lng: '121',
      }),
    ).toBeNull();
    expect(validateField(map({ readOnly: true }), { lat: '999' }, t)).toBeNull();
  });
});

describe('markdown validation', () => {
  const m = (extra: Record<string, unknown> = {}) => markdown(extra);
  const astral = '😀';

  it('required is empty after JS-trim', () => {
    const d = m(required);
    for (const value of [null, '', '  \n\t ', ' ﻿\r\n'])
      expect(validateField(d, value, t)?.message).toBe('必填');
    expect(validateField(d, 'x', t)).toBeNull();
  });

  it('counts code points after CRLF becomes LF, with a default and ceiling of 65535', () => {
    expect(validateField(m(), astral.repeat(65535), t)).toBeNull();
    expect(validateField(m(), astral.repeat(65536), t)).toEqual({
      message: t('validation.markdown.maxLength', { max: 65535 }),
    });
    // Each CRLF counts once: 65535 of them are 131070 UTF-16 units but 65535 code points.
    expect(validateField(m(), `x${'\r\n'.repeat(65534)}`, t)).toBeNull();
    expect(validateField(m(), `x${'\r\n'.repeat(65535)}`, t)).not.toBeNull();
    expect(validateField(m(), `${'a\r\n'.repeat(32767)}a`, t)).toBeNull();
    expect(validateField(m(), `${'a\r\n'.repeat(32767)}ab`, t)).not.toBeNull();
    expect(validateField(m(), `x${'\r'.repeat(65535)}`, t)).not.toBeNull();
  });

  it('honours a smaller maxLength, from the declaration and from a rule', () => {
    expect(validateField(m({ maxLength: 3 }), 'abc', t)).toBeNull();
    expect(validateField(m({ maxLength: 4 }), 'a\r\nbc', t)).toBeNull();
    expect(validateField(m({ maxLength: 3 }), 'a\r\nbc', t)).not.toBeNull();
    expect(validateField(m({ maxLength: 3 }), 'a😀bc', t)?.message).toBe(
      t('validation.markdown.maxLength', { max: 3 }),
    );
    const ruled = m({ rules: [{ rule: 'maxLength', value: 3, message: '太長' }] });
    expect(validateField(ruled, 'a\r\nb', t)).toBeNull();
    expect(validateField(ruled, 'a\r\nbc', t)).toEqual({ message: '太長' });
    expect(validateField(ruled, 'abcd', t)).toEqual({ message: '太長' });
  });

  it('minLength counts through the same normalised code points', () => {
    const d = m({ rules: [{ rule: 'minLength', value: 3, message: '太短' }] });
    expect(validateField(d, 'a\r\nb', t)).toBeNull();
    expect(validateField(d, 'a\r\n', t)).toEqual({ message: '太短' });
    expect(validateField(d, '😀😀😀', t)).toBeNull();
  });

  it('a non-string value is a field error', () => {
    expect(builtInError(m(), 5, t)).toEqual({ message: `V${t('common.hasError')}` });
    expect(builtInError(m(), ['a'], t)).toEqual({ message: `V${t('common.hasError')}` });
  });
});

describe('markdown values', () => {
  const field = (d: FieldDef) => ({ path: 'v', def: d, active: true });
  it('submits normalised text and null for blank, leaving the text itself alone', () => {
    const d = markdown();
    expect(submitValues([field(d)], { v: 'a\r\nb\rc  ' }).v).toBe('a\nb\nc  ');
    expect(submitValues([field(d)], { v: ' \r\n\t ' }).v).toBeNull();
    expect(submitValues([field(d)], { v: '' }).v).toBeNull();
    expect(submitValues([field(d)], { v: '  # x  ' }).v).toBe('  # x  ');
    const values = { v: 'x' };
    expect(submitValues([field(d)], values)).toBe(values);
  });
  it('submits an all-blank map object as null and leaves a filled or malformed one', () => {
    const d = map();
    const send = (v: unknown) => submitValues([field(d)], { v }).v;
    for (const blank of [{ lat: ' ', lng: '' }, {}, { lat: null }, { lng: '\t' }])
      expect(send(blank)).toBeNull();
    expect(send({ lat: '25', lng: '' })).toEqual({ lat: '25', lng: '' });
    expect(send({ lat: '+25', lng: '25.0' })).toEqual({ lat: '+25', lng: '25.0' });
    expect(send('')).toBe('');
    expect(send(null)).toBeNull();
  });
  it('leaves inactive fields untouched', () => {
    expect(submitValues([{ ...field(markdown()), active: false }], { v: 'a\r\n' }).v).toBe('a\r\n');
  });
  it('loads CRLF text normalised, at the root and inside rows', () => {
    const nodes: FormNode[] = [
      node(markdown()),
      node(
        def('repeater', {
          name: 'rows',
          mode: 'json',
          nodes: [node(markdown({ name: 'body' }))],
        }),
      ),
    ];
    expect(
      withRequiredSliderMinimums(nodes, { v: 'a\r\nb', rows: [{ body: 'c\rd' }, { body: null }] }),
    ).toEqual({ v: 'a\nb', rows: [{ body: 'c\nd' }, { body: null }] });
  });
});

describe('conditions on markdown and map', () => {
  const ref = (path = 'v') => ({ scope: 'root' as const, path });
  const run = (
    d: FieldDef,
    condition: Parameters<typeof evaluateCondition>[0],
    value: unknown,
  ): boolean =>
    evaluateCondition(condition, { v: value }, undefined, {
      getField: () => d,
    });

  it('markdown compares like a textarea', () => {
    const eq = { op: 'eq', field: ref(), value: 'x' } as const;
    expect(run(markdown(), eq, 'x')).toBe(true);
    expect(run(markdown(), eq, 'y')).toBe(false);
    expect(run(markdown(), { op: 'empty', field: ref() }, '')).toBe(true);
    // A wrong shape stays active.
    expect(run(markdown(), eq, 5)).toBe(true);
  });

  it('map empty means both bounds blank; a wrong shape stays active', () => {
    const empty = { op: 'empty', field: ref() } as const;
    const notEmpty = { op: 'not', condition: empty } as const;
    for (const value of [null, {}, { lat: '', lng: ' ' }, { lat: null }])
      expect(run(map(), empty, value)).toBe(true);
    for (const value of [{ lat: '1', lng: '2' }, { lat: '1' }])
      expect(run(map(), empty, value)).toBe(false);
    for (const value of ['x', [], { lat: 5 }, { lat: '1', lng: '2', extra: 'x' }])
      expect(run(map(), notEmpty, value)).toBe(true);
  });

  const declaration = (op: 'eq' | 'ne' | 'in' | 'empty', target = map()) => {
    const condition =
      op === 'in'
        ? { op, field: ref('place'), values: ['x'] }
        : op === 'empty'
          ? { op, field: ref('place') }
          : { op, field: ref('place'), value: 'x' };
    return () =>
      validateConditionDeclarations([
        node({ ...target, name: 'place' } as FieldDef),
        node(def('text', { name: 'other', showWhen: condition })),
      ]);
  };
  it('a map target only takes empty', () => {
    expect(declaration('empty')).not.toThrow();
    for (const op of ['eq', 'ne', 'in'] as const)
      expect(declaration(op)).toThrow(/only supports "empty"/);
    expect(declaration('empty', markdown() as never)).not.toThrow();
    expect(declaration('eq', markdown() as never)).not.toThrow();
  });
  it('a negated or nested comparison on a map is rejected too', () => {
    expect(() =>
      validateConditionDeclarations([
        node({ ...map(), name: 'place' } as FieldDef),
        node(
          def('text', {
            name: 'other',
            showWhen: { op: 'not', condition: { op: 'eq', field: ref('place'), value: 'x' } },
          }),
        ),
      ]),
    ).toThrow(/only supports "empty"/);
  });
});

describe('table-layout repeater columns', () => {
  const table = (column: FieldDef) => () =>
    collectValueFields(
      [
        node(
          def('repeater', {
            name: 'rows',
            mode: 'json',
            layout: 'table',
            nodes: [node({ ...column, name: 'c' } as FieldDef)],
          }),
        ),
      ],
      { rows: [] },
    );
  it.each(['markdown', 'map'])('rejects %s', (type) => {
    expect(table(type === 'map' ? map() : markdown())).toThrow(/cannot be a table column/);
  });
  it('still accepts a plain column', () => {
    expect(table(def('text'))).not.toThrow();
  });
});

describe('field values inside rows', () => {
  const rows = (mode: 'json' | 'relation', fields: FieldDef[]) => {
    const children = fields.map(node);
    return [
      mode === 'json'
        ? node(def('repeater', { name: 'rows', mode: 'json', nodes: children }))
        : node(
            def('relation', {
              name: 'rows',
              multiple: true,
              remote: { url: '/o' },
              fields: children,
            }),
          ),
    ];
  };
  it.each(['json', 'relation'] as const)('validates a %s row value per bound', (mode) => {
    const nodes = rows(mode, [map({ name: 'place' }), markdown({ name: 'notes', maxLength: 2 })]);
    const row = { _brume: { key: 'a' }, id: '1', place: { lat: '95', lng: '1' }, notes: 'abc' };
    const found = collectValueFields(nodes, { rows: [row] });
    const place = found.find((f) => f.path === 'rows.0.place');
    const notes = found.find((f) => f.path === 'rows.0.notes');
    expect(place?.validationError).toBe(t('validation.map.latRange'));
    expect(place?.validationItems).toEqual([
      { suffix: 'lat', message: t('validation.map.latRange') },
    ]);
    expect(notes?.validationError).toBe(t('validation.markdown.maxLength', { max: 2 }));
  });
});

describe('map errors per bound inside a repeater row', () => {
  const nodes = [
    node(def('repeater', { name: 'rows', mode: 'json', nodes: [node(map({ name: 'point' }))] })),
  ];
  it('reports both bounds at their own paths', async () => {
    const { fieldClientErrors } = await import('./traversal');
    const row = (point: unknown) => ({ _brume: { key: 'a' }, point });
    const errors = (point: unknown) =>
      collectValueFields(nodes, { rows: [row(point)] })
        .filter((f) => f.path === 'rows.0.point')
        .flatMap(fieldClientErrors);
    expect(errors({ lat: '91', lng: '' })).toEqual([
      ['rows.0.point.lat', [t('validation.map.latRange')]],
      ['rows.0.point.lng', [t('validation.map.lngRequired')]],
    ]);
    expect(errors({ lat: '91', lng: 'abc' })).toEqual([
      ['rows.0.point.lat', [t('validation.map.latRange')]],
      ['rows.0.point.lng', [t('validation.map.syntax')]],
    ]);
    expect(errors({ lat: '25', lng: '' })).toEqual([
      ['rows.0.point.lng', [t('validation.map.lngRequired')]],
    ]);
    expect(errors({ lat: '25', lng: '121' })).toEqual([]);
  });
});
