import { router, usePage } from '@inertiajs/react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSeenFlashMemory } from './flash';
import { LoginPage } from './pages/login';
import { makeShared } from './test-fixtures';

vi.mock('@inertiajs/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@inertiajs/react')>()),
  usePage: vi.fn(),
  Head: () => null,
}));

beforeAll(() => {
  // Radix Checkbox measures itself with ResizeObserver, which jsdom lacks.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  sessionStorage.clear();
  resetSeenFlashMemory();
  window.history.replaceState(null, '', '/admin/login');
  vi.mocked(usePage).mockReturnValue({
    url: '/admin/login',
    props: { brume: makeShared({ auth: { user: null } }) },
  } as unknown as ReturnType<typeof usePage>);
});
afterEach(() => vi.restoreAllMocks());

describe('LoginPage', () => {
  it('renders app name, fields, remember and the 登入 button, plus status', () => {
    render(<LoginPage status="密碼已重設，請用新密碼登入。" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Brume Admin' })).toBeTruthy();
    expect(screen.getByLabelText(/^帳號/)).toBeTruthy();
    expect(screen.getByLabelText(/^密碼/)).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: '記住我' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '登入' })).toBeTruthy();
    expect(screen.getByText('密碼已重設，請用新密碼登入。')).toBeTruthy();
  });

  it('posts the form to the current path', async () => {
    const post = vi.spyOn(router, 'post').mockImplementation(() => {});
    render(<LoginPage />);
    await userEvent.type(screen.getByLabelText(/^帳號/), 'admin');
    await userEvent.type(screen.getByLabelText(/^密碼/), 'secret');
    await userEvent.click(screen.getByRole('checkbox', { name: '記住我' }));
    await userEvent.click(screen.getByRole('button', { name: '登入' }));
    expect(post).toHaveBeenCalledWith(
      '/admin/login',
      { username: 'admin', password: 'secret', remember: true },
      expect.anything(),
    );
  });

  it('marks and focuses the first invalid field when the server returns errors', async () => {
    vi.spyOn(router, 'post').mockImplementation((_url, _data, options) => {
      options?.onError?.({ password: '密碼錯誤', username: '帳號或密碼不正確，請再試一次。' });
      options?.onFinish?.({} as never);
    });
    render(<LoginPage />);
    await userEvent.click(screen.getByRole('button', { name: '登入' }));
    const username = screen.getByLabelText(/^帳號/);
    expect(username.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('帳號或密碼不正確，請再試一次。')).toBeTruthy();
    expect(document.activeElement).toBe(username);
  });

  it('focuses password when only the password has an error', async () => {
    vi.spyOn(router, 'post').mockImplementation((_url, _data, options) => {
      options?.onError?.({ password: '密碼至少 8 個字元，請重新輸入。' });
    });
    render(<LoginPage />);
    await userEvent.click(screen.getByRole('button', { name: '登入' }));
    expect(document.activeElement).toBe(screen.getByLabelText(/^密碼/));
  });

  it('toasts the flash message', () => {
    vi.mocked(usePage).mockReturnValue({
      url: '/admin/login',
      props: {
        brume: makeShared({
          auth: { user: null },
          flash: { id: 'out1', type: 'info', message: '你已登出。' },
        }),
      },
    } as unknown as ReturnType<typeof usePage>);
    render(<LoginPage />);
    expect(screen.getByText('你已登出。')).toBeTruthy();
  });

  it('uses the server login field for the first input but still posts username', async () => {
    const post = vi.spyOn(router, 'post').mockImplementation(() => {});
    render(<LoginPage loginField={{ label: 'Email', type: 'email', autocomplete: 'email' }} />);
    const input = screen.getByLabelText(/^Email/);
    expect(input.getAttribute('type')).toBe('email');
    expect(input.getAttribute('autocomplete')).toBe('email');
    expect(input.getAttribute('name')).toBe('username');
    expect(screen.queryByLabelText(/^帳號/)).toBeNull();
    await userEvent.type(input, 'a@b.tw');
    await userEvent.type(screen.getByLabelText(/^密碼/), 'secret');
    await userEvent.click(screen.getByRole('button', { name: '登入' }));
    expect(post).toHaveBeenCalledWith(
      '/admin/login',
      { username: 'a@b.tw', password: 'secret', remember: false },
      expect.anything(),
    );
  });

  it('keeps the default label and attributes without loginField', () => {
    render(<LoginPage />);
    const input = screen.getByLabelText(/^帳號/);
    expect(input.getAttribute('type')).toBe('text');
    expect(input.getAttribute('autocomplete')).toBe('username');
  });

  it('shows the app logo above the heading', () => {
    vi.mocked(usePage).mockReturnValue({
      url: '/admin/login',
      props: {
        brume: makeShared({
          auth: { user: null },
          app: { ...makeShared().app, logo: '/logo.png' },
        }),
      },
    } as unknown as ReturnType<typeof usePage>);
    render(<LoginPage />);
    const img = document.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/logo.png');
    // The h1 names the app, so the logo is decorative.
    expect(img.getAttribute('alt')).toBe('');
    expect(img.className).toContain('br:h-10');
    const h1 = screen.getByRole('heading', { level: 1, name: 'Brume Admin' });
    expect(img.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('drops a logo that fails to load and keeps only the h1 name', () => {
    vi.mocked(usePage).mockReturnValue({
      url: '/admin/login',
      props: {
        brume: makeShared({
          auth: { user: null },
          app: { ...makeShared().app, logo: '/missing.png' },
        }),
      },
    } as unknown as ReturnType<typeof usePage>);
    render(<LoginPage />);
    fireEvent.error(document.querySelector('img') as HTMLImageElement);
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getAllByText('Brume Admin')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Brume Admin' })).toBeTruthy();
  });

  it('shows no img without a logo', () => {
    render(<LoginPage />);
    expect(document.querySelector('img')).toBeNull();
  });
});
