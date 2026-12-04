import { type Static, type TSchema, Type } from '@sinclair/typebox';
import { PlainFieldDefSchema } from './form/field';
import { GridRowSchema } from './grid-row';
import {
  type ButtonNode,
  type DialogFormNode,
  DialogSizeSchema,
  type DialogTableNode,
  DropdownDividerItemSchema,
  type DropdownItem,
  DropdownLinkItemSchema,
  type ModalNode,
  nodeShapes,
  PageNodeSchema,
  type Trigger,
  TriggerSchema,
} from './page-node';
import { ActionDefSchema } from './protocol/action';
import { DisplaySchema, InlineEditorSchema } from './protocol/display';
import {
  AppliedFilterSchema,
  FilterDefSchema,
  FilterPanelSchema,
  FilterValueSchema,
  ScopeDefSchema,
  SelectorDefSchema,
} from './protocol/filter';

export const ListColumnSchema = Type.Object({
  key: Type.String(),
  label: Type.String(),
  numeric: Type.Optional(Type.Boolean()),
  width: Type.Optional(Type.String()),
  display: Type.Optional(DisplaySchema),
  editor: Type.Optional(InlineEditorSchema),
  sortable: Type.Optional(Type.Boolean()),
  /** placement 為 column 的 FilterDef.key */
  filter: Type.Optional(Type.String()),
  /** 預設 true */
  hideable: Type.Optional(Type.Boolean()),
  hiddenByDefault: Type.Optional(Type.Boolean()),
  /** 點擊開啟編輯 */
  primary: Type.Optional(Type.Boolean()),
  /** 樹狀欄：依 row._meta.depth[key] 縮排並畫出層級連接線（列需已按樹的順序排好） */
  tree: Type.Optional(Type.Boolean()),
  /** 固定在橫向捲動的左側／右側；左側須為 columns 的前綴、右側須為後綴（手寫規則檢查） */
  fixed: Type.Optional(Type.Union([Type.Literal('left'), Type.Literal('right')])),
});
export type ListColumn = Static<typeof ListColumnSchema>;

/** 指向 `actions.tools` 裡某個動作（工具列或下拉裡） */
export const ActionRefSchema = Type.Object({ type: Type.Literal('action'), key: Type.String() });
export type ActionRef = { type: 'action'; key: string };

export type GridDropdownNode = {
  type: 'dropdown';
  trigger: Trigger;
  items: (DropdownItem | ActionRef)[];
};

/** 工具列的節點：3a 的 button／dropdown／modal／dialogForm／dialogTable，或指向既有動作。 */
export type GridToolNode =
  | ActionRef
  | ButtonNode
  | GridDropdownNode
  | ModalNode
  | DialogFormNode
  | DialogTableNode;

const gridShapes = nodeShapes(PageNodeSchema);
const GridDropdownNodeSchema = Type.Object({
  type: Type.Literal('dropdown'),
  trigger: TriggerSchema,
  items: Type.Array(
    Type.Union([DropdownLinkItemSchema, DropdownDividerItemSchema, ActionRefSchema]),
  ),
});
export const GridToolNodeSchema = Type.Union([
  ActionRefSchema,
  gridShapes.buttonNode,
  GridDropdownNodeSchema,
  gridShapes.modalNode,
  gridShapes.dialogFormNode,
  gridShapes.dialogTableNode,
]) as unknown as TSchema & { static: GridToolNode };

export const RowToolDefSchema = Type.Object({
  /** 不可與 actions.row 的 key 或其他列工具重複 */
  key: Type.String(),
  kind: Type.Union([
    Type.Literal('link'),
    Type.Literal('modal'),
    Type.Literal('dialogForm'),
    Type.Literal('dialogTable'),
  ]),
  label: Type.String(),
  /** lucide 圖示名稱，kebab-case */
  icon: Type.Optional(Type.String()),
  tooltip: Type.Optional(Type.String()),
  exposed: Type.Optional(Type.Boolean()),
  /** 只用於 link */
  newTab: Type.Optional(Type.Boolean()),
  /** modal、dialogTable 必填（手寫規則檢查） */
  title: Type.Optional(Type.String()),
  size: Type.Optional(DialogSizeSchema),
});
export type RowToolDef = Static<typeof RowToolDefSchema>;

const LinkSchema = Type.Object({ label: Type.String(), url: Type.String() });

export const ListPageSchema = Type.Object({
  type: Type.Literal('list'),
  title: Type.String(),
  description: Type.Optional(Type.String()),
  gridId: Type.String(),
  columns: Type.Array(ListColumnSchema),
  rows: Type.Array(GridRowSchema),
  pagination: Type.Object({
    page: Type.Integer({ minimum: 1 }),
    perPage: Type.Integer({ minimum: 1 }),
    total: Type.Integer({ minimum: 0 }),
    lastPage: Type.Integer({ minimum: 1 }),
  }),
  query: Type.Object({
    sort: Type.Optional(
      Type.Object({
        key: Type.String(),
        direction: Type.Union([Type.Literal('asc'), Type.Literal('desc')]),
      }),
    ),
    q: Type.Optional(Type.String()),
    scope: Type.Optional(Type.String()),
    perPage: Type.Integer({ minimum: 1 }),
    filters: Type.Record(Type.String(), FilterValueSchema),
  }),
  perPageOptions: Type.Array(Type.Integer({ minimum: 1 })),
  quickSearch: Type.Optional(Type.Object({ placeholder: Type.Optional(Type.String()) })),
  filters: Type.Optional(FilterPanelSchema),
  columnFilters: Type.Optional(Type.Array(FilterDefSchema)),
  selectors: Type.Optional(Type.Array(SelectorDefSchema)),
  scopes: Type.Optional(Type.Array(ScopeDefSchema)),
  appliedFilters: Type.Array(AppliedFilterSchema),
  actions: Type.Object({
    row: Type.Array(ActionDefSchema),
    batch: Type.Array(ActionDefSchema),
    tools: Type.Array(ActionDefSchema),
  }),
  /** 工具列的有序節點；沒有時依 `actions.tools` 的順序顯示。動作節點的 key 必須在 `actions.tools` 且只能出現一次 */
  toolbar: Type.Optional(Type.Array(GridToolNodeSchema)),
  /** 列工具：連結或開彈窗，網址在 `rows[]._meta.tools[key]` */
  rowTools: Type.Optional(Type.Array(RowToolDefSchema)),
  /** 列操作選單的顯示順序（actions.row 與 rowTools 的 key 混排）；必須恰為兩者 key 的排列 */
  rowOrder: Type.Optional(Type.Array(Type.String())),
  /** 複合表頭（一層）：keys 為相鄰、各欄只在一組、不跨固定邊界 */
  columnGroups: Type.Optional(
    Type.Array(
      Type.Object({
        label: Type.String(),
        keys: Type.Array(Type.String(), { minItems: 1 }),
      }),
    ),
  ),
  /** GET；前端附加目前的 query 和 export_scope */
  export: Type.Optional(Type.Object({ url: Type.String() })),
  endpoints: Type.Optional(
    Type.Object({
      /** 含 `{action}` */
      action: Type.Optional(Type.String()),
      /** 含 `{id}` */
      cell: Type.Optional(Type.String()),
      /** 含 `{source}`；挑選器搜尋也用它，多帶 `section` 參數 */
      options: Type.Optional(Type.String()),
      /** POST multipart 暫存上傳（`UploadTempResponse`），沒有佔位字 */
      upload: Type.Optional(Type.String()),
      /** GET 取全部項目（`ReorderItemsResponse`）；POST 移動單一項目（`ReorderMoveRequest`）或整批（`ReorderListRequest`，只限 list 模式），回 `ReorderResponse` */
      reorder: Type.Optional(Type.String()),
    }),
  ),
  /** 拖曳排序：只在列表可排序時出現 */
  ordering: Type.Optional(
    Type.Object({
      mode: Type.Union([Type.Literal('list'), Type.Literal('tree')]),
      /** 只用來顯示，例如 'sort' */
      column: Type.String(),
      direction: Type.Union([Type.Literal('asc'), Type.Literal('desc')]),
      /** tree：最多幾層（根 = 第 1 層）；省略表示不限 */
      maxDepth: Type.Optional(Type.Integer({ minimum: 1 })),
    }),
  ),
  /** 列表對應的資源：新增、編輯表單的網址與呈現方式 */
  resource: Type.Optional(
    Type.Object({
      /** 顯示名稱，例如「訂單」 */
      name: Type.String(),
      createUrl: Type.Optional(Type.String()),
      /** 含 `{id}` */
      editUrl: Type.Optional(Type.String()),
      presentation: Type.Union([Type.Literal('modal'), Type.Literal('page')]),
    }),
  ),
  /** POST `FormSubmitRequest` 到 `submitUrl`，回 `FormSubmitResponse`。欄位不可含 upload。 */
  quickCreate: Type.Optional(
    Type.Object({
      label: Type.String(),
      fields: Type.Array(PlainFieldDefSchema),
      submitUrl: Type.String(),
    }),
  ),
  empty: Type.Optional(
    Type.Object({
      title: Type.String(),
      description: Type.String(),
      action: Type.Optional(LinkSchema),
    }),
  ),
});
export type ListPage = Static<typeof ListPageSchema>;

export { type GridRow, GridRowSchema, type RowMeta, RowMetaSchema } from './grid-row';
