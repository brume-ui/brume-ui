import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import {
  ClientRuleSchema,
  DisplaySchema,
  emitJsonSchema,
  FieldDefSchema,
  FilterInputSchema,
  FormNodeSchema,
  InlineEditorSchema,
  SCHEMA_VERSION,
  validateEnvelope,
} from './index';
import { findTreeOptionErrors } from './page';

const pkg = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const load = (dir: string): [string, unknown][] =>
  readdirSync(pkg(dir))
    .filter((f) => f.endsWith('.json'))
    .map((f) => [f, JSON.parse(readFileSync(pkg(`${dir}/${f}`), 'utf8')) as unknown]);

const v0 = JSON.parse(readFileSync(pkg('schema/v0.json'), 'utf8')) as Record<string, unknown>;
const ajv = new Ajv2020({ strict: true });
const checkEnvelope = ajv.compile(v0);
const checkShared = ajv.compile({ $ref: '#/$defs/SharedProps', $defs: v0.$defs });

type Literals = { const?: string; anyOf?: { const: string }[] };

/** union 各分支判別欄位（預設 `type`）的所有字面值。 */
function variantTypes(union: unknown, key = 'type'): string[] {
  return (union as { anyOf: unknown[] }).anyOf.flatMap((branch): string[] => {
    // 巢狀的 union（FieldDef 內的 PlainFieldDef）攤平
    if ((branch as { anyOf?: unknown[] }).anyOf) return variantTypes(branch, key);
    const t = (branch as { properties: Record<string, Literals> }).properties[key] as Literals;
    return t.anyOf ? t.anyOf.map((l) => l.const) : [t.const as string];
  });
}

const fixture = (dir: string, name: string): unknown => load(dir).find(([n]) => n === name)?.[1];

const formEnvelope = (nodes: unknown[]) => ({ page: { type: 'form', form: { nodes } } });
const treeNode = (options: readonly unknown[]) => ({
  type: 'field',
  field: { type: 'tree', name: 't', label: 'T', mode: 'leaves', options },
});

type AnyNode = {
  type: string;
  field?: AnyField;
  children?: AnyNode[];
  columns?: { children: AnyNode[] }[];
};
type AnyField = { type: string; rules?: { rule: string }[]; extra?: AnyField[] };

/** 走訪版型樹，收集所有節點、欄位（含 upload.extra）與其所在的 embeds 深度。 */
function walk(nodes: AnyNode[], inEmbeds = false) {
  const out = { nodes: [] as AnyNode[], fields: [] as AnyField[], uploadsInEmbedsWithExtra: 0 };
  const visitField = (f: AnyField, embeds: boolean) => {
    out.fields.push(f);
    if (f.type === 'upload' && embeds && (f.extra?.length ?? 0) > 0) out.uploadsInEmbedsWithExtra++;
    for (const e of f.extra ?? []) visitField(e, embeds);
  };
  const visit = (n: AnyNode, embeds: boolean) => {
    out.nodes.push(n);
    if (n.field) visitField(n.field, embeds);
    const nested = embeds || n.type === 'embeds';
    for (const c of n.children ?? []) visit(c, nested);
    for (const col of n.columns ?? []) for (const c of col.children) visit(c, nested);
  };
  for (const n of nodes) visit(n, inEmbeds);
  return out;
}

type GridFull = {
  page: {
    resource?: { presentation: string };
    quickCreate?: { fields: unknown[] };
    actions: Record<'row' | 'batch' | 'tools', { form?: { fields: unknown[] } }[]>;
    columns: { display?: { type: string }; editor?: { type: string } }[];
    rows: { _meta?: unknown }[];
    filters: { items: { type?: string; input?: { type: string } }[] };
    columnFilters: { input: { type: string } }[];
  };
};

describe('schema 0.4', () => {
  it('is version 0.4.0', () => {
    expect(SCHEMA_VERSION).toBe('0.4.0');
  });

  it('legacy form-full.json keeps covering static and upload field types, node type and client rule, and an upload with extra inside embeds', () => {
    const full = fixture('fixtures/valid', 'form-full.json') as {
      page: { form: { nodes: AnyNode[] } };
    };
    const { nodes, fields, uploadsInEmbedsWithExtra } = walk(full.page.form.nodes);
    const sorted = (xs: Iterable<string>) => [...new Set(xs)].sort();
    expect(sorted(nodes.map((n) => n.type))).toEqual(sorted(variantTypes(FormNodeSchema)));
    expect(sorted(fields.map((f) => f.type))).toEqual(
      sorted(
        variantTypes(FieldDefSchema).filter(
          (type) => !['relation', 'repeater', 'custom'].includes(type),
        ),
      ),
    );
    expect(sorted(fields.flatMap((f) => (f.rules ?? []).map((r) => r.rule)))).toEqual(
      sorted(variantTypes(ClientRuleSchema, 'rule')),
    );
    expect(uploadsInEmbedsWithExtra).toBeGreaterThan(0);
  });

  it('accepts a form page envelope', () => {
    expect(validateEnvelope(fixture('fixtures/valid', 'form-horizontal.json'))).toEqual({
      ok: true,
    });
  });

  it('rejects an upload inside upload.extra on both validators', () => {
    const base = fixture('fixtures/valid', 'form-full.json') as {
      page: { form: { nodes: { children: { field: { extra: unknown[] } }[] }[] } };
    };
    const copy = structuredClone(base);
    const images = copy.page.form.nodes[2]?.children[1]?.field;
    images?.extra.push({
      type: 'upload',
      name: 'nested',
      label: '巢狀',
      kind: 'file',
      multiple: false,
      accept: ['application/pdf'],
      maxSize: 1,
    });
    expect(validateEnvelope(copy).ok).toBe(false);
    expect(checkEnvelope(copy)).toBe(false);
  });

  it('rejects a richText field in upload.extra and a richText height outside 120–2000', () => {
    const base = fixture('fixtures/valid', 'form-full.json') as {
      page: { form: { nodes: { children: { field: { extra: unknown[] } }[] }[] } };
    };
    const copy = structuredClone(base);
    copy.page.form.nodes[2]?.children[1]?.field.extra.push({
      type: 'richText',
      name: 'nested',
      label: '巢狀',
    });
    expect(validateEnvelope(copy).ok).toBe(false);
    expect(checkEnvelope(copy)).toBe(false);

    const rich = { type: 'richText', name: 'body', label: '內文' };
    for (const height of [50, 119, 2001, 500.5]) {
      const bad = structuredClone(base) as unknown as {
        page: { form: { nodes: unknown[] } };
      };
      bad.page.form.nodes.push({ type: 'field', field: { ...rich, height } });
      expect(validateEnvelope(bad).ok, `height ${height}`).toBe(false);
      expect(checkEnvelope(bad), `ajv height ${height}`).toBe(false);
    }
  });

  it('rejects a richText field in an action form or in quick create on both validators', () => {
    const base = fixture('fixtures/valid', 'grid-full.json') as GridFull;
    const rich = { type: 'richText', name: 'body', label: '內文' };
    const inAction = structuredClone(base);
    inAction.page.actions.tools.find((a) => a.form)?.form?.fields.push(rich);
    const inQuickCreate = structuredClone(base);
    inQuickCreate.page.quickCreate?.fields.push(rich);
    for (const [name, copy] of [
      ['action form', inAction],
      ['quick create', inQuickCreate],
    ] as const) {
      expect(validateEnvelope(copy).ok, name).toBe(false);
      expect(checkEnvelope(copy), `ajv ${name}`).toBe(false);
    }
  });

  it('accepts markdown and map at their option bounds on both validators, rejects them outside', () => {
    const form = fixture('fixtures/valid', 'form-full.json') as {
      page: { form: { nodes: unknown[] } };
    };
    const md = { type: 'markdown', name: 'notes', label: '備註' };
    const map = { type: 'map', name: 'place', label: '位置', provider: 'leaflet' };
    const google = { key: 'k' };
    const cases: [string, Record<string, unknown>, boolean][] = [
      ['markdown plain', md, true],
      ['markdown height 120', { ...md, height: 120 }, true],
      ['markdown height 2000', { ...md, height: 2000 }, true],
      ['markdown height 2001', { ...md, height: 2001 }, false],
      ['markdown maxLength 1', { ...md, maxLength: 1 }, true],
      ['markdown maxLength 65535', { ...md, maxLength: 65535 }, true],
      ['markdown maxLength 0', { ...md, maxLength: 0 }, false],
      ['markdown maxLength 65536', { ...md, maxLength: 65536 }, false],
      ['markdown images without maxSize', { ...md, images: { accept: ['image/png'] } }, false],
      ['map height 160', { ...map, height: 160 }, true],
      ['map height 800', { ...map, height: 800 }, true],
      ['map height 801', { ...map, height: 801 }, false],
      ['map zoom 1', { ...map, zoom: 1 }, true],
      ['map zoom 20', { ...map, zoom: 20 }, true],
      ['map zoom 0', { ...map, zoom: 0 }, false],
      ['map zoom 21', { ...map, zoom: 21 }, false],
      ['map zoom 1.5', { ...map, zoom: 1.5 }, false],
      ['map center at the bounds', { ...map, center: { lat: -90, lng: 180 } }, true],
      ['map center lat 91', { ...map, center: { lat: 91, lng: 0 } }, false],
      ['map center lng -181', { ...map, center: { lat: 0, lng: -181 } }, false],
      ['map center lng missing', { ...map, center: { lat: 0 } }, false],
      [
        'map tiles maxZoom 22',
        { ...map, tiles: { url: 'u', attribution: 'a', maxZoom: 22 } },
        true,
      ],
      [
        'map tiles maxZoom 23',
        { ...map, tiles: { url: 'u', attribution: 'a', maxZoom: 23 } },
        false,
      ],
      ['map tiles without attribution', { ...map, tiles: { url: 'u' } }, false],
      ['map search without url', { ...map, search: {} }, true],
      ['map google provider with key', { ...map, provider: 'google', google }, true],
      ['map google provider without google', { ...map, provider: 'google' }, false],
      ['map leaflet with unused google', { ...map, google }, true],
      ['map google with empty key', { ...map, provider: 'google', google: { key: '' } }, false],
      ['map without provider', { type: 'map', name: 'p', label: 'P' }, false],
      ['map unknown provider', { ...map, provider: 'bing' }, false],
    ];
    for (const [name, f, ok] of cases) {
      const copy = structuredClone(form);
      copy.page.form.nodes.push({ type: 'field', field: f });
      expect(validateEnvelope(copy).ok, name).toBe(ok);
      expect(checkEnvelope(copy), `ajv ${name}`).toBe(ok);
    }
  });

  it('accepts markdown and map in a stacked JSON repeater row, rejects them in upload.extra', () => {
    const form = fixture('fixtures/valid', 'form-full.json') as {
      page: { form: { nodes: unknown[] } };
    };
    const md = { type: 'markdown', name: 'notes', label: '備註' };
    const map = { type: 'map', name: 'place', label: '位置', provider: 'leaflet' };
    const row = structuredClone(form);
    row.page.form.nodes.push({
      type: 'field',
      field: {
        type: 'repeater',
        name: 'r',
        label: 'R',
        mode: 'json',
        nodes: [md, map].map((field) => ({ type: 'field', field })),
      },
    });
    expect(validateEnvelope(row)).toEqual({ ok: true });
    expect(checkEnvelope(row), JSON.stringify(checkEnvelope.errors)).toBe(true);
    for (const extra of [md, map]) {
      const bad = structuredClone(form);
      bad.page.form.nodes.push({
        type: 'field',
        field: {
          type: 'upload',
          name: 'u',
          label: 'U',
          kind: 'file',
          multiple: false,
          accept: ['a/b'],
          maxSize: 1,
          extra: [extra],
        },
      });
      expect(validateEnvelope(bad).ok, extra.type).toBe(false);
      expect(checkEnvelope(bad), `ajv ${extra.type}`).toBe(false);
    }
  });

  it('accepts color and tel in an action form and quick create, rejects bad swatches and an html node in a row', () => {
    const base = fixture('fixtures/valid', 'grid-full.json') as GridFull;
    const extras = [
      { type: 'color', name: 'tint', label: '色彩', alpha: true, swatches: ['#ff0000'] },
      { type: 'tel', name: 'phone', label: '電話' },
    ];
    const inAction = structuredClone(base);
    inAction.page.actions.tools.find((a) => a.form)?.form?.fields.push(...extras);
    const inQuickCreate = structuredClone(base);
    inQuickCreate.page.quickCreate?.fields.push(...extras);
    for (const [name, copy] of [
      ['action form', inAction],
      ['quick create', inQuickCreate],
    ] as const) {
      expect(validateEnvelope(copy).ok, name).toBe(true);
      expect(checkEnvelope(copy), `ajv ${name}`).toBe(true);
    }

    const form = fixture('fixtures/valid', 'form-full.json') as {
      page: { form: { nodes: unknown[] } };
    };
    const withField = (field: Record<string, unknown>) => {
      const copy = structuredClone(form);
      copy.page.form.nodes.push({ type: 'field', field });
      return copy;
    };
    const color = { type: 'color', name: 'c', label: 'C' };
    const bad: [string, unknown][] = [
      ['swatch name', withField({ ...color, swatches: ['red'] })],
      ['swatch shorthand', withField({ ...color, swatches: ['#abc'] })],
      ['swatch uppercase', withField({ ...color, swatches: ['#FF0000'] })],
      ['swatch 7 digits', withField({ ...color, swatches: ['#ff00000'] })],
      ['25 swatches', withField({ ...color, swatches: Array(25).fill('#ff0000') })],
      ['alpha not boolean', withField({ ...color, alpha: 'yes' })],
      ['tel with options', withField({ type: 'tel', name: 't', label: 'T', pattern: 'x' })],
    ];
    for (const [name, copy] of bad) {
      expect(validateEnvelope(copy).ok, name).toBe(false);
      expect(checkEnvelope(copy), `ajv ${name}`).toBe(false);
    }
    const ok = withField({ ...color, swatches: Array(24).fill('#ff000080') });
    expect(validateEnvelope(ok).ok).toBe(true);
    expect(checkEnvelope(ok)).toBe(true);
  });

  it('rejects an html node without html or inside a row on both validators', () => {
    const form = fixture('fixtures/valid', 'form-full.json') as {
      page: { form: { nodes: unknown[] } };
    };
    const withNode = (node: unknown) => {
      const copy = structuredClone(form);
      copy.page.form.nodes.push(node);
      return copy;
    };
    const bad: [string, unknown][] = [
      ['no html', withNode({ type: 'html' })],
      ['html not string', withNode({ type: 'html', html: 1 })],
      ['in row', withNode({ type: 'row', children: [{ type: 'html', html: '<p>x</p>' }] })],
    ];
    for (const [name, copy] of bad) {
      expect(validateEnvelope(copy).ok, name).toBe(false);
      expect(checkEnvelope(copy), `ajv ${name}`).toBe(false);
    }
    const ok = withNode({ type: 'html', html: '<p>x</p>' });
    expect(validateEnvelope(ok).ok).toBe(true);
    expect(checkEnvelope(ok)).toBe(true);
  });

  it('accepts ip, rate, slider, icon, time, range and timeRange in action forms and quick create, rejects captcha and a button node there', () => {
    const base = fixture('fixtures/valid', 'grid-full.json') as GridFull;
    const plain = [
      { type: 'ip', name: 'addr', label: 'IP', version: 6 },
      { type: 'rate', name: 'tax', label: '稅率', decimals: 2, min: 0 },
      { type: 'slider', name: 'level', label: '等級', min: 0, max: 1, step: 0.1 },
      { type: 'icon', name: 'glyph', label: '圖示', icons: ['star'] },
      { type: 'time', name: 'at', label: '時間', seconds: true },
      { type: 'range', name: 'span', label: '區間', decimals: 1 },
      { type: 'timeRange', name: 'hours', label: '時段' },
    ];
    const captcha = { type: 'captcha', name: 'code', label: '驗證碼', src: '/captcha' };
    const button = { type: 'button', label: '說明', href: '/help' };
    const make = (fields: unknown[]) => {
      const inAction = structuredClone(base);
      inAction.page.actions.tools.find((a) => a.form)?.form?.fields.push(...fields);
      const inQuickCreate = structuredClone(base);
      inQuickCreate.page.quickCreate?.fields.push(...fields);
      return [
        ['action form', inAction],
        ['quick create', inQuickCreate],
      ] as const;
    };
    for (const [name, copy] of make(plain)) {
      expect(validateEnvelope(copy).ok, name).toBe(true);
      expect(checkEnvelope(copy), `ajv ${name}`).toBe(true);
    }
    for (const [name, copy] of [...make([captcha]), ...make([button])]) {
      expect(validateEnvelope(copy).ok, name).toBe(false);
      expect(checkEnvelope(copy), `ajv ${name}`).toBe(false);
    }
  });

  it('rejects malformed slider, icon, captcha and button definitions on both validators', () => {
    const form = fixture('fixtures/valid', 'form-full.json') as {
      page: { form: { nodes: unknown[] } };
    };
    const withNode = (node: unknown) => {
      const copy = structuredClone(form);
      copy.page.form.nodes.push(node);
      return copy;
    };
    const withField = (field: Record<string, unknown>) => withNode({ type: 'field', field });
    const slider = { type: 'slider', name: 's', label: 'S', min: 0, max: 1, step: 0.1 };
    const icon = { type: 'icon', name: 'i', label: 'I' };
    const bad: [string, unknown][] = [
      ['slider step 0', withField({ ...slider, step: 0 })],
      ['slider no max', withField({ type: 'slider', name: 's', label: 'S', min: 0, step: 1 })],
      ['icon not kebab', withField({ ...icon, icons: ['Not Kebab'] })],
      ['icon underscore', withField({ ...icon, icons: ['a_b'] })],
      ['icon 201 entries', withField({ ...icon, icons: Array(201).fill('star') })],
      ['icon name 65 chars', withField({ ...icon, icons: ['a'.repeat(65)] })],
      ['ip version 5', withField({ type: 'ip', name: 'a', label: 'A', version: 5 })],
      ['rate no decimals', withField({ type: 'rate', name: 'r', label: 'R' })],
      ['range no decimals', withField({ type: 'range', name: 'r', label: 'R' })],
      ['captcha no src', withField({ type: 'captcha', name: 'c', label: 'C' })],
      ['button no href', withNode({ type: 'button', label: 'B' })],
      ['button no label', withNode({ type: 'button', href: '/x' })],
      ['button bad variant', withNode({ type: 'button', label: 'B', href: '/x', variant: 'x' })],
      [
        'button in row',
        withNode({ type: 'row', children: [{ type: 'button', label: 'B', href: '/x' }] }),
      ],
    ];
    for (const [name, copy] of bad) {
      expect(validateEnvelope(copy).ok, name).toBe(false);
      expect(checkEnvelope(copy), `ajv ${name}`).toBe(false);
    }
    const ok = [
      withField({ ...icon, icons: Array(200).fill('star') }),
      withNode({ type: 'button', label: 'B', href: '/x' }),
    ];
    for (const copy of ok) {
      expect(validateEnvelope(copy).ok).toBe(true);
      expect(checkEnvelope(copy)).toBe(true);
    }
  });

  it('accepts the structural fields and nodes on both validators, in rows of a JSON repeater', () => {
    const form = fixture('fixtures/valid', 'form-full.json') as {
      page: { form: { nodes: unknown[] } };
    };
    const field = (f: Record<string, unknown>) => ({ type: 'field', field: f });
    const tree = {
      type: 'tree',
      name: 't',
      label: 'T',
      mode: 'independent',
      options: Array.from({ length: 2000 }, (_, i) => ({ value: `n${i}`, label: 'N', depth: 0 })),
    };
    const nodes = [
      field({ type: 'keyValue', name: 'kv', label: 'KV' }),
      field({ type: 'list', name: 'l', label: 'L', max: 500 }),
      field({ type: 'autocomplete', name: 'a', label: 'A', options: Array(500).fill('s') }),
      field({ type: 'multipleSelect', name: 'm', label: 'M', appearance: 'listbox', options: [] }),
      field(tree),
      field({ type: 'repeater', name: 'r', label: 'R', mode: 'json', layout: 'stack', nodes: [] }),
    ];
    nodes.push(
      field({
        type: 'repeater',
        name: 'rows',
        label: 'Rows',
        mode: 'json',
        layout: 'table',
        nodes: [
          field({ type: 'keyValue', name: 'kv', label: 'KV' }),
          field({ type: 'list', name: 'l', label: 'L' }),
          field({ type: 'tree', name: 't', label: 'T', mode: 'all', options: [] }),
        ],
      }),
    );
    for (const node of nodes) {
      const copy = structuredClone(form);
      copy.page.form.nodes.push({ type: 'section', key: 's', title: 'S', children: [node] });
      expect(validateEnvelope(copy), JSON.stringify(node).slice(0, 40)).toEqual({ ok: true });
      expect(checkEnvelope(copy), JSON.stringify(checkEnvelope.errors)).toBe(true);
    }
  });

  it('rejects out-of-range structural field options on both validators', () => {
    const form = fixture('fixtures/valid', 'form-full.json') as {
      page: { form: { nodes: unknown[] } };
    };
    const field = (f: Record<string, unknown>) => ({ type: 'field', field: f });
    const bad: [string, unknown][] = [
      ['keyValue max 201', field({ type: 'keyValue', name: 'k', label: 'K', max: 201 })],
      ['list max 501', field({ type: 'list', name: 'l', label: 'L', max: 501 })],
      ['list maxLength 0', field({ type: 'list', name: 'l', label: 'L', maxLength: 0 })],
      ['tree no mode', field({ type: 'tree', name: 't', label: 'T', options: [] })],
      ['tree bad mode', field({ type: 'tree', name: 't', label: 'T', mode: 'x', options: [] })],
      [
        'tree option depth -1',
        field({
          type: 'tree',
          name: 't',
          label: 'T',
          mode: 'all',
          options: [{ value: 'a', label: 'A', depth: -1 }],
        }),
      ],
      [
        'repeater layout grid',
        field({ type: 'repeater', name: 'r', label: 'R', mode: 'json', layout: 'grid', nodes: [] }),
      ],
      [
        'listbox as plain select appearance',
        field({ type: 'select', name: 's', label: 'S', appearance: 'listbox', options: [] }),
      ],
      ['fieldset without title', { type: 'fieldset', key: 'f', children: [] }],
    ];
    for (const [name, node] of bad) {
      const copy = structuredClone(form);
      copy.page.form.nodes.push(node);
      expect(validateEnvelope(copy).ok, name).toBe(false);
      expect(checkEnvelope(copy), `ajv ${name}`).toBe(false);
    }
  });

  it('accepts a static autocomplete in action forms and quick create, rejects keyValue, list and tree there', () => {
    const base = fixture('fixtures/valid', 'grid-full.json') as GridFull;
    const make = (fields: unknown[]) => {
      const inAction = structuredClone(base);
      inAction.page.actions.tools.find((a) => a.form)?.form?.fields.push(...fields);
      const inQuickCreate = structuredClone(base);
      inQuickCreate.page.quickCreate?.fields.push(...fields);
      return [inAction, inQuickCreate];
    };
    const ok = { type: 'autocomplete', name: 'city', label: '城市', options: ['台北'] };
    for (const copy of make([ok])) {
      expect(validateEnvelope(copy).ok).toBe(true);
      expect(checkEnvelope(copy)).toBe(true);
    }
    const remote = { ...ok, options: undefined, remote: { url: '/x' } };
    for (const copy of make([remote])) {
      expect(validateEnvelope(copy).ok, 'remote autocomplete').toBe(false);
      expect(checkEnvelope(copy), 'ajv remote autocomplete').toBe(false);
    }
  });

  it('keeps tree depth sequence and uniqueness for the hand-written layer', () => {
    const rows = [
      ['first option at depth 1', [{ value: 'a', label: 'A', depth: 1 }], /depth/],
      [
        'jump of two',
        [
          { value: 'a', label: 'A', depth: 0 },
          { value: 'b', label: 'B', depth: 2 },
        ],
        /depth/,
      ],
      [
        'duplicate values',
        [
          { value: 'a', label: 'A', depth: 0 },
          { value: 'a', label: 'A', depth: 1 },
        ],
        /duplicate/,
      ],
    ] as const;
    for (const [name, options, message] of rows) {
      const errors = findTreeOptionErrors(formEnvelope([treeNode(options)]));
      expect(errors.join(), name).toMatch(message);
    }
    expect(
      findTreeOptionErrors(
        formEnvelope([
          treeNode([
            { value: 'a', label: 'A', depth: 0 },
            { value: 'b', label: 'B', depth: 1 },
            { value: 'c', label: 'C', depth: 2 },
            { value: 'd', label: 'D', depth: 0 },
          ]),
        ]),
      ),
    ).toEqual([]);
    const bad = [{ value: 'a', label: 'A', depth: 3 }];
    const field = { type: 'field', field: { type: 'tree', name: 't', label: 'T', options: bad } };
    // declaration positions: nested layout nodes, repeater nodes, relation fields, upload extra
    const wrapped = {
      'nested layout': [
        { type: 'section', key: 's', title: 'S', children: [{ type: 'group', children: [field] }] },
      ],
      columns: [{ type: 'columns', columns: [{ width: 6, children: [field] }] }],
      embeds: [{ type: 'embeds', name: 'e', label: 'E', children: [field] }],
      'repeater nodes': [{ type: 'field', field: { type: 'repeater', name: 'r', nodes: [field] } }],
      'relation fields': [
        { type: 'field', field: { type: 'relation', name: 'r', fields: [field] } },
      ],
      'upload extra': [
        { type: 'field', field: { type: 'upload', name: 'u', extra: [field.field] } },
      ],
    };
    for (const [name, nodes] of Object.entries(wrapped))
      expect(findTreeOptionErrors(formEnvelope(nodes)), name).toHaveLength(1);
    // action forms and quick create are declaration positions too
    const list = {
      page: {
        type: 'list',
        actions: { row: [], batch: [], tools: [{ form: { fields: [field.field] } }] },
        quickCreate: { fields: [field.field] },
      },
    };
    expect(findTreeOptionErrors(list)).toHaveLength(2);
  });

  it('does not treat data rows or form values that look like a tree field as declarations', () => {
    const lookalike = {
      type: 'tree',
      name: 't',
      options: [
        { value: 'a', depth: 0 },
        { value: 'a', depth: 0 },
      ],
    };
    const form = structuredClone(fixture('fixtures/valid', 'form-full.json')) as {
      page: { values: Record<string, unknown> };
    };
    form.page.values.sneaky = lookalike;
    form.page.values.nested = [{ rows: [lookalike] }];
    expect(validateEnvelope(form).ok).toBe(true);
    const grid = structuredClone(fixture('fixtures/valid', 'grid-full.json')) as GridFull;
    (grid.page.rows[0] as unknown as Record<string, unknown>).extra = lookalike;
    expect(validateEnvelope(grid).ok).toBe(true);
  });

  it('rejects a column width outside 1–12 on both validators', () => {
    const base = fixture('fixtures/valid', 'form-full.json') as {
      page: { form: { nodes: { children: { columns?: { width: number }[] }[] }[] } };
    };
    for (const width of [0, 13, 2.5]) {
      const copy = structuredClone(base);
      const columns = copy.page.form.nodes[0]?.children[3]?.columns;
      if (columns?.[0]) columns[0].width = width;
      expect(validateEnvelope(copy).ok, `width=${width}`).toBe(false);
      expect(checkEnvelope(copy), `ajv width=${width}`).toBe(false);
    }
  });

  it('legacy grid-full.json keeps covering displays, built-in editors, basic filters, newline and _meta', () => {
    const full = load('fixtures/valid').find(([n]) => n === 'grid-full.json')?.[1] as GridFull;
    const { columns, rows, filters, columnFilters } = full.page;
    const displays = new Set(columns.flatMap((c) => (c.display ? [c.display.type] : [])));
    const editors = new Set(columns.flatMap((c) => (c.editor ? [c.editor.type] : [])));
    const inputs = new Set(
      [...filters.items, ...columnFilters].flatMap((f) => (f.input ? [f.input.type] : [])),
    );
    expect([...displays].sort()).toEqual(variantTypes(DisplaySchema).sort());
    expect([...editors].sort()).toEqual(
      variantTypes(InlineEditorSchema)
        .filter((type) => type !== 'custom')
        .sort(),
    );
    expect([...inputs].sort()).toEqual(
      variantTypes(FilterInputSchema)
        .filter((type) => !['selectTable', 'multipleSelectTable'].includes(type))
        .sort(),
    );
    expect(filters.items.some((i) => i.type === 'newline')).toBe(true);
    expect(rows.some((r) => r._meta !== undefined)).toBe(true);
    expect(full.page.resource?.presentation).toBe('modal');
    expect(full.page.quickCreate?.fields.length).toBeGreaterThan(0);
    const actions = [
      ...full.page.actions.row,
      ...full.page.actions.batch,
      ...full.page.actions.tools,
    ];
    expect(actions.some((a) => (a.form?.fields.length ?? 0) > 0)).toBe(true);
  });

  it('rejects an upload in an action form or in quick create on both validators', () => {
    const base = fixture('fixtures/valid', 'grid-full.json') as GridFull;
    const upload = {
      type: 'upload',
      name: 'file',
      label: '檔案',
      kind: 'file',
      multiple: false,
      accept: ['text/csv'],
      maxSize: 1024,
    };
    const inAction = structuredClone(base);
    inAction.page.actions.tools.find((a) => a.form)?.form?.fields.push(upload);
    const inQuickCreate = structuredClone(base);
    inQuickCreate.page.quickCreate?.fields.push(upload);
    for (const [name, copy] of [
      ['action form', inAction],
      ['quick create', inQuickCreate],
    ] as const) {
      expect(validateEnvelope(copy).ok, name).toBe(false);
      expect(checkEnvelope(copy), `ajv ${name}`).toBe(false);
    }
  });
});

describe('validateEnvelope (TypeBox)', () => {
  it('has fixtures to check', () => {
    expect(load('fixtures/valid').length).toBeGreaterThanOrEqual(2);
    expect(load('fixtures/invalid').length).toBeGreaterThanOrEqual(4);
  });

  it.each(load('fixtures/valid'))('accepts valid fixture %s', (_n: string, value: unknown) => {
    expect(validateEnvelope(value)).toEqual({ ok: true });
  });

  it.each(load('fixtures/invalid'))(
    'rejects invalid fixture %s with readable errors',
    (_n: string, value: unknown) => {
      const r = validateEnvelope(value);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.errors.length).toBeGreaterThan(0);
        for (const e of r.errors) expect(e).toMatch(/^\/.*: .+/);
      }
    },
  );

  it.each(load('fixtures/invalid-semantic'))(
    'rejects %s in the hand-written layer only (JSON Schema cannot express it)',
    (_n: string, value: unknown) => {
      const r = validateEnvelope(value);
      expect(r.ok).toBe(false);
      expect(checkEnvelope(value)).toBe(true);
    },
  );

  it('reports the path of the offending field', () => {
    const bad = load('fixtures/invalid').find(([n]) => n === 'pagination-page-string.json')?.[1];
    const r = validateEnvelope(bad);
    expect(r.ok === false && r.errors.some((e) => e.includes('/page/pagination/page'))).toBe(true);
  });

  it('rejects out-of-range pagination numbers', () => {
    const base = load('fixtures/valid').find(([n]) => n === 'list-page.json')?.[1] as {
      page: { pagination: Record<string, number> };
    };
    for (const [k, v] of [
      ['page', 0],
      ['perPage', 0],
      ['lastPage', 0],
      ['total', -1],
    ] as const) {
      const copy = structuredClone(base);
      copy.page.pagination[k] = v;
      expect(validateEnvelope(copy).ok, `${k}=${v}`).toBe(false);
      expect(checkEnvelope(copy), `ajv ${k}=${v}`).toBe(false);
    }
  });
});

describe('v0.json against a standard validator (ajv 2020-12)', () => {
  it('declares draft 2020-12 and uses only #/$defs refs', () => {
    expect(v0.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    const refs = [...JSON.stringify(v0).matchAll(/"\$ref":"([^"]+)"/g)].map((m) => m[1]);
    expect(refs.length).toBeGreaterThan(0);
    for (const r of refs) expect(r).toMatch(/^#\/\$defs\//);
    expect(JSON.stringify(v0)).not.toContain('"$id"');
  });

  it.each(load('fixtures/valid'))('accepts valid fixture %s', (_n: string, value: unknown) => {
    expect(checkEnvelope(value), JSON.stringify(checkEnvelope.errors)).toBe(true);
  });

  it.each(load('fixtures/invalid'))('rejects invalid fixture %s', (_n: string, value: unknown) => {
    expect(checkEnvelope(value)).toBe(false);
  });

  it.each(load('fixtures/valid-shared'))('SharedProps accepts %s', (_n: string, value: unknown) => {
    expect(checkShared(value), JSON.stringify(checkShared.errors)).toBe(true);
  });

  it.each(load('fixtures/invalid-shared'))(
    'SharedProps rejects %s',
    (_n: string, value: unknown) => {
      expect(checkShared(value)).toBe(false);
    },
  );
});

describe('v0.json', () => {
  it('equals emitJsonSchema() output (rebuild with `pnpm emit-schema`)', () => {
    expect(readFileSync(pkg('schema/v0.json'), 'utf8')).toBe(emitJsonSchema());
  });

  it('roots at PageEnvelope and starts $defs with the page defs', () => {
    expect(v0.$ref).toBe('#/$defs/PageEnvelope');
    expect(Object.keys(v0.$defs as object).slice(0, 3)).toEqual([
      'PageEnvelope',
      'SharedProps',
      'MenuItem',
    ]);
  });

  it('hoists the recursive form types to $defs and refers to them by #/$defs refs', () => {
    const text = JSON.stringify(v0);
    expect(text.includes('"$ref":"#/$defs/FormNode"')).toBe(true);
    expect(text.includes('"$ref":"#/$defs/FieldDef"')).toBe(true);
    expect(/"\$ref":"(?!#\/\$defs\/)/.test(text)).toBe(false);
  });
});

describe('ordering (drag sort)', () => {
  it('accepts ordering in list and tree mode and rejects maxDepth 0 on both validators', () => {
    for (const name of ['grid-orderable.json', 'grid-tree.json']) {
      const f = fixture('fixtures/valid', name);
      expect(validateEnvelope(f).ok, name).toBe(true);
      expect(checkEnvelope(f), `ajv ${name}`).toBe(true);
    }
    const bad = fixture('fixtures/invalid', 'ordering-max-depth-zero.json');
    expect(validateEnvelope(bad).ok).toBe(false);
    expect(checkEnvelope(bad)).toBe(false);
  });
});
