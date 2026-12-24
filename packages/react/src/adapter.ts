import type { HttpRequest, HttpResponse } from './http';

export interface VisitOptions {
  preserveScroll?: boolean;
  preserveState?: boolean;
  only?: string[];
  replace?: boolean;
  /**
   * The request went out, so nothing (an unsaved form) stopped the visit. An adapter that calls it
   * must call `onFinish` too; one that calls neither just shows no loading state.
   */
  onStart?(): void;
  /** The visit is over: loaded, failed or cancelled by another one. */
  onFinish?(): void;
}

export interface SubmitOptions {
  preserveScroll?: boolean;
  onSuccess?(): void;
  onError?(errors: Record<string, string>): void;
  onFinish?(): void;
}

export type NavigationTarget = { url: string } | { unload: true };

export interface BrumeAdapter {
  visit(url: string, options?: VisitOptions): void;
  reload(options?: { only?: string[] }): void;
  submit(
    method: 'post' | 'put' | 'patch' | 'delete',
    url: string,
    data: Record<string, unknown>,
    options?: SubmitOptions,
  ): void;
  currentUrl(): string;
  /**
   * Change the address (path, query and hash) without a request or a history entry. Optional: the
   * renderer falls back to `history.replaceState` when an adapter does not provide it.
   */
  replaceUrl?(url: string): void;
  /**
   * Registers a check called before the user leaves the page, with `{ url }` for a navigation (a
   * `visit`, including link clicks) and `{ unload: true }` when the tab is closing or reloading;
   * returning `false` cancels it (for an unload, the browser shows its own confirm). Only real page
   * changes are asked: a GET to the current page (same path and query, a hash-only change too, and
   * `reload`), a partial reload (`only`) and prefetches pass without calling `allow`, so a list's
   * refresh is never blocked by a dirty form. Non-GET requests (the form's own POST/PUT) are never
   * checked either. `allow` is read live, so a form that has just saved should start returning
   * `true` before it calls `visit` to leave. Returns the unregister function.
   */
  guardNavigation(allow: (target: NavigationTarget) => boolean): () => void;
  request<T = unknown>(req: HttpRequest): Promise<HttpResponse<T>>;
}
