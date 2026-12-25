import {
  type BrumeAdapter,
  type ConfirmOptions,
  failureMessage,
  formatCell,
  type HttpResponse,
  toast,
  useBrume,
  useConfirm,
} from '@brume-ui/brume-react';
import type {
  ActionDef,
  ActionRequest,
  ActionResponse,
  ErrorResponse,
  GridRow,
} from '@brume-ui/brume-schema';
import { useCallback, useMemo } from 'react';
import { useGrid } from '../grid-context';
import { useGridNavigation } from '../use-grid-navigation';
import { applyFeedback } from './feedback';
import { rowLabel } from './row-label';

type Translate = ReturnType<typeof useBrume>['t'];

export interface RunActionDeps {
  adapter: BrumeAdapter;
  t: Translate;
  confirm(opts: ConfirmOptions): Promise<boolean>;
  refresh(): void;
  /** `page.endpoints.action`, with its `{action}` placeholder. */
  endpoint: string;
  /** Opens the action's form; `opener` gets focus back when it closes. */
  runFormAction?(
    def: ActionDef,
    request: ActionRequest,
    opener?: HTMLElement | null,
  ): Promise<boolean>;
  /**
   * Called once the request is about to go out (after any confirmation). Returning false stops
   * it (the same run is already in flight).
   */
  onRequest?(): boolean | undefined;
}

/**
 * Fills a confirm text's placeholders in one pass, so text that comes from a row is never
 * expanded again:
 * - `{count}`: the number of rows the action runs on.
 * - `{label}`: the row's name (`rowLabel`); given only when the action runs on one row.
 * - `{row.<key>}`: that row's `<key>` cell text (`formatCell`); given only for one row.
 * A placeholder without its value (an unknown key, a row placeholder outside a single row) stays
 * literal, so a typo shows on the page.
 */
export function fillConfirmText(
  text: string,
  ctx: { count: number; label?: string; row?: GridRow },
): string {
  return text.replace(
    /\{(count|label|row\.([^{}]+))\}/g,
    (match, name: string, key: string | undefined) => {
      if (name === 'count') return String(ctx.count);
      if (name === 'label') return ctx.label ?? match;
      if (key !== undefined && ctx.row && Object.hasOwn(ctx.row, key))
        return formatCell(ctx.row[key]);
      return match;
    },
  );
}

/**
 * Asks for confirmation when the action has one (cancelling aborts), then opens the action's form
 * when it has one (the form posts the request) or else posts the request. A 2xx plays the
 * feedback (the server's default when it sends none); anything else is an error toast.
 * Resolves true only when the action ran.
 */
export async function runAction(
  def: ActionDef,
  req: ActionRequest,
  deps: RunActionDeps,
  /** The one row a `target: 'row'` run is on; fills `{label}` and `{row.<key>}` in its confirm. */
  row?: { label: string; values: GridRow },
): Promise<boolean> {
  if (def.form && !deps.runFormAction) return false;
  // What started the run (the button, or the menu's trigger the menu handed focus back to): an
  // action form opened after a confirm returns focus here, not to the confirm that came between.
  const active = typeof document === 'undefined' ? null : document.activeElement;
  const opener = active instanceof HTMLElement && active !== document.body ? active : null;
  if (def.confirm) {
    const fill = (text: string) =>
      fillConfirmText(text, { count: req.ids.length, label: row?.label, row: row?.values });
    const ok = await deps.confirm({
      title: fill(def.confirm.title),
      description: def.confirm.description && fill(def.confirm.description),
      confirmLabel: fill(def.confirm.confirmLabel),
      tone: def.tone === 'danger' ? 'danger' : 'default',
    });
    if (!ok) return false;
  }
  if (def.form) {
    if (!deps.runFormAction || deps.onRequest?.() === false) return false;
    return deps.runFormAction(def, req, opener);
  }
  if (deps.onRequest?.() === false) return false;
  let res: HttpResponse<Partial<ActionResponse & ErrorResponse>>;
  try {
    res = await deps.adapter.request<Partial<ActionResponse & ErrorResponse>>({
      method: 'post',
      url: deps.endpoint.replaceAll('{action}', encodeURIComponent(def.key)),
      body: req,
    });
  } catch (error) {
    // Adapters resolve every outcome; one that throws anyway counts as a network error.
    res = { status: 0, data: { message: error instanceof Error ? error.message : '' } };
  }
  if (res.status < 200 || res.status >= 300) {
    toast.error(failureMessage(res, deps.t));
    return false;
  }
  applyFeedback(
    res.data?.feedback ?? {
      toast: { type: 'success', message: deps.t('action.done', { label: def.label }) },
      refresh: true,
    },
    deps,
  );
  return true;
}

/**
 * `run(def, target, ids, row?)` for the grid in context (`row`: the one row a `target: 'row'`
 * run is on, for its confirm's `{label}` and `{row.<key>}`), plus `isRunning(def, target, ids)`
 * so its buttons and menu items can show a spinner and not be pressed twice. The runs in flight live in
 * the grid, so every runner of a row (buttons, ⋯, right-click menu) shares them, and a run that is
 * already in flight is not sent again. `run` is undefined without an endpoint.
 */
export function useActionRunner(): {
  run?(
    def: ActionDef,
    target: ActionRequest['target'],
    ids: ActionRequest['ids'],
    row?: GridRow,
  ): Promise<boolean>;
  isRunning(def: ActionDef, target: ActionRequest['target'], ids: ActionRequest['ids']): boolean;
} {
  const { adapter, t } = useBrume();
  const confirm = useConfirm();
  const { refresh } = useGridNavigation();
  const { page, runningActions, startAction, endAction, runFormAction, keepRowFocus } = useGrid();
  const endpoint = page.endpoints?.action;

  const run = useCallback(
    async (
      def: ActionDef,
      target: ActionRequest['target'],
      ids: ActionRequest['ids'],
      row?: GridRow,
    ) => {
      if (!endpoint) return false;
      const key = runKey(def, target, ids);
      let started = false;
      const onRequest = () => {
        started = startAction(key);
        return started;
      };
      const refreshAfter = () => {
        if (target === 'row') keepRowFocus?.(String(ids[0]));
        refresh();
      };
      try {
        return await runAction(
          def,
          { target, ids },
          { adapter, t, confirm, refresh: refreshAfter, endpoint, onRequest, runFormAction },
          target === 'row' && row ? { label: rowLabel(page, row), values: row } : undefined,
        );
      } finally {
        if (started) endAction(key);
      }
    },
    [
      adapter,
      t,
      confirm,
      refresh,
      endpoint,
      page,
      startAction,
      endAction,
      runFormAction,
      keepRowFocus,
    ],
  );
  const isRunning = useCallback(
    (def: ActionDef, target: ActionRequest['target'], ids: ActionRequest['ids']) =>
      runningActions.has(runKey(def, target, ids)),
    [runningActions],
  );
  return useMemo(
    () => ({ run: endpoint ? run : undefined, isRunning }),
    [endpoint, run, isRunning],
  );
}

/** Identifies one run of an action on some rows (for `pending`). */
export function runKey(
  def: ActionDef,
  target: ActionRequest['target'],
  ids: ActionRequest['ids'],
): string {
  return `${target}\u0000${def.key}\u0000${ids.join('\u0000')}`;
}
