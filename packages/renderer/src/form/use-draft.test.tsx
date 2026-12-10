import { ConfirmHost, type HttpRequest, type HttpResponse, toast } from '@brume-ui/brume-react';
import type { FormPage } from '@brume-ui/brume-schema';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithBrume } from '../test-utils';
import { FormPageView } from './form-page';
import { savedDraft, stepPage } from './step-fixture';

afterEach(() => vi.restoreAllMocks());

function setup(
  page: FormPage,
  respond: (req: HttpRequest) => HttpResponse | Promise<HttpResponse> | undefined = () => undefined,
) {
  const requests: HttpRequest[] = [];
  const view = renderWithBrume(
    <>
      <ConfirmHost />
      <FormPageView page={page} />
    </>,
    {
      respond: (req) => {
        requests.push(req);
        const answer = respond(req);
        if (answer) return answer;
        if (req.url.endsWith('/_brume/draft'))
          return req.method === 'delete'
            ? { status: 204, data: null }
            : { status: 200, data: { savedAt: '2026-12-10T03:00:00Z' } };
        return { status: 204, data: null };
      },
    },
  );
  return { ...view, requests };
}

const stepper = () =>
  [...document.querySelectorAll('ol')].find((ol) =>
    ol.querySelector('li[data-state]'),
  ) as HTMLElement;
const current = () => stepper().querySelector('[aria-current="step"]')?.textContent ?? '';
const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const banner = () => screen.queryByText(/存了一份草稿/);

describe('drafts', () => {
  it('shows no banner without a draft', () => {
    setup(stepPage());
    expect(banner()).toBeNull();
    expect(screen.queryByRole('button', { name: '繼續填寫' })).toBeNull();
  });

  it('shows the banner with the saved time and the password note', () => {
    setup(stepPage({ draft: savedDraft }));
    expect(banner()?.textContent).toMatch(/^你在 \d{2}\/\d{2}\s\d{2}:\d{2} 存了一份草稿$/u);
    expect(screen.getByText('密碼欄位不會存進草稿，請重新輸入。')).toBeTruthy();
    expect(screen.queryByText(/這筆資料在你存草稿之後被修改過/)).toBeNull();
  });

  it('shows the password note only when the form has a password field', () => {
    setup(stepPage({ draft: savedDraft }, { password: false }));
    expect(banner()).toBeTruthy();
    expect(screen.queryByText('密碼欄位不會存進草稿，請重新輸入。')).toBeNull();
  });

  it('warns when the record changed since the draft', () => {
    setup(stepPage({ mode: 'edit', draft: { ...savedDraft, recordChangedSince: true } }));
    expect(
      screen.getByText('這筆資料在你存草稿之後被修改過，送出時草稿的內容會蓋過那些修改。'),
    ).toBeTruthy();
  });

  it('繼續填寫 restores the values, the step and the uploaded file name', async () => {
    setup(stepPage({ draft: savedDraft }));
    fireEvent.click(screen.getByRole('button', { name: '繼續填寫' }));
    await waitFor(() => expect(current()).toContain('公司資料'));
    expect(banner()).toBeNull();
    expect(input('聯絡人').value).toBe('林小姐');
    expect(input('公司名稱').value).toBe('晨霧設計');
    expect(screen.getByText('營業登記.pdf')).toBeTruthy();
    expect(screen.queryByText('tok-1')).toBeNull();
    // Earlier steps are reachable after a resume in create mode.
    expect(stepper().querySelector('li[data-state="done"] button')?.textContent).toContain(
      '申請類型',
    );
  });

  it('捨棄草稿 sends DELETE and hides the banner', async () => {
    const { requests } = setup(stepPage({ draft: savedDraft }));
    fireEvent.click(screen.getByRole('button', { name: '捨棄草稿' }));
    await waitFor(() => expect(banner()).toBeNull());
    expect(requests).toEqual([
      expect.objectContaining({ method: 'delete', url: '/partners/_brume/draft' }),
    ]);
    expect(input('聯絡人').value).toBe('');
  });

  it('keeps the banner when the discard fails', async () => {
    const error = vi.spyOn(toast, 'error');
    setup(stepPage({ draft: savedDraft }), () => ({ status: 500, data: {} }));
    fireEvent.click(screen.getByRole('button', { name: '捨棄草稿' }));
    await waitFor(() => expect(error).toHaveBeenCalled());
    expect(banner()).toBeTruthy();
  });

  it('存草稿 failure shows the failure toast and keeps the values', async () => {
    const error = vi.spyOn(toast, 'error');
    const { requests } = setup(stepPage(), () => ({ status: 500, data: {} }));
    fireEvent.change(input('聯絡人'), { target: { value: '林小姐' } });
    fireEvent.click(screen.getByRole('button', { name: '存草稿' }));
    await waitFor(() => expect(error).toHaveBeenCalledWith('草稿儲存失敗，畫面上的資料仍保留'));
    expect(requests[0]).toMatchObject({
      method: 'put',
      url: '/partners/_brume/draft',
      body: { step: 'type', values: expect.objectContaining({ name: '林小姐' }) },
    });
    expect(input('聯絡人').value).toBe('林小姐');
  });

  it('存草稿 shows the reason the server gives for a 422', async () => {
    const error = vi.spyOn(toast, 'error');
    setup(stepPage(), () => ({
      status: 422,
      data: { message: '資料有誤', errors: { values: ['草稿太大（超過 1 MB），無法儲存。'] } },
    }));
    fireEvent.click(screen.getByRole('button', { name: '存草稿' }));
    await waitFor(() => expect(error).toHaveBeenCalledWith('草稿太大（超過 1 MB），無法儲存。'));
  });

  it('after a save, leaving does not prompt until the next edit', async () => {
    const success = vi.spyOn(toast, 'success');
    const { adapter } = setup(stepPage());
    fireEvent.change(input('聯絡人'), { target: { value: '林小姐' } });
    fireEvent.click(screen.getByRole('button', { name: '存草稿' }));
    await waitFor(() => expect(success).toHaveBeenCalledWith('草稿已儲存'));
    act(() => adapter.visit('/elsewhere'));
    await waitFor(() => expect(adapter.currentUrl()).toBe('/elsewhere'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('after a save, the next edit makes leaving prompt again', async () => {
    const success = vi.spyOn(toast, 'success');
    const { adapter } = setup(stepPage());
    fireEvent.change(input('聯絡人'), { target: { value: '林小姐' } });
    fireEvent.click(screen.getByRole('button', { name: '存草稿' }));
    await waitFor(() => expect(success).toHaveBeenCalledWith('草稿已儲存'));
    fireEvent.change(input('聯絡人'), { target: { value: '林先生' } });
    act(() => adapter.visit('/elsewhere'));
    expect(await screen.findByRole('alertdialog')).toBeTruthy();
    // The confirm queue outlives the test: answer it so the next test starts without a dialog.
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });
});

describe('a pending draft is never overwritten silently', () => {
  const puts = (requests: HttpRequest[]) => requests.filter((req) => req.method === 'put');
  const pick = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
  const next = () => fireEvent.click(screen.getByRole('button', { name: '下一步' }));
  const saveDraft = () => fireEvent.click(screen.getByRole('button', { name: '存草稿' }));

  it('下一步 does not autosave while the resume banner is up', async () => {
    const { requests } = setup(stepPage({ draft: savedDraft }));
    pick('個人');
    fireEvent.change(input('聯絡人'), { target: { value: '王先生' } });
    next();
    await waitFor(() => expect(current()).toContain('聯絡方式'));
    expect(requests.some((req) => req.url.endsWith('/_brume/step'))).toBe(true);
    expect(puts(requests)).toEqual([]);
    expect(banner()).toBeTruthy();
  });

  it('存草稿 asks before replacing it; 取消 saves nothing and keeps the banner', async () => {
    const { requests } = setup(stepPage({ draft: savedDraft }));
    fireEvent.change(input('聯絡人'), { target: { value: '王先生' } });
    saveDraft();
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('取代先前的草稿？');
    expect(dialog.textContent).toMatch(
      /你在 \d{2}\/\d{2}\s\d{2}:\d{2} 存的草稿會被目前的內容取代。/u,
    );
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(puts(requests)).toEqual([]);
    expect(banner()).toBeTruthy();
    expect(input('聯絡人').value).toBe('王先生');
  });

  it('存草稿 replaces it after 取代草稿, and the banner goes away', async () => {
    const success = vi.spyOn(toast, 'success');
    const { requests } = setup(stepPage({ draft: savedDraft }));
    fireEvent.change(input('聯絡人'), { target: { value: '王先生' } });
    saveDraft();
    fireEvent.click(await screen.findByRole('button', { name: '取代草稿' }));
    await waitFor(() => expect(success).toHaveBeenCalledWith('草稿已儲存'));
    expect(puts(requests)).toEqual([
      expect.objectContaining({
        url: '/partners/_brume/draft',
        body: { step: 'type', values: expect.objectContaining({ name: '王先生' }) },
      }),
    ]);
    expect(banner()).toBeNull();
  });
});

describe('autosave only saves something new', () => {
  const puts = (requests: HttpRequest[]) => requests.filter((req) => req.method === 'put');
  const next = () => fireEvent.click(screen.getByRole('button', { name: '下一步' }));
  const back = () => fireEvent.click(screen.getByRole('button', { name: '上一步' }));

  it('edit mode: 下一步 without changes sends no draft', async () => {
    const { requests } = setup(
      stepPage({
        mode: 'edit',
        title: '修改合作申請',
        record: { id: 3 },
        values: {
          kind: 'person',
          name: '林小姐',
          company_name: '',
          license: null,
          email: 'lin@example.test',
          password: '',
        },
        submit: { method: 'put', url: '/partners/3', label: '儲存' },
        stepUrl: '/partners/3/_brume/step',
        draftUrl: '/partners/3/_brume/draft',
      }),
    );
    next();
    await waitFor(() => expect(current()).toContain('聯絡方式'));
    expect(requests.some((req) => req.url === '/partners/3/_brume/step')).toBe(true);
    expect(puts(requests)).toEqual([]);
  });

  it('create mode: 下一步 again without an edit since the last save sends no second draft', async () => {
    const success = vi.spyOn(toast, 'success');
    const { requests } = setup(stepPage());
    fireEvent.click(screen.getByRole('radio', { name: '個人' }));
    fireEvent.change(input('聯絡人'), { target: { value: '林小姐' } });
    next();
    await waitFor(() => expect(success).toHaveBeenCalledWith('草稿已儲存'));
    expect(puts(requests)).toHaveLength(1);
    back();
    await waitFor(() => expect(current()).toContain('申請類型'));
    next();
    await waitFor(() => expect(current()).toContain('聯絡方式'));
    expect(requests.filter((req) => req.url.endsWith('/_brume/step'))).toHaveLength(2);
    expect(puts(requests)).toHaveLength(1);
  });
});

describe('存草稿 is never dropped silently', () => {
  it('is disabled while a discard is in flight', async () => {
    let finish!: (res: HttpResponse) => void;
    setup(stepPage({ draft: savedDraft }), (req) =>
      req.method === 'delete'
        ? new Promise<HttpResponse>((resolve) => {
            finish = resolve;
          })
        : undefined,
    );
    const button = () => screen.getByRole('button', { name: '存草稿' }) as HTMLButtonElement;
    expect(button().disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '捨棄草稿' }));
    await waitFor(() => expect(button().disabled).toBe(true));
    await act(async () => finish({ status: 204, data: null }));
    await waitFor(() => expect(banner()).toBeNull());
    expect(button().disabled).toBe(false);
  });

  it('refuses while an upload is still in progress, the same way 下一步 does', async () => {
    const info = vi.spyOn(toast, 'info');
    const { requests, container } = setup(stepPage(), (req) =>
      req.url === '/partners/_brume/upload' ? new Promise<HttpResponse>(() => {}) : undefined,
    );
    fireEvent.click(screen.getByRole('radio', { name: '企業' }));
    fireEvent.change(input('聯絡人'), { target: { value: '林小姐' } });
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    await waitFor(() => expect(current()).toContain('公司資料'));
    await waitFor(() => expect(requests.filter((req) => req.method === 'put')).toHaveLength(1));
    await waitFor(() =>
      expect((screen.getByRole('button', { name: '存草稿' }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
    fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, {
      target: { files: [new File(['x'], '營業登記.pdf', { type: 'application/pdf' })] },
    });
    await waitFor(() =>
      expect(requests.some((req) => req.url === '/partners/_brume/upload')).toBe(true),
    );
    fireEvent.click(screen.getByRole('button', { name: '存草稿' }));
    expect(info).toHaveBeenCalledWith('檔案還在上傳，完成後才能儲存。');
    expect(requests.filter((req) => req.method === 'put')).toHaveLength(1);
  });
});
