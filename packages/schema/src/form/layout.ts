import { type Static, type TSchema, Type } from '@sinclair/typebox';
import { type Tone, ToneSchema } from '../protocol/display';
import { type Condition, ConditionSchema } from './conditions';
import { type FieldDef, FieldDefSchema, GridWidthSchema } from './field';
import { RowFieldsSchema } from './relations';

export type FieldNode = { type: 'field'; field: FieldDef };

/** A table cell: plain text, a badge or a link. Shared by the `table` node of pages and forms. */
export type TableCell =
  | string
  | { type: 'badge'; text: string; tone?: Tone }
  | { type: 'link'; text: string; href: string; newTab?: boolean };

export const TableCellSchema = Type.Union([
  Type.String(),
  Type.Object({
    type: Type.Literal('badge'),
    text: Type.String(),
    tone: Type.Optional(ToneSchema),
  }),
  Type.Object({
    type: Type.Literal('link'),
    text: Type.String(),
    href: Type.String(),
    newTab: Type.Optional(Type.Boolean()),
  }),
]);

/**
 * Display nodes that live both in a page body and in a form layout (same shapes). Every string is
 * plain text; `markdown` goes through the Markdown renderer, never raw HTML.
 */
export const AlertNodeSchema = Type.Object({
  type: Type.Literal('alert'),
  tone: ToneSchema,
  title: Type.Optional(Type.String()),
  text: Type.String(),
  dismissible: Type.Optional(Type.Boolean()),
});
export const CalloutNodeSchema = Type.Object({
  type: Type.Literal('callout'),
  tone: ToneSchema,
  title: Type.Optional(Type.String()),
  text: Type.String(),
});
export const MarkdownNodeSchema = Type.Object({
  type: Type.Literal('markdown'),
  text: Type.String(),
});
export const CodeNodeSchema = Type.Object({
  type: Type.Literal('code'),
  code: Type.String(),
  language: Type.Optional(Type.String()),
  lineNumbers: Type.Optional(Type.Boolean()),
});
export const TableNodeSchema = Type.Object({
  type: Type.Literal('table'),
  columns: Type.Array(
    Type.Object({
      key: Type.String(),
      label: Type.String(),
      align: Type.Optional(
        Type.Union([Type.Literal('start'), Type.Literal('center'), Type.Literal('end')]),
      ),
      tooltip: Type.Optional(Type.String()),
    }),
  ),
  rows: Type.Array(Type.Record(Type.String(), TableCellSchema)),
  empty: Type.Optional(Type.String()),
  striped: Type.Optional(Type.Boolean()),
});

export type AlertNode = Static<typeof AlertNodeSchema>;
export type CalloutNode = Static<typeof CalloutNodeSchema>;
export type MarkdownNode = Static<typeof MarkdownNodeSchema>;
export type CodeNode = Static<typeof CodeNodeSchema>;
export type TableNode = Static<typeof TableNodeSchema>;

/** 表單的版型樹。欄位的值以 `field.name` 為鍵，`embeds` 底下的值是 `name` 底下的物件。 */
export type FormNode =
  | FieldNode
  | {
      type: 'section';
      key: string;
      title: string;
      description?: string;
      /** 條件不成立時整個 section（含其欄位）不顯示、不驗證 */
      showWhen?: Condition;
      children: FormNode[];
    }
  /** 欄位以 `field.width`（1–12）分配 */
  | { type: 'row'; children: FieldNode[] }
  | { type: 'columns'; columns: Array<{ /** 1–12 */ width: number; children: FormNode[] }> }
  /** 卡片 */
  | { type: 'block'; title?: string; children: FormNode[] }
  | { type: 'divider'; label?: string }
  /** 唯讀的說明區塊；`html` 由前端以白名單淨化後顯示 */
  | { type: 'html'; html: string; label?: string }
  /** 沒有值的連結按鈕 */
  | {
      type: 'button';
      label: string;
      href: string;
      newTab?: boolean;
      variant?: 'primary' | 'secondary';
    }
  /** 純顯示：說明、提示、程式碼、靜態表格（與頁面的同名節點同形）；`row` 仍只收欄位 */
  | AlertNode
  | CalloutNode
  | MarkdownNode
  | CodeNode
  | TableNode
  /** 值是 `name` 底下的物件 */
  | { type: 'embeds'; name: string; label: string; children: FormNode[] }
  /** 可收合的欄位群組；只是版型，值路徑不變。`collapsed` 只是初始狀態 */
  | { type: 'fieldset'; key: string; title: string; collapsed?: boolean; children: FormNode[] }
  /**
   * 只做呈現：裡面每個欄位也必須帶同一個 `showWhen`，不可只靠 `group` 判斷是否啟用。
   */
  | { type: 'group'; showWhen: Condition; children: FormNode[] };

const FieldNodeSchema = Type.Object({ type: Type.Literal('field'), field: FieldDefSchema });

/** 遞迴用 `$id` 表示，輸出到 v0.json 時是 `#/$defs/FormNode`。未轉型，供型別測試比對 `FormNode`。 */
export const FormNodeRaw = Type.Recursive(
  (This) =>
    Type.Union([
      FieldNodeSchema,
      Type.Object({
        type: Type.Literal('section'),
        key: Type.String(),
        title: Type.String(),
        description: Type.Optional(Type.String()),
        showWhen: Type.Optional(ConditionSchema),
        children: Type.Array(This),
      }),
      Type.Object({ type: Type.Literal('row'), children: Type.Array(FieldNodeSchema) }),
      Type.Object({
        type: Type.Literal('columns'),
        columns: Type.Array(Type.Object({ width: GridWidthSchema, children: Type.Array(This) })),
      }),
      Type.Object({
        type: Type.Literal('block'),
        title: Type.Optional(Type.String()),
        children: Type.Array(This),
      }),
      Type.Object({ type: Type.Literal('divider'), label: Type.Optional(Type.String()) }),
      Type.Object({
        type: Type.Literal('html'),
        html: Type.String(),
        label: Type.Optional(Type.String()),
      }),
      Type.Object({
        type: Type.Literal('button'),
        label: Type.String(),
        href: Type.String(),
        newTab: Type.Optional(Type.Boolean()),
        variant: Type.Optional(Type.Union([Type.Literal('primary'), Type.Literal('secondary')])),
      }),
      AlertNodeSchema,
      CalloutNodeSchema,
      MarkdownNodeSchema,
      CodeNodeSchema,
      TableNodeSchema,
      Type.Object({
        type: Type.Literal('embeds'),
        name: Type.String(),
        label: Type.String(),
        children: Type.Array(This),
      }),
      Type.Object({
        type: Type.Literal('fieldset'),
        key: Type.String(),
        title: Type.String(),
        collapsed: Type.Optional(Type.Boolean()),
        children: Type.Array(This),
      }),
      Type.Object({
        type: Type.Literal('group'),
        showWhen: ConditionSchema,
        children: Type.Array(This),
      }),
    ]),
  { $id: 'FormNode' },
);

export const FormNodeSchema = FormNodeRaw as unknown as TSchema & { static: FormNode };

export const FormDefSchema = Type.Object({
  layout: Type.Union([Type.Literal('stacked'), Type.Literal('horizontal')]),
  nodes: Type.Array(FormNodeSchema),
  /** Server presentation snapshot keyed by stable row context, never writable values. */
  rowFields: Type.Optional(RowFieldsSchema),
  /** 頂層 section 的呈現；`steps` 是多步驟表單（只用於整頁） */
  sections: Type.Optional(
    Type.Union([Type.Literal('stack'), Type.Literal('tabs'), Type.Literal('steps')]),
  ),
  /** 只在 `sections: 'steps'` 時送出：允許存草稿 */
  drafts: Type.Optional(Type.Boolean()),
});
export type FormDef = Static<typeof FormDefSchema>;
