import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { FORM_HEADER, FRAGMENT_HEADER, UPLOAD_PARAMS, validateFragmentResponse } from '../index';

const pkg = (p: string) => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const read = (p: string) => JSON.parse(readFileSync(pkg(p), 'utf8')) as unknown;
const v0 = read('schema/v0.json') as { $defs: Record<string, unknown> };
const ajv = new Ajv2020({ strict: true });

const PAGE_DEFS = ['PageEnvelope', 'SharedProps', 'MenuItem'];
/** 有 fixtures/protocol/<def> 的請求／回應定義。 */
const PROTOCOL_DEFS = [
  'ActionRequest',
  'ActionResponse',
  'CellUpdateRequest',
  'CellUpdateResponse',
  'ErrorResponse',
  'OptionsResponse',
  'PickerSearchResponse',
  'UploadTempResponse',
  'UploadValue',
  'RichTextImageResponse',
  'GeocodeResponse',
  'ReorderMoveRequest',
  'ReorderListRequest',
  'ReorderResponse',
  'ReorderItemsResponse',
  'FragmentResponse',
  'MetricResponse',
];
/** 表單的具名型別，由 PageEnvelope 的 fixtures 涵蓋。 */
const FORM_DEFS = ['FormNode', 'PageNode', 'FieldDef', 'PlainFieldDef'];
/** 表單送出的請求／回應，有 fixtures/protocol/<def>。 */
const FORM_PROTOCOL_DEFS = ['FormSubmitRequest', 'FormSubmitResponse'];
/** 多步驟表單的請求／回應與草稿，有 fixtures/protocol/<def>。 */
const STEP_PROTOCOL_DEFS = ['FormDraft', 'StepRequest', 'DraftSaveRequest', 'DraftSaveResponse'];
const ORDER = [
  ...PAGE_DEFS,
  ...PROTOCOL_DEFS,
  ...FORM_DEFS,
  ...FORM_PROTOCOL_DEFS,
  'Condition',
  'ConditionPath',
  'ExclusionPath',
  'RemoteOptions',
  'RowIdentity',
  'RowContext',
  'RelationValue',
  'FilterInput',
  'InlineEditor',
  'Display',
  'PermissionCatalog',
  ...STEP_PROTOCOL_DEFS,
  // Props of the `brume/login` page, checked in schema.test.ts.
  'LoginPageProps',
];

const defs = readdirSync(pkg('fixtures/protocol')).sort();
const files = (def: string, kind: string) =>
  readdirSync(pkg(`fixtures/protocol/${def}/${kind}`)).filter((f) => f.endsWith('.json'));

describe('protocol $defs', () => {
  it('keeps the mandated $defs order', () => {
    expect(Object.keys(v0.$defs)).toEqual(ORDER);
  });

  it('has fixtures for every protocol def', () => {
    expect(defs).toEqual([...PROTOCOL_DEFS, ...FORM_PROTOCOL_DEFS, ...STEP_PROTOCOL_DEFS].sort());
  });

  describe.each(defs)('%s', (def) => {
    const check = ajv.compile({ $ref: `#/$defs/${def}`, $defs: v0.$defs });

    it('has at least one valid and one invalid fixture', () => {
      expect(files(def, 'valid').length).toBeGreaterThanOrEqual(1);
      expect(files(def, 'invalid').length).toBeGreaterThanOrEqual(1);
    });

    it.each(files(def, 'valid'))('accepts valid/%s', (f) => {
      expect(check(read(`fixtures/protocol/${def}/valid/${f}`)), JSON.stringify(check.errors)).toBe(
        true,
      );
    });

    it.each(files(def, 'invalid'))('rejects invalid/%s', (f) => {
      expect(check(read(`fixtures/protocol/${def}/invalid/${f}`))).toBe(false);
    });
  });
});

describe('form protocol constants', () => {
  it('names the form header and the upload parameters', () => {
    expect(FORM_HEADER).toBe('X-Brume-Form');
    expect(UPLOAD_PARAMS).toEqual({
      file: 'file',
      field: 'field',
      rowContext: 'rowContext',
      ancestorSources: 'ancestorSources',
    });
  });
});

describe('fragment protocol', () => {
  it('names the fragment header', () => {
    expect(FRAGMENT_HEADER).toBe('X-Brume-Fragment');
  });

  const semantic: Record<string, RegExp> = {
    'grid.json': /grid is not allowed inside a fragment/,
    'form.json': /form is not allowed inside a fragment; use a dialogForm/,
    'lazy-modal.json': /lazy modal is not allowed inside a fragment/,
    'dialog-table.json': /dialogTable is not allowed inside a fragment/,
    'card-tool-dialog-table.json': /dialogTable is not allowed inside a fragment/,
    'card-tool-lazy-modal.json': /lazy modal is not allowed inside a fragment/,
    'ranged-metric.json': /ranged metric is not allowed inside a fragment/,
  };

  it('has a named rule for every semantic fixture', () => {
    expect(files('FragmentResponse', 'invalid-semantic').sort()).toEqual(
      Object.keys(semantic).sort(),
    );
  });

  it.each(Object.entries(semantic))(
    'validateFragmentResponse rejects invalid-semantic/%s by the hand-written rule only',
    (f, pattern) => {
      const value = read(`fixtures/protocol/FragmentResponse/invalid-semantic/${f}`);
      expect(ajv.compile({ $ref: '#/$defs/FragmentResponse', $defs: v0.$defs })(value)).toBe(true);
      const r = validateFragmentResponse(value);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(
          r.errors.some((e) => pattern.test(e)),
          r.errors.join('\n'),
        ).toBe(true);
        for (const e of r.errors) expect(e).toMatch(/^\/nodes\/.*: .+/);
      }
    },
  );

  it.each(files('FragmentResponse', 'valid'))('validateFragmentResponse accepts valid/%s', (f) => {
    expect(validateFragmentResponse(read(`fixtures/protocol/FragmentResponse/valid/${f}`))).toEqual(
      { ok: true },
    );
  });

  it.each(files('FragmentResponse', 'invalid'))(
    'validateFragmentResponse rejects invalid/%s with readable errors',
    (f) => {
      const r = validateFragmentResponse(read(`fixtures/protocol/FragmentResponse/invalid/${f}`));
      expect(r.ok).toBe(false);
      if (!r.ok) for (const e of r.errors) expect(e).toMatch(/^\/.*: .+/);
    },
  );
});
