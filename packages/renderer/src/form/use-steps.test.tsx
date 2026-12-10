import { type HttpRequest, type HttpResponse, toast } from '@brume-ui/brume-react';
import type { FormPage } from '@brume-ui/brume-schema';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithBrume } from '../test-utils';
import { FormPageView } from './form-page';
import { stepPage } from './step-fixture';

afterEach(() => vi.restoreAllMocks());

type Responder = (req: HttpRequest) => HttpResponse | undefined;

function setup(page: FormPage = stepPage(), respond: Responder = () => undefined) {
  const requests: HttpRequest[] = [];
  const view = renderWithBrume(<FormPageView page={page} />, {
    respond: (req) => {
      requests.push(req);
      const answer = respond(req);
      if (answer) return answer;
      if (req.url.endsWith('/_brume/step')) return { status: 204, data: null };
      if (req.url.endsWith('/_brume/draft'))
        return req.method === 'delete'
          ? { status: 204, data: null }
          : { status: 200, data: { savedAt: '2026-12-10T03:00:00Z' } };
      return { status: 200, data: { id: 9, urls: { list: '/partners' } } };
    },
  });
  return { ...view, requests };
}

/** The stepper's wide list (the compact list stays closed). */
const stepper = () =>
  [...document.querySelectorAll('ol')].find((ol) =>
    ol.querySelector('li[data-state]'),
  ) as HTMLElement;
const current = () => stepper().querySelector('[aria-current="step"]')?.textContent ?? '';
const stepItem = (title: string) =>
  [...stepper().querySelectorAll('li')].find((li) => li.textContent?.includes(title));
const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const pick = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
const next = () => fireEvent.click(screen.getByRole('button', { name: '下一步' }));
const back = () => fireEvent.click(screen.getByRole('button', { name: '上一步' }));

async function finishFirstStep(kind: '個人' | '企業' = '個人') {
  pick(kind);
  fireEvent.change(input('聯絡人'), { target: { value: '林小姐' } });
  next();
  await waitFor(() => expect(current()).not.toContain('申請類型'));
}

describe('step forms, create mode', () => {
  it('shows only the current step, and the stepper cannot jump forward', () => {
    setup();
    expect(current()).toContain('申請類型');
    // The conditional step is not in the stepper until 企業 is picked.
    expect(stepItem('公司資料')).toBeUndefined();
    const upcoming = stepItem('聯絡方式') as HTMLElement;
    expect(upcoming.querySelector('button')).toBeNull();
    expect(upcoming.querySelector('[aria-disabled="true"]')).toBeTruthy();
    expect(input('電子郵件').closest('[hidden]')).toBeTruthy();
    expect(input('聯絡人').closest('[hidden]')).toBeNull();
    expect(screen.queryByRole('button', { name: '上一步' })).toBeNull();
    expect(screen.queryByRole('button', { name: '送出' })).toBeNull();
  });

  it('runs the client rules of the current step only, without a request', async () => {
    const { requests } = setup();
    next();
    expect(await screen.findByText('請選擇申請身分')).toBeTruthy();
    expect(current()).toContain('申請類型');
    expect(requests).toHaveLength(0);
  });

  it('stays on the step and shows the server error after a 422', async () => {
    const { requests } = setup(stepPage(), (req) =>
      req.url.endsWith('/_brume/step')
        ? { status: 422, data: { message: '資料有誤', errors: { name: ['這位聯絡人已申請過'] } } }
        : undefined,
    );
    pick('個人');
    fireEvent.change(input('聯絡人'), { target: { value: '林小姐' } });
    next();
    expect(await screen.findByText('這位聯絡人已申請過')).toBeTruthy();
    expect(current()).toContain('申請類型');
    expect(requests[0]?.method).toBe('post');
    expect(requests[0]?.body).toMatchObject({
      step: 'type',
      values: { kind: 'person', name: '林小姐' },
    });
    // No autosave after a failed step.
    expect(requests.some((req) => req.url.endsWith('/_brume/draft'))).toBe(false);
  });

  it('focuses the errored field of the step after a 422, once the controls are enabled again', async () => {
    // jsdom focuses anything; a browser ignores focus() inside <fieldset disabled> or [inert].
    const focus = HTMLElement.prototype.focus;
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (
      this: HTMLElement,
      options?: FocusOptions,
    ) {
      if (this.closest('fieldset[disabled], [inert]')) return;
      focus.call(this, options);
    });
    setup(stepPage(), (req) =>
      req.url.endsWith('/_brume/step')
        ? { status: 422, data: { message: '資料有誤', errors: { name: ['這位聯絡人已申請過'] } } }
        : undefined,
    );
    pick('個人');
    fireEvent.change(input('聯絡人'), { target: { value: '林小姐' } });
    screen.getByRole('button', { name: '下一步' }).focus();
    next();
    expect(await screen.findByText('這位聯絡人已申請過')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(input('聯絡人')));
  });

  it('advances after a 204, autosaves, and moves focus to the step heading', async () => {
    const success = vi.spyOn(toast, 'success');
    const { requests } = setup();
    await finishFirstStep('個人');
    expect(current()).toContain('聯絡方式');
    expect(stepItem('申請類型')?.getAttribute('data-state')).toBe('done');
    await waitFor(() =>
      expect(requests.find((req) => req.method === 'put')?.body).toMatchObject({
        step: 'contact',
        values: { kind: 'person', name: '林小姐' },
      }),
    );
    expect(requests.find((req) => req.method === 'put')?.url).toBe('/partners/_brume/draft');
    await waitFor(() => expect(success).toHaveBeenCalledWith('草稿已儲存'));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: '聯絡方式' }));
  });

  it('never autosaves without drafts', async () => {
    const page = stepPage();
    const { requests } = setup({
      ...page,
      draftUrl: undefined,
      form: { ...page.form, drafts: false },
    });
    await finishFirstStep('個人');
    expect(requests.some((req) => req.method === 'put')).toBe(false);
    expect(screen.queryByRole('button', { name: '存草稿' })).toBeNull();
  });

  it('goes back keeping the values, and jumps back with the stepper without autosaving', async () => {
    const { requests } = setup();
    await finishFirstStep('個人');
    fireEvent.change(input('電子郵件'), { target: { value: 'lin@example.test' } });
    back();
    expect(current()).toContain('申請類型');
    expect(input('聯絡人').value).toBe('林小姐');
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: '申請類型' }));
    // Forward again only through 下一步.
    expect(stepItem('聯絡方式')?.querySelector('button')).toBeNull();
    await finishFirstStep('個人');
    expect(input('電子郵件').value).toBe('lin@example.test');
    const puts = requests.filter((req) => req.method === 'put').length;
    fireEvent.click(within(stepItem('申請類型') as HTMLElement).getByRole('button'));
    expect(current()).toContain('申請類型');
    expect(requests.filter((req) => req.method === 'put')).toHaveLength(puts);
  });

  it('shows the submit buttons and the after options on the last step only', async () => {
    setup();
    await finishFirstStep('個人');
    expect(screen.queryByRole('button', { name: '下一步' })).toBeNull();
    expect(screen.getByRole('button', { name: '送出' })).toBeTruthy();
    expect(screen.getByLabelText('儲存後')).toBeTruthy();
    expect(screen.getByRole('button', { name: '上一步' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '存草稿' })).toBeTruthy();
  });

  it('removes a conditional step whose condition flips, and never sends its values (Review Focus 1)', async () => {
    const { requests } = setup();
    await finishFirstStep('企業');
    expect(current()).toContain('公司資料');
    fireEvent.change(input('公司名稱'), { target: { value: '晨霧設計' } });
    back();
    pick('個人');
    expect(stepItem('公司資料')).toBeUndefined();
    next();
    await waitFor(() => expect(current()).toContain('聯絡方式'));
    fireEvent.change(input('電子郵件'), { target: { value: 'lin@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: '送出' }));
    await waitFor(() =>
      expect(requests.some((req) => req.url === '/partners' && req.method === 'post')).toBe(true),
    );
    const submit = requests.find((req) => req.url === '/partners')?.body as {
      values: Record<string, unknown>;
    };
    expect(submit.values).toMatchObject({ kind: 'person', name: '林小姐' });
    expect(submit.values).not.toHaveProperty('company_name');
    expect(submit.values).not.toHaveProperty('license');
    // The step request for 申請類型 after the flip did not carry the company values either.
    const lastStep = requests.filter((req) => req.url.endsWith('/_brume/step')).at(-1)?.body as {
      values: Record<string, unknown>;
    };
    expect(lastStep.values).not.toHaveProperty('company_name');
  });

  it('jumps to the first errored step after a final 422 and marks every errored step (Review Focus 5)', async () => {
    setup(stepPage(), (req) =>
      req.url === '/partners'
        ? {
            status: 422,
            data: {
              message: '資料有誤',
              errors: { name: ['這位聯絡人已申請過'], email: ['這個電子郵件已被使用'] },
            },
          }
        : undefined,
    );
    await finishFirstStep('企業');
    fireEvent.change(input('公司名稱'), { target: { value: '晨霧設計' } });
    next();
    await waitFor(() => expect(current()).toContain('聯絡方式'));
    fireEvent.change(input('電子郵件'), { target: { value: 'lin@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: '送出' }));
    await waitFor(() => expect(current()).toContain('申請類型'));
    expect(stepItem('申請類型')?.getAttribute('data-error')).toBe('true');
    expect(stepItem('聯絡方式')?.getAttribute('data-error')).toBe('true');
    expect(stepItem('公司資料')?.getAttribute('data-error')).toBeNull();
    expect(document.activeElement).toBe(input('聯絡人'));
    expect(input('聯絡人').value).toBe('林小姐');
    expect(input('公司名稱').value).toBe('晨霧設計');
    expect(input('電子郵件').value).toBe('lin@example.test');
  });
});

describe('step forms, a stale server error never blocks the next round-trip', () => {
  it('sends the step check again after fixing another field than the errored one', async () => {
    let reject = true;
    const { requests } = setup(stepPage(), (req) =>
      req.url.endsWith('/_brume/step') && reject
        ? { status: 422, data: { message: '資料有誤', errors: { kind: ['身分與聯絡人不符'] } } }
        : undefined,
    );
    pick('個人');
    fireEvent.change(input('聯絡人'), { target: { value: '林小姐' } });
    next();
    expect(await screen.findByText('身分與聯絡人不符')).toBeTruthy();
    reject = false;
    // Fix the other field only; the error on 申請身分 stays shown until the server answers.
    fireEvent.change(input('聯絡人'), { target: { value: '林先生' } });
    expect(screen.getByText('身分與聯絡人不符')).toBeTruthy();
    next();
    await waitFor(() => expect(current()).toContain('聯絡方式'));
    const checks = requests.filter((req) => req.url.endsWith('/_brume/step'));
    expect(checks).toHaveLength(2);
    expect(checks[1]?.body).toMatchObject({ step: 'type', values: { name: '林先生' } });
  });

  it('sends the final submit after fixing another field than the errored one', async () => {
    let reject = true;
    const { requests } = setup(stepPage(), (req) =>
      req.url === '/partners' && reject
        ? { status: 422, data: { message: '資料有誤', errors: { email: ['密碼與電子郵件不符'] } } }
        : undefined,
    );
    await finishFirstStep('個人');
    fireEvent.change(input('電子郵件'), { target: { value: 'lin@example.test' } });
    fireEvent.change(input('登入密碼'), { target: { value: 'secret1' } });
    fireEvent.click(screen.getByRole('button', { name: '送出' }));
    expect(await screen.findByText('密碼與電子郵件不符')).toBeTruthy();
    reject = false;
    fireEvent.change(input('登入密碼'), { target: { value: 'secret2' } });
    fireEvent.click(screen.getByRole('button', { name: '送出' }));
    await waitFor(() =>
      expect(
        requests.filter((req) => req.url === '/partners' && req.method === 'post'),
      ).toHaveLength(2),
    );
  });
});

describe('step forms, a failed check never moves the user', () => {
  it('stays on step 2 after a 500, with a stale server error on step 3', async () => {
    const error = vi.spyOn(toast, 'error');
    let failCompany = false;
    setup(stepPage(), (req) => {
      if (req.url === '/partners')
        return {
          status: 422,
          data: {
            message: '資料有誤',
            errors: { name: ['這位聯絡人已申請過'], email: ['這個電子郵件已被使用'] },
          },
        };
      if (failCompany && (req.body as { step?: string }).step === 'company')
        return { status: 500, data: { message: '伺服器發生錯誤。' } };
      return undefined;
    });
    await finishFirstStep('企業');
    fireEvent.change(input('公司名稱'), { target: { value: '晨霧設計' } });
    next();
    await waitFor(() => expect(current()).toContain('聯絡方式'));
    fireEvent.change(input('電子郵件'), { target: { value: 'lin@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: '送出' }));
    await waitFor(() => expect(current()).toContain('申請類型'));
    // Fix step 1 and pass it; step 3's email error is still there.
    fireEvent.change(input('聯絡人'), { target: { value: '林先生' } });
    next();
    await waitFor(() => expect(current()).toContain('公司資料'));
    expect(stepItem('聯絡方式')?.getAttribute('data-error')).toBe('true');
    failCompany = true;
    next();
    await waitFor(() => expect(error).toHaveBeenCalled());
    expect(current()).toContain('公司資料');
    expect(screen.queryByRole('button', { name: '送出' })).toBeNull();
    expect(document.activeElement).not.toBe(input('電子郵件'));
  });
});

describe('step forms, edit mode', () => {
  const editPage = () =>
    stepPage({
      mode: 'edit',
      title: '修改合作申請',
      record: { id: 3 },
      values: {
        kind: 'company',
        name: '林小姐',
        company_name: '晨霧設計',
        license: null,
        email: 'lin@example.test',
        password: '',
      },
      submit: { method: 'put', url: '/partners/3', label: '儲存' },
      stepUrl: '/partners/3/_brume/step',
      draftUrl: '/partners/3/_brume/draft',
    });

  it('offers the submit button on every step and lets the stepper jump anywhere', async () => {
    const { requests } = setup(editPage());
    expect(screen.getByRole('button', { name: '儲存' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '下一步' })).toBeTruthy();
    expect(stepper().querySelectorAll('button')).toHaveLength(3);
    fireEvent.click(within(stepItem('聯絡方式') as HTMLElement).getByRole('button'));
    expect(current()).toContain('聯絡方式');
    expect(screen.getByRole('button', { name: '儲存' })).toBeTruthy();
    expect(requests).toHaveLength(0);
    act(() => {
      fireEvent.click(within(stepItem('公司資料') as HTMLElement).getByRole('button'));
    });
    expect(current()).toContain('公司資料');
    fireEvent.click(screen.getByRole('button', { name: '儲存' }));
    await waitFor(() => expect(requests.some((req) => req.url === '/partners/3')).toBe(true));
    expect(requests.find((req) => req.url === '/partners/3')?.method).toBe('put');
  });

  it('a client-rule failure on step 2 stays there, despite a stale server error on step 1', async () => {
    setup(editPage(), (req) =>
      req.url === '/partners/3'
        ? { status: 422, data: { message: '資料有誤', errors: { name: ['這位聯絡人已申請過'] } } }
        : undefined,
    );
    fireEvent.click(within(stepItem('公司資料') as HTMLElement).getByRole('button'));
    fireEvent.click(screen.getByRole('button', { name: '儲存' }));
    await waitFor(() => expect(current()).toContain('申請類型'));
    fireEvent.click(within(stepItem('公司資料') as HTMLElement).getByRole('button'));
    fireEvent.change(input('公司名稱'), { target: { value: '' } });
    next();
    expect(await screen.findByText('請填寫公司名稱')).toBeTruthy();
    expect(current()).toContain('公司資料');
    expect(document.activeElement).toBe(input('公司名稱'));
  });
});

describe('step forms, a client-rule failure focuses the field that blocked', () => {
  it('下一步 focuses the failed field, not an earlier stale server error in the step', async () => {
    let reject = true;
    setup(stepPage(), (req) =>
      req.url.endsWith('/_brume/step') && reject
        ? { status: 422, data: { message: '資料有誤', errors: { kind: ['身分與聯絡人不符'] } } }
        : undefined,
    );
    pick('個人');
    fireEvent.change(input('聯絡人'), { target: { value: '林小姐' } });
    next();
    expect(await screen.findByText('身分與聯絡人不符')).toBeTruthy();
    reject = false;
    fireEvent.change(input('聯絡人'), { target: { value: '' } });
    screen.getByRole('button', { name: '下一步' }).focus();
    next();
    expect(await screen.findByText('請填寫聯絡人')).toBeTruthy();
    expect(document.activeElement).toBe(input('聯絡人'));
  });

  it('the submit focuses the failed field on its step, not a stale server error on an earlier step', async () => {
    const { requests } = setup(
      stepPage({
        mode: 'edit',
        title: '修改合作申請',
        record: { id: 3 },
        values: {
          kind: 'company',
          name: '林小姐',
          company_name: '晨霧設計',
          license: null,
          email: 'lin@example.test',
          password: '',
        },
        submit: { method: 'put', url: '/partners/3', label: '儲存' },
        stepUrl: '/partners/3/_brume/step',
        draftUrl: '/partners/3/_brume/draft',
      }),
      (req) =>
        req.url === '/partners/3'
          ? { status: 422, data: { message: '資料有誤', errors: { name: ['這位聯絡人已申請過'] } } }
          : undefined,
    );
    fireEvent.click(screen.getByRole('button', { name: '儲存' }));
    await waitFor(() => expect(document.activeElement).toBe(input('聯絡人')));
    fireEvent.click(within(stepItem('公司資料') as HTMLElement).getByRole('button'));
    fireEvent.change(input('公司名稱'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '儲存' }));
    expect(await screen.findByText('請填寫公司名稱')).toBeTruthy();
    expect(current()).toContain('公司資料');
    expect(document.activeElement).toBe(input('公司名稱'));
    expect(requests.filter((req) => req.url === '/partners/3')).toHaveLength(1);
  });
});
