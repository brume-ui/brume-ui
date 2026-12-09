/**
 * The #/step-form demo: a 合作申請 form in steps (申請類型 → 公司資料 → 聯絡方式 → 確認), where 公司資料
 * shows only for 企業, and the fake server behind its step, draft, upload and submit endpoints.
 * Invented data only.
 */
import type { HttpRequest, HttpResponse } from '@brume-ui/brume-react';
import type {
  Condition,
  DraftSaveRequest,
  FormDraft,
  FormPage,
  StepRequest,
  UploadTempResponse,
} from '@brume-ui/brume-schema';

export const STEP_FORM_URL = '/admin/partners';
export const STEP_EXAMPLES = ['form.steps', 'form.steps.edit', 'form.drafts'] as const;
export type StepExample = (typeof STEP_EXAMPLES)[number];

/** 聯絡人 typed as this fails the 申請類型 step on the server. */
export const STEP_REJECTED_NAME = 'error';
/** 聯絡人 typed as this makes 存草稿 fail with a 500. */
export const DRAFT_FAILING_NAME = '草稿失敗';
/** An e-mail the final submit rejects on 申請類型 and 聯絡方式, as if raced by another user. */
export const TAKEN_EMAIL = 'taken@example.test';

const isCompany: Condition = { op: 'eq', field: { scope: 'root', path: 'kind' }, value: 'company' };

const EMPTY = {
  kind: null,
  name: '',
  company_name: '',
  tax_id: '',
  license: null,
  email: '',
  phone: '',
  password: '',
  note: '',
};

const RECORD = {
  kind: 'company',
  name: '林予晴',
  company_name: '晨霧設計有限公司',
  tax_id: '24536806',
  license: null,
  email: 'yuqing@morningmist.example',
  phone: '02-2765-4321',
  password: '',
  note: '希望下季開始合作。',
};

export const DEMO_DRAFT: FormDraft = {
  step: 'contact',
  values: {
    kind: 'company',
    name: '陳柏宇',
    company_name: '山嵐咖啡工作室',
    tax_id: '53212539',
    license: { token: 'demo-license' },
    email: '',
    phone: '',
    note: '',
  },
  savedAt: '2026-12-09T06:30:00Z',
  recordChangedSince: false,
  uploads: {
    license: {
      token: 'demo-license',
      name: '營業登記證明.pdf',
      size: 184_320,
      mime: 'application/pdf',
      expiresAt: '2027-01-08T06:30:00Z',
    },
  },
};

export function buildStepFormPage(example: StepExample): FormPage {
  const edit = example === 'form.steps.edit';
  const base = edit ? `${STEP_FORM_URL}/7` : STEP_FORM_URL;
  return {
    type: 'form',
    title: edit ? '修改合作申請' : '新增合作申請',
    description: edit ? undefined : '依序填完四個步驟；每一步按「下一步」時會先檢查這一步的欄位。',
    formId: 'partners',
    name: '合作申請',
    mode: edit ? 'edit' : 'create',
    ...(edit ? { record: { id: 7, label: '晨霧設計有限公司' } } : {}),
    presentation: 'page',
    size: 'md',
    listUrl: STEP_FORM_URL,
    uploadUrl: `${STEP_FORM_URL}/_brume/upload`,
    stepUrl: `${base}/_brume/step`,
    draftUrl: `${base}/_brume/draft`,
    draft: example === 'form.drafts' ? DEMO_DRAFT : null,
    values: edit ? RECORD : EMPTY,
    submit: edit
      ? { method: 'put', url: base, label: '儲存' }
      : { method: 'post', url: STEP_FORM_URL, label: '送出申請' },
    after: { options: ['list', 'create', 'edit'], default: 'list' },
    form: {
      layout: 'stacked',
      sections: 'steps',
      drafts: true,
      nodes: [
        {
          type: 'section',
          key: 'type',
          title: '申請類型',
          description: '選擇以個人或企業身分申請。',
          children: [
            {
              type: 'field',
              field: {
                type: 'radio',
                name: 'kind',
                label: '申請身分',
                required: true,
                orientation: 'horizontal',
                options: [
                  { value: 'person', label: '個人' },
                  { value: 'company', label: '企業' },
                ],
                rules: [{ rule: 'required', message: '請選擇申請身分。' }],
              },
            },
            {
              type: 'field',
              field: {
                type: 'text',
                name: 'name',
                label: '聯絡人',
                required: true,
                help: `填「${STEP_REJECTED_NAME}」可看到伺服器在這一步退回的錯誤。`,
                rules: [{ rule: 'required', message: '請填寫聯絡人。' }],
              },
            },
          ],
        },
        {
          type: 'section',
          key: 'company',
          title: '公司資料',
          description: '只有企業申請需要填寫。',
          showWhen: isCompany,
          children: [
            {
              type: 'field',
              field: {
                type: 'text',
                name: 'company_name',
                label: '公司名稱',
                required: true,
                showWhen: isCompany,
              },
            },
            {
              type: 'field',
              field: {
                type: 'text',
                name: 'tax_id',
                label: '統一編號',
                help: '8 位數字。',
                showWhen: isCompany,
              },
            },
            {
              type: 'field',
              field: {
                type: 'upload',
                name: 'license',
                label: '營業登記證明',
                kind: 'file',
                multiple: false,
                accept: ['application/pdf', 'image/png', 'image/jpeg'],
                maxSize: 5_000_000,
                showWhen: isCompany,
              },
            },
          ],
        },
        {
          type: 'section',
          key: 'contact',
          title: '聯絡方式',
          children: [
            {
              type: 'field',
              field: {
                type: 'email',
                name: 'email',
                label: '電子郵件',
                required: true,
                rules: [
                  { rule: 'required', message: '請填寫電子郵件。' },
                  { rule: 'email', message: '電子郵件格式不正確。' },
                ],
              },
            },
            { type: 'field', field: { type: 'tel', name: 'phone', label: '聯絡電話' } },
            {
              type: 'field',
              field: {
                type: 'password',
                name: 'password',
                label: '合作夥伴後台密碼',
                help: '密碼不會存進草稿。',
              },
            },
          ],
        },
        {
          type: 'section',
          key: 'confirm',
          title: '確認',
          children: [
            {
              type: 'field',
              field: { type: 'textarea', name: 'note', label: '備註', rows: 3 },
            },
          ],
        },
      ],
    },
  };
}

const STEP_FIELDS: Record<string, string[]> = {
  type: ['kind', 'name'],
  company: ['company_name', 'tax_id', 'license'],
  contact: ['email', 'phone', 'password'],
  confirm: ['note'],
};

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** What the server would say about every visible field (step checks keep only their own). */
function validate(values: Record<string, unknown>): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  if (values.kind !== 'person' && values.kind !== 'company') errors.kind = ['請選擇申請身分。'];
  if (!text(values.name)) errors.name = ['請填寫聯絡人。'];
  else if (text(values.name) === STEP_REJECTED_NAME) errors.name = ['這位聯絡人已經申請過了。'];
  if (values.kind === 'company') {
    if (!text(values.company_name)) errors.company_name = ['請填寫公司名稱。'];
    if (text(values.tax_id) && !/^\d{8}$/.test(text(values.tax_id)))
      errors.tax_id = ['統一編號是 8 位數字。'];
  }
  if (!text(values.email)) errors.email = ['請填寫電子郵件。'];
  return errors;
}

const LATENCY_MS = 200;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const pathOf = (url: string) => url.split(/[?#]/)[0] ?? '';
const invalid = (errors: Record<string, string[]>): HttpResponse => ({
  status: 422,
  data: { message: '資料有誤，請檢查標示的欄位。', errors },
});

let uploads = 0;

/** The fake server: step checks, drafts, uploads and the final submit, answered in memory. */
export function respondStepForm(req: HttpRequest): Promise<HttpResponse> | HttpResponse {
  const path = pathOf(req.url);
  if (path.endsWith('/_brume/upload') && req.method === 'post') {
    const file = req.body instanceof FormData ? req.body.get('file') : null;
    uploads += 1;
    const data: UploadTempResponse = {
      token: `demo-upload-${uploads}`,
      name: file instanceof File ? file.name : '檔案',
      size: file instanceof File ? file.size : 0,
      mime: file instanceof File ? file.type : 'application/octet-stream',
      expiresAt: '2027-01-08T06:30:00Z',
    };
    return wait(LATENCY_MS).then(() => ({ status: 200, data }));
  }
  return wait(LATENCY_MS).then((): HttpResponse => {
    if (path.endsWith('/_brume/step') && req.method === 'post') {
      const { values, step } = req.body as StepRequest;
      const fields = STEP_FIELDS[step];
      if (!fields || (step === 'company' && values.kind !== 'company'))
        return invalid({ step: ['找不到這個步驟。'] });
      const errors = Object.fromEntries(
        Object.entries(validate(values)).filter(([key]) => fields.includes(key)),
      );
      return Object.keys(errors).length ? invalid(errors) : { status: 204, data: null };
    }
    if (path.endsWith('/_brume/draft')) {
      if (req.method === 'delete') return { status: 204, data: null };
      const { values } = req.body as DraftSaveRequest;
      if (text(values.name) === DRAFT_FAILING_NAME)
        return { status: 500, data: { message: '伺服器發生錯誤。' } };
      return { status: 200, data: { savedAt: new Date().toISOString() } };
    }
    if ((path === STEP_FORM_URL && req.method === 'post') || req.method === 'put') {
      const { values } = req.body as { values: Record<string, unknown> };
      const errors = validate(values);
      if (text(values.email) === TAKEN_EMAIL) {
        errors.name = ['這位聯絡人剛被另一位同事登記了。'];
        errors.email = ['這個電子郵件剛被另一位同事使用了。'];
      }
      if (Object.keys(errors).length) return invalid(errors);
      return {
        status: 200,
        data: {
          id: 7,
          urls: {
            list: STEP_FORM_URL,
            create: `${STEP_FORM_URL}/create`,
            edit: `${STEP_FORM_URL}/7/edit`,
          },
          feedback: { toast: { type: 'success', message: '已送出合作申請。' } },
        },
      };
    }
    return { status: 404, data: { message: '找不到這個端點。' } };
  });
}
