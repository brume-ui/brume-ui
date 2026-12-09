import { type Static, Type } from '@sinclair/typebox';
import { UploadTempResponseSchema } from './upload';

/** 伺服器存的草稿；`FormPage.draft` 帶它（沒有草稿時為 `null`）。 */
export const FormDraftSchema = Type.Object({
  /** 草稿存檔時所在的 section key */
  step: Type.String(),
  /** 巢狀的表單值，格式同 `FormSubmitRequest.values`；密碼欄位不會存進來 */
  values: Type.Record(Type.String(), Type.Unknown()),
  /** ISO 8601 UTC，例如 `2026-12-10T03:00:00Z` */
  savedAt: Type.String(),
  /** 編輯模式：這筆資料在存草稿之後被改過 */
  recordChangedSince: Type.Boolean(),
  /** 以 token 為值的上傳，鍵是欄位的完整值路徑；用來還原預覽 */
  uploads: Type.Record(Type.String(), UploadTempResponseSchema),
});
export type FormDraft = Static<typeof FormDraftSchema>;

/** POST `page.stepUrl`。成功回 204；失敗回 422 `ErrorResponse`（只含該步驟可見欄位的錯誤）。 */
export const StepRequestSchema = Type.Object({
  values: Type.Record(Type.String(), Type.Unknown()),
  /** 要驗證的 section key */
  step: Type.String(),
});
export type StepRequest = Static<typeof StepRequestSchema>;

/** PUT `page.draftUrl`。成功回 200 `DraftSaveResponse`；太大或步驟不存在回 422。不做欄位驗證。 */
export const DraftSaveRequestSchema = Type.Object({
  values: Type.Record(Type.String(), Type.Unknown()),
  step: Type.String(),
});
export type DraftSaveRequest = Static<typeof DraftSaveRequestSchema>;

export const DraftSaveResponseSchema = Type.Object({
  /** ISO 8601 UTC */
  savedAt: Type.String(),
});
export type DraftSaveResponse = Static<typeof DraftSaveResponseSchema>;
