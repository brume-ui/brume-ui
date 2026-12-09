import type { Condition, FormDraft, FormPage } from '@brume-ui/brume-schema';

/** Test fixture: a three-step 合作申請 form; 公司資料 shows only for 企業. */
export const isCompany: Condition = {
  op: 'eq',
  field: { scope: 'root', path: 'kind' },
  value: 'company',
};

export function stepPage(
  overrides: Partial<FormPage> = {},
  options: { password?: boolean } = {},
): FormPage {
  const password = options.password ?? true;
  return {
    type: 'form',
    title: '新增合作申請',
    name: '合作申請',
    formId: 'partners',
    mode: 'create',
    presentation: 'page',
    size: 'md',
    listUrl: '/partners',
    uploadUrl: '/partners/_brume/upload',
    stepUrl: '/partners/_brume/step',
    draftUrl: '/partners/_brume/draft',
    draft: null,
    values: { kind: null, name: '', company_name: '', license: null, email: '', password: '' },
    submit: { method: 'post', url: '/partners', label: '送出' },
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
          children: [
            {
              type: 'field',
              field: {
                type: 'radio',
                name: 'kind',
                label: '申請身分',
                options: [
                  { value: 'person', label: '個人' },
                  { value: 'company', label: '企業' },
                ],
                rules: [{ rule: 'required', message: '請選擇申請身分' }],
              },
            },
            {
              type: 'field',
              field: {
                type: 'text',
                name: 'name',
                label: '聯絡人',
                rules: [{ rule: 'required', message: '請填寫聯絡人' }],
              },
            },
          ],
        },
        {
          type: 'section',
          key: 'company',
          title: '公司資料',
          showWhen: isCompany,
          children: [
            {
              type: 'field',
              field: {
                type: 'text',
                name: 'company_name',
                label: '公司名稱',
                showWhen: isCompany,
                rules: [{ rule: 'required', message: '請填寫公司名稱' }],
              },
            },
            {
              type: 'field',
              field: {
                type: 'upload',
                name: 'license',
                label: '營業登記',
                kind: 'file',
                multiple: false,
                accept: ['application/pdf'],
                maxSize: 1_000_000,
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
            { type: 'field', field: { type: 'email', name: 'email', label: '電子郵件' } },
            ...(password
              ? [
                  {
                    type: 'field' as const,
                    field: { type: 'password' as const, name: 'password', label: '登入密碼' },
                  },
                ]
              : []),
          ],
        },
      ],
    },
    ...overrides,
  };
}

export const savedDraft: FormDraft = {
  step: 'company',
  values: {
    kind: 'company',
    name: '林小姐',
    company_name: '晨霧設計',
    license: { token: 'tok-1' },
    email: '',
  },
  savedAt: '2026-12-09T06:30:00Z',
  recordChangedSince: false,
  uploads: {
    license: {
      token: 'tok-1',
      name: '營業登記.pdf',
      size: 2048,
      mime: 'application/pdf',
      expiresAt: '2027-01-08T06:30:00Z',
    },
  },
};
