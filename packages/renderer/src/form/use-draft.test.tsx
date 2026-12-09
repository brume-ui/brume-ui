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
  respond: (req: HttpRequest) => HttpResponse | undefined = () => undefined,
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
  });
});
