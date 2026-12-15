import { type Static, Type } from '@sinclair/typebox';
import { PlainFieldDefSchema } from '../form/field';

export const ActionDefSchema = Type.Object({
  key: Type.String(),
  label: Type.String(),
  /** lucide 圖示名稱，kebab-case */
  icon: Type.Optional(Type.String()),
  tone: Type.Optional(Type.Union([Type.Literal('default'), Type.Literal('danger')])),
  /**
   * 執行前的確認視窗。文字中的佔位符由頁面一次填入（列上的文字不會再被展開）：
   * `{count}` 為執行的列數；`{label}`（該列名稱）與 `{row.<key>}`（`<key>` 是該列的欄位鍵，即 column key；值為該格的顯示文字）
   * 只在單列執行（`target: 'row'`）時填入，其他情況與不存在的 key 保留原文。
   */
  confirm: Type.Optional(
    Type.Object({
      title: Type.String(),
      description: Type.Optional(Type.String()),
      confirmLabel: Type.String(),
    }),
  ),
  /** 單一字元，或 'Enter' | 'Delete' | 'Backspace' */
  shortcut: Type.Optional(Type.String()),
  exposed: Type.Optional(Type.Boolean()),
  /** 執行前先開彈窗收集輸入，值放在 `ActionRequest.input`。欄位不可含 upload。 */
  form: Type.Optional(
    Type.Object({
      title: Type.Optional(Type.String()),
      description: Type.Optional(Type.String()),
      fields: Type.Array(PlainFieldDefSchema),
      submitLabel: Type.Optional(Type.String()),
    }),
  ),
});
export type ActionDef = Static<typeof ActionDefSchema>;
