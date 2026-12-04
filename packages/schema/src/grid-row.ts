import { type Static, Type } from '@sinclair/typebox';
import { CellContentSchema } from './protocol/display';

/** Split out of `list.ts` so `protocol/http` can use the row without a circular import (list -> page-node -> form-page -> http). */
export const RowMetaSchema = Type.Object({
  editUrl: Type.Optional(Type.String()),
  /** 這一列允許的 row action keys；省略 = 全部 */
  actions: Type.Optional(Type.Array(Type.String())),
  href: Type.Optional(Type.Record(Type.String(), Type.String())),
  content: Type.Optional(Type.Record(Type.String(), CellContentSchema)),
  raw: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
  /** 樹狀欄的層級（0 = 頂層），以欄位 key 為鍵 */
  depth: Type.Optional(Type.Record(Type.String(), Type.Integer({ minimum: 0 }))),
  /** 父列的 id（不用 IdSchema：protocol/http 反向引用 list，會循環匯入），null = 頂層；只在 ordering.mode 為 tree 時出現 */
  parent: Type.Optional(Type.Union([Type.String(), Type.Number(), Type.Null()])),
  /** 這一列每個可用列工具（rowTools key）的網址；沒有的 key 表示該列不顯示 */
  tools: Type.Optional(Type.Record(Type.String(), Type.String())),
});
export type RowMeta = Static<typeof RowMetaSchema>;

export const GridRowSchema = Type.Intersect([
  Type.Object({
    id: Type.Union([Type.String(), Type.Number()]),
    _meta: Type.Optional(RowMetaSchema),
  }),
  Type.Record(Type.String(), Type.Unknown()),
]);
export type GridRow = Static<typeof GridRowSchema>;
