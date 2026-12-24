import type { NavigationTarget } from '@brume-ui/brume-react';
import { router } from '@inertiajs/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInertiaAdapter } from './adapter';

afterEach(() => vi.restoreAllMocks());

describe('createInertiaAdapter', () => {
  it('visit forwards url and options to router.visit', () => {
    const visit = vi.spyOn(router, 'visit').mockImplementation(() => {});
    createInertiaAdapter().visit('/a', { preserveScroll: true });
    expect(visit).toHaveBeenCalledWith('/a', expect.objectContaining({ preserveScroll: true }));
  });

  it('visit reports when the request starts and finishes', () => {
    vi.spyOn(router, 'visit').mockImplementation((_url, options) => {
      options?.onStart?.({} as never);
      options?.onFinish?.({} as never);
    });
    const onStart = vi.fn();
    const onFinish = vi.fn();
    createInertiaAdapter().visit('/a', { onStart, onFinish });
    expect(onStart).toHaveBeenCalledExactlyOnceWith();
    expect(onFinish).toHaveBeenCalledExactlyOnceWith();
  });

  it('reload forwards only', () => {
    const reload = vi.spyOn(router, 'reload').mockImplementation(() => {});
    createInertiaAdapter().reload({ only: ['envelope'] });
    expect(reload).toHaveBeenCalledWith(expect.objectContaining({ only: ['envelope'] }));
  });

  it('submit uses the method and flattens array errors to strings', () => {
    const visit = vi.spyOn(router, 'visit').mockImplementation((_url, options) => {
      options?.onError?.({ name: ['名稱必填', '其他'], email: 'Email 格式錯誤' } as never);
      options?.onFinish?.({} as never);
    });
    const onError = vi.fn();
    const onFinish = vi.fn();
    createInertiaAdapter().submit('put', '/admin/users/1', { name: '' }, { onError, onFinish });
    expect(visit).toHaveBeenCalledWith(
      '/admin/users/1',
      expect.objectContaining({ method: 'put', data: { name: '' } }),
    );
    expect(onError).toHaveBeenCalledWith({ name: '名稱必填', email: 'Email 格式錯誤' });
    expect(onFinish).toHaveBeenCalledOnce();
  });

  it('replaceUrl is a client-side replace visit: no request, no history entry', () => {
    const replace = vi.spyOn(router, 'replace').mockImplementation(() => {});
    const visit = vi.spyOn(router, 'visit').mockImplementation(() => {});
    createInertiaAdapter().replaceUrl?.('/p?q=1#tabs=b');
    expect(replace).toHaveBeenCalledWith({
      url: '/p?q=1#tabs=b',
      preserveScroll: true,
      preserveState: true,
    });
    expect(visit).not.toHaveBeenCalled();
  });

  it('currentUrl returns path + search + hash', () => {
    window.history.replaceState(null, '', '/admin/users?page=2#top');
    expect(createInertiaAdapter().currentUrl()).toBe('/admin/users?page=2#top');
  });
});

/*
 * The server answers with its own canonical URL (Laravel: keys sorted, brackets and spaces
 * percent-encoded), and Inertia copies the request's hash onto it only when the two match byte for
 * byte. The adapter keeps the hash itself.
 */
describe('createInertiaAdapter keeps the URL hash', () => {
  type Page = { url: string };
  type Hook = (page: Page) => void;

  function visitHook(url: string): Hook {
    let hook: Hook | undefined;
    vi.spyOn(router, 'visit').mockImplementation(((
      _url: string,
      options: { onBeforeUpdate?: Hook },
    ) => {
      hook = options.onBeforeUpdate;
    }) as never);
    createInertiaAdapter().visit(url, { only: ['envelope'] });
    if (!hook) throw new Error('visit passed no onBeforeUpdate');
    return hook;
  }

  function land(hook: Hook, responseUrl: string): string {
    const page = { url: responseUrl };
    hook(page);
    return page.url;
  }

  it.each([
    ['reordered query', '/p?sort=amount&q=BR#tabs=second', '/p?q=BR&sort=amount'],
    ['encoded brackets', '/p?filter[status]=paid#tabs=second', '/p?filter%5Bstatus%5D=paid'],
    [
      'array filter keys',
      '/p?page=2&filter[status][]=paid&filter[status][]=new#tabs=second',
      '/p?filter%5Bstatus%5D%5B0%5D=paid&filter%5Bstatus%5D%5B1%5D=new&page=2',
    ],
    ['a search with a space', '/p?q=BR+2026#tabs=second', '/p?q=BR%202026'],
  ])('%s: the response URL keeps the hash', (_what, requested, response) => {
    window.history.replaceState(null, '', '/p#tabs=second');
    expect(land(visitHook(requested), response)).toBe(`${response}#tabs=second`);
  });

  it('a tab switched while the visit is in flight wins', () => {
    window.history.replaceState(null, '', '/p?q=BR#tabs=first');
    const hook = visitHook('/p?sort=amount&q=BR#tabs=first');
    window.history.replaceState(null, '', '/p?q=BR#tabs=second');
    expect(land(hook, '/p?q=BR&sort=amount')).toBe('/p?q=BR&sort=amount#tabs=second');
  });

  it('a visit to another page does not pick up a tab switched on this one', () => {
    window.history.replaceState(null, '', '/p');
    const hook = visitHook('/orders/5/edit');
    window.history.replaceState(null, '', '/p#tabs=second');
    expect(land(hook, '/orders/5/edit')).toBe('/orders/5/edit');
  });

  it('a hash the caller asked for wins over the address bar', () => {
    window.history.replaceState(null, '', '/p#tabs=first');
    expect(land(visitHook('/p?page=2#tabs=third'), '/p?page=2')).toBe('/p?page=2#tabs=third');
  });

  it('a redirect to another path is left alone', () => {
    window.history.replaceState(null, '', '/p#tabs=first');
    expect(land(visitHook('/p?sort=a#tabs=first'), '/login')).toBe('/login');
  });

  it('no hash anywhere stays no hash', () => {
    window.history.replaceState(null, '', '/p');
    expect(land(visitHook('/p?b=1&a=2'), '/p?a=2&b=1')).toBe('/p?a=2&b=1');
  });

  it('reload keeps the live hash', () => {
    window.history.replaceState(null, '', '/p?sort=a&q=x+y#tabs=first');
    let hook: Hook | undefined;
    vi.spyOn(router, 'reload').mockImplementation(((options: { onBeforeUpdate?: Hook }) => {
      hook = options.onBeforeUpdate;
    }) as never);
    createInertiaAdapter().reload({ only: ['envelope'] });
    if (!hook) throw new Error('reload passed no onBeforeUpdate');
    window.history.replaceState(null, '', '/p?sort=a&q=x+y#tabs=second');
    expect(land(hook, '/p?q=x%20y&sort=a')).toBe('/p?q=x%20y&sort=a#tabs=second');
  });
});

describe('createInertiaAdapter request', () => {
  it('delegates to fetchJson (fetch with CSRF-aware JSON headers)', async () => {
    const fetchMock = vi.fn(async () => new Response('{"ok":1}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const res = await createInertiaAdapter().request({
        method: 'patch',
        url: '/cell',
        body: { v: 1 },
      });
      expect(res).toEqual({ status: 200, data: { ok: 1 } });
      expect(fetchMock).toHaveBeenCalledWith(
        '/cell',
        expect.objectContaining({ method: 'PATCH', credentials: 'same-origin' }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('createInertiaAdapter guardNavigation', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'));

  type Before = (event: {
    detail: { visit: { method: string; url: URL; only: string[]; prefetch: boolean } };
    preventDefault(): void;
  }) => void;

  function setup(allow: (target: NavigationTarget) => boolean) {
    const off = vi.fn();
    let before: Before | undefined;
    const on = vi.spyOn(router, 'on').mockImplementation(((name: string, cb: Before) => {
      if (name === 'before') before = cb;
      return off;
    }) as never);
    const remove = vi.spyOn(window, 'removeEventListener');
    const unregister = createInertiaAdapter().guardNavigation(allow);
    const fire = (
      method: string,
      href: string,
      extra: { only?: string[]; prefetch?: boolean } = {},
    ) => {
      const event = {
        detail: {
          visit: {
            method,
            url: new URL(href, 'http://localhost'),
            only: [],
            prefetch: false,
            ...extra,
          },
        },
        preventDefault: vi.fn(),
      };
      before?.(event);
      return event;
    };
    return { on, off, remove, unregister, fire };
  }

  it('prevents a GET visit when the guard refuses, passing the path', () => {
    const allow = vi.fn(() => false);
    const { fire, unregister } = setup(allow);
    const event = fire('get', '/admin/users?page=2#top');
    expect(allow).toHaveBeenCalledWith({ url: '/admin/users?page=2#top' });
    expect(event.preventDefault).toHaveBeenCalledOnce();
    unregister();
  });

  it('lets a GET visit through when the guard allows it', () => {
    const { fire, unregister } = setup(() => true);
    expect(fire('get', '/a').preventDefault).not.toHaveBeenCalled();
    unregister();
  });

  it('never asks the guard about POST/PUT visits', () => {
    const allow = vi.fn(() => false);
    const { fire, unregister } = setup(allow);
    for (const method of ['post', 'put', 'patch', 'delete']) {
      expect(fire(method, '/save').preventDefault).not.toHaveBeenCalled();
    }
    expect(allow).not.toHaveBeenCalled();
    unregister();
  });

  it('does not guard same-page GETs, partial reloads or prefetches', () => {
    window.history.replaceState(null, '', '/admin/users?page=2');
    const allow = vi.fn(() => false);
    const { fire, unregister } = setup(allow);
    const events = [
      fire('get', '/admin/users?page=2'),
      fire('get', '/admin/users?page=2#top'),
      fire('get', '/admin/users?page=3', { only: ['rows'] }),
      fire('get', '/admin/other', { prefetch: true }),
    ];
    for (const event of events) expect(event.preventDefault).not.toHaveBeenCalled();
    expect(allow).not.toHaveBeenCalled();
    expect(fire('get', '/admin/users?page=3').preventDefault).toHaveBeenCalledOnce();
    expect(allow).toHaveBeenCalledWith({ url: '/admin/users?page=3' });
    unregister();
  });

  it('asks with { unload: true } on tab close', () => {
    const allow = vi.fn(() => false);
    const { unregister } = setup(allow);
    window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    expect(allow).toHaveBeenCalledWith({ unload: true });
    unregister();
  });

  it('blocks tab close while the guard refuses', () => {
    const { unregister } = setup(() => false);
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    unregister();
  });

  it('does not block tab close when allowed', () => {
    const { unregister } = setup(() => true);
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    unregister();
  });

  it('the unregister function removes both the router listener and beforeunload', () => {
    const { off, unregister } = setup(() => false);
    unregister();
    expect(off).toHaveBeenCalledOnce();
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});
