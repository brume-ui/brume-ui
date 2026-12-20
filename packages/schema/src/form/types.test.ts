import type { Static } from '@sinclair/typebox';
import { describe, expect, it } from 'vitest';
import type {
  Condition,
  CustomFieldDef,
  ListboxFieldDef,
  RelationFieldDef,
  RelationItem,
  RelationValue,
  RelationValueSchema,
  RemoteChoiceFieldDef,
  RepeaterFieldDef,
  RowContext,
  RowIdentity,
} from '../index';
import type { FieldDef, FieldDefRaw, PlainFieldDef, PlainFieldDefRaw } from './field';
import type { FormNode, FormNodeRaw } from './layout';

/**
 * 手寫型別與 schema 推得的型別必須互相可指派，由 `tsc --noEmit`（`pnpm typecheck`）把關。
 * 不用嚴格的 Equals：TypeBox 推得的型別與手寫型別結構相同時，Equals 仍可能判定不同。
 */
type FieldDefInferred = Static<typeof FieldDefRaw>;
type FormNodeInferred = Static<typeof FormNodeRaw>;
type PlainFieldDefInferred = Static<typeof PlainFieldDefRaw>;

const fieldToSchema = (x: FieldDef): FieldDefInferred => x;
const schemaToField = (x: FieldDefInferred): FieldDef => x;
const nodeToSchema = (x: FormNode): FormNodeInferred => x;
const schemaToNode = (x: FormNodeInferred): FormNode => x;
const plainToSchema = (x: PlainFieldDef): PlainFieldDefInferred => x;
const schemaToPlain = (x: PlainFieldDefInferred): PlainFieldDef => x;

// 把關本身會失敗：多一個分支、少一個分支、選填屬性型別不同
type ExtraBranch = FieldDef | { type: 'bogus'; name: string; label: string };
// @ts-expect-error 手寫型別多出 schema 沒有的分支
const extraBranch = (x: ExtraBranch): FieldDefInferred => x;
// @ts-expect-error 手寫型別少了 schema 有的分支
const missingBranch = (x: FieldDefInferred): Exclude<FieldDef, { type: 'switch' }> => x;
type WrongOptional =
  | Exclude<FieldDef, { type: 'text' }>
  | (Omit<Extract<FieldDef, { type: 'text' }>, 'maxLength'> & { maxLength?: string });
// @ts-expect-error 選填屬性的型別不同
const wrongOptional = (x: WrongOptional): FieldDefInferred => x;
type NestedUpload = Omit<Extract<FieldDef, { type: 'upload' }>, 'extra'> & { extra?: FieldDef[] };
// @ts-expect-error upload.extra 不可含 upload
const nestedUpload = (x: NestedUpload): FieldDefInferred => x;

type RichTextInExtra = Omit<Extract<FieldDef, { type: 'upload' }>, 'extra'> & {
  extra?: Extract<FieldDef, { type: 'richText' }>[];
};
// @ts-expect-error richText 不是 PlainFieldDef，不可放進 upload.extra
const richTextInExtra = (x: RichTextInExtra): FieldDefInferred => x;
type WrongRichTextImages =
  | Exclude<FieldDef, { type: 'richText' }>
  | (Omit<Extract<FieldDef, { type: 'richText' }>, 'images'> & { images?: { accept: string[] } });
// @ts-expect-error images 少了 maxSize，與 schema 不同
const wrongRichTextImages = (x: WrongRichTextImages): FieldDefInferred => x;

type WrongColorSwatches =
  | Exclude<FieldDef, { type: 'color' }>
  | (Omit<Extract<FieldDef, { type: 'color' }>, 'swatches'> & { swatches?: number[] });
// @ts-expect-error swatches 是 string[]，與 schema 不同
const wrongColorSwatches = (x: WrongColorSwatches): FieldDefInferred => x;
type HtmlWithoutHtml = Exclude<FormNode, { type: 'html' }> | { type: 'html'; label?: string };
// @ts-expect-error html 節點的 html 必填
const htmlWithoutHtml = (x: HtmlWithoutHtml): FormNodeInferred => x;

type WrongSliderStep =
  | Exclude<FieldDef, { type: 'slider' }>
  | (Omit<Extract<FieldDef, { type: 'slider' }>, 'step'> & { step?: number });
// @ts-expect-error slider 的 step 必填，與 schema 不同
const wrongSliderStep = (x: WrongSliderStep): FieldDefInferred => x;
type ButtonWithoutHref = Exclude<FormNode, { type: 'button' }> | { type: 'button'; label: string };
// @ts-expect-error button 節點的 href 必填
const buttonWithoutHref = (x: ButtonWithoutHref): FormNodeInferred => x;

type TreeWithoutMode =
  | Exclude<FieldDef, { type: 'tree' }>
  | (Omit<Extract<FieldDef, { type: 'tree' }>, 'mode'> & { mode?: string });
// @ts-expect-error tree 的 mode 必填且只能是三種之一，與 schema 不同
const treeWithoutMode = (x: TreeWithoutMode): FieldDefInferred => x;
type GroupWithoutShowWhen =
  | Exclude<FormNode, { type: 'group' }>
  | { type: 'group'; children: FormNode[] };
// @ts-expect-error group 節點的 showWhen 必填
const groupWithoutShowWhen = (x: GroupWithoutShowWhen): FormNodeInferred => x;
type ListboxWithRemote = Omit<Extract<ListboxFieldDef, { options: unknown[] }>, 'remote'> & {
  remote?: { url: string };
};
// @ts-expect-error listbox 不可同時提供 options 與 remote
const listboxWithRemote = (x: ListboxWithRemote): FieldDefInferred => x;
type KeyValueInPlain = Extract<FieldDef, { type: 'keyValue' }>;
// @ts-expect-error keyValue 不是 PlainFieldDef
const keyValueInPlain = (x: KeyValueInPlain): PlainFieldDefInferred => x;

type MarkdownInPlain = Extract<FieldDef, { type: 'markdown' }>;
// @ts-expect-error markdown 不是 PlainFieldDef
const markdownInPlain = (x: MarkdownInPlain): PlainFieldDefInferred => x;
type MapInPlain = Extract<FieldDef, { type: 'map' }>;
// @ts-expect-error map 不是 PlainFieldDef
const mapInPlain = (x: MapInPlain): PlainFieldDefInferred => x;
type MarkdownInExtra = Omit<Extract<FieldDef, { type: 'upload' }>, 'extra'> & {
  extra?: (Extract<FieldDef, { type: 'markdown' }> | Extract<FieldDef, { type: 'map' }>)[];
};
// @ts-expect-error markdown 與 map 不可放進 upload.extra
const markdownInExtra = (x: MarkdownInExtra): FieldDefInferred => x;
type GoogleMapWithoutGoogle = Omit<
  Extract<FieldDef, { type: 'map'; provider: 'google' }>,
  'google'
>;
// @ts-expect-error provider 為 google 時 google 必填
const googleMapWithoutGoogle = (x: GoogleMapWithoutGoogle): FieldDefInferred => x;

describe('form types agree with their schemas', () => {
  // 真正的檢查是 tsc（pnpm typecheck）；這裡只讓 vitest 載入本檔，通過不代表型別一致。
  it('is a compile-time guard: pnpm typecheck fails on drift, not this test', () => {
    expect([
      fieldToSchema,
      schemaToField,
      nodeToSchema,
      schemaToNode,
      plainToSchema,
      schemaToPlain,
      extraBranch,
      missingBranch,
      wrongOptional,
      richTextInExtra,
      wrongRichTextImages,
      nestedUpload,
      wrongColorSwatches,
      htmlWithoutHtml,
      wrongSliderStep,
      buttonWithoutHref,
      treeWithoutMode,
      groupWithoutShowWhen,
      listboxWithRemote,
      keyValueInPlain,
      markdownInPlain,
      mapInPlain,
      markdownInExtra,
      googleMapWithoutGoogle,
    ]).toHaveLength(24);
  });
});

// Public aliases must admit arbitrary recursive depth, without widening static action inputs.
const custom: CustomFieldDef = {
  type: 'custom',
  name: 'total',
  label: 'Total',
  component: { type: 'component', name: 'Calculator' },
};
const condition: Condition = {
  op: 'all',
  conditions: [{ op: 'not', condition: { op: 'empty', field: { scope: 'row', path: 'code' } } }],
};
const remoteChoice: RemoteChoiceFieldDef = {
  type: 'select',
  name: 'product',
  label: 'Product',
  remote: { url: '/options' },
  showWhen: condition,
};
const relation: RelationFieldDef = {
  type: 'relation',
  name: 'products',
  label: 'Products',
  multiple: true,
  remote: { url: '/options' },
  fields: [{ type: 'field', field: custom }],
};
const recursive = (nodes: FormNode[]): RepeaterFieldDef => ({
  type: 'repeater',
  name: 'rows',
  label: 'Rows',
  mode: 'json',
  nodes,
});
const deep: FormNode = {
  type: 'field',
  field: recursive([
    {
      type: 'field',
      field: recursive([
        {
          type: 'field',
          field: recursive([
            { type: 'field', field: recursive([{ type: 'field', field: relation }]) },
          ]),
        },
      ]),
    },
  ]),
};
fieldToSchema(custom);
fieldToSchema(remoteChoice);
nodeToSchema(deep);
const row: RowIdentity = { key: 'uuid', id: '7' };
const context: RowContext = [
  { ...row, path: 'groups' },
  { key: 'new', path: 'groups.*.items' },
];
const selected: RelationValue = [{ id: 'product-1', quantity: 2 }];
void context;
void selected;
// @ts-expect-error recursive fields are not flat action fields
plainToSchema(recursive([]));
// @ts-expect-error registered custom fields are form-only
plainToSchema(custom);
// @ts-expect-error remote endpoints are not flat action inputs
plainToSchema(remoteChoice);
const staticWithRemote = {
  type: 'select' as const,
  name: 'x',
  label: 'X',
  options: [],
  remote: { url: '/options' },
};
// @ts-expect-error a static choice with a remote endpoint cannot enter action/quick-create inputs
plainToSchema(staticWithRemote);
// @ts-expect-error wire relation ids are strings
const invalidRow: RowIdentity = { key: 'x', id: 7 };
const invalidCustom: CustomFieldDef = {
  type: 'custom',
  name: 'x',
  label: 'X',
  // @ts-expect-error custom fields require the ComponentRef envelope
  component: 'Calculator',
};
void invalidRow;
void invalidCustom;

// Inferred public schema values also accept declared, flattened selection extras.
const inferredSelection: Static<typeof RelationValueSchema> = { id: 'product-1', quantity: 2 };
void inferredSelection;

// Consumer-shape probe for the future picker, not a production React props implementation.
// Entries and draft callbacks use RelationItem; RelationValue belongs to the field boundary.
type PickerSelectionContract = {
  value: RelationItem[];
  onChange(next: RelationItem[]): void;
  renderSelection(
    item: RelationItem,
    index: number,
    onChange: (next: RelationItem) => void,
  ): string;
};
const pickerSelection: PickerSelectionContract = {
  value: [{ id: 'product-1', quantity: 2 }],
  onChange(items) {
    const ids: string[] = items.map((item) => item.id);
    void ids;
  },
  renderSelection(item, index, onChange) {
    const id: string = item.id;
    const quantity = typeof item.quantity === 'number' ? item.quantity : 0;
    onChange({ ...item, quantity: quantity + 1 });
    return `${index}:${id}:${quantity}`;
  },
};
// @ts-expect-error picker entries cannot be null whole-field values
const nullPickerItems: PickerSelectionContract['value'] = [null];
// @ts-expect-error picker entries cannot themselves be arrays of selections
const nestedPickerItems: PickerSelectionContract['value'] = [[{ id: 'product-1' }]];
const wholeFieldWires: RelationValue[] = [
  null,
  { id: 'product-1', quantity: 2 },
  [{ id: 'product-1' }],
];
void pickerSelection;
void nullPickerItems;
void nestedPickerItems;
void wholeFieldWires;

// The obsolete whole-wire entry contract cannot expose an entry identity safely.
const legacyPickerIdentity = (item: RelationValue): string => {
  // @ts-expect-error a complete field may be null or an array, so it is not one selected item
  return item.id;
};
type DraftSelectionChange = Parameters<PickerSelectionContract['renderSelection']>[2];
// @ts-expect-error renderSelection's draft callback accepts one item, not a null field value
const nullDraftItem: Parameters<DraftSelectionChange>[0] = null;
// @ts-expect-error renderSelection's draft callback accepts one item, not a nested selection list
const nestedDraftItem: Parameters<DraftSelectionChange>[0] = [{ id: 'product-1' }];
void legacyPickerIdentity;
void nullDraftItem;
void nestedDraftItem;

// Renderer boundary adapters normalize complete wire values to picker entries and back.
const wireToPickerItems = (value: RelationValue): PickerSelectionContract['value'] =>
  value === null ? [] : Array.isArray(value) ? value : [value];
const pickerItemsToSingleWire = (items: PickerSelectionContract['value']): RelationItem | null =>
  items[0] ?? null;
const pickerItemsToMultipleWire = (items: PickerSelectionContract['value']): RelationValue => items;
void wireToPickerItems;
void pickerItemsToSingleWire;
void pickerItemsToMultipleWire;

const remoteTags: FieldDef = {
  type: 'tags',
  name: 'tags',
  label: 'Tags',
  remote: { url: '/options' },
  max: 3,
  maxLength: 20,
};
const exclusiveStaticChoice: FieldDef = {
  type: 'select',
  name: 'product',
  label: 'Product',
  options: [],
  excludeSelectedIn: [{ scope: 'root', path: 'other' }],
};
// @ts-expect-error remote tags cannot be action/quick-create/upload-extra fields
const flatRemoteTags: PlainFieldDef = remoteTags;
// @ts-expect-error exclusion-enabled form choices cannot widen flat inputs
const flatExclusiveChoice: PlainFieldDef = exclusiveStaticChoice;
const hybridTags: FieldDef = {
  type: 'tags',
  name: 'tags',
  label: 'Tags',
  remote: { url: '/options' },
  // @ts-expect-error remote tags cannot also carry local options
  options: [],
};
void flatRemoteTags;
void flatExclusiveChoice;
void hybridTags;
