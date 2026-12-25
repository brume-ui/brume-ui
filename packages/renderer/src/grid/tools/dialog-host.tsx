import type { GridRow, RowToolDef } from '@brume-ui/brume-schema';
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { DialogFormDialog } from '../../page/dialog-form-node';
import { DialogTableDialog } from '../../page/dialog-table-node';
import { ModalDialog } from '../../page/modal-node';

/**
 * The one row-tool dialog of a Grid: which tool of which row, with the URL the row carried when it
 * was opened. It stays (closed) after closing until the next opening replaces it, so the closing
 * dialog can hand focus back; `n` remounts the dialog for every opening.
 */
interface OpenTool {
  def: RowToolDef;
  rowId: string;
  url: string;
  open: boolean;
  n: number;
}

export interface RowToolHost {
  /** Opens `def` for `row`; `opener` (an exposed button) gets focus back, else the row's ⋯. */
  openRowTool(def: RowToolDef, row: GridRow, url: string, opener?: HTMLElement | null): void;
  /** Records a row's actions cell (where its ⋯ button lives); returns its removal. */
  registerRowActions(rowId: string, element: HTMLElement): () => void;
  /** See GridContextValue. */
  keepRowFocus(rowId: string): void;
  recoverFocus(): void;
  /** The dialog, to render once inside the Grid. */
  dialog: ReactNode;
}

/** The row's ⋯ menu button inside its actions cell. */
const menuButton = (cell: HTMLElement | undefined) =>
  cell?.querySelector<HTMLElement>('[aria-haspopup="menu"]') ?? null;

/**
 * Where focus goes when the row the dialog belonged to is gone: the table's scroll region when it
 * is focusable, else the table itself (made focusable from script only), else the Grid.
 */
function tableTarget(root: HTMLElement | null): HTMLElement | null {
  if (!root) return null;
  const region = root.querySelector<HTMLElement>('[role="region"][tabindex="0"]');
  const target = region ?? root.querySelector<HTMLElement>('table, [role="tree"]') ?? root;
  if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  return target;
}

function focusLost(): boolean {
  const active = document.activeElement;
  return !active || active === document.body || !active.isConnected;
}

/**
 * The grid-level host for row tools that open a dialog (lazy modal, dialog form, dialog table).
 * One dialog at a time; closing hands focus back to what opened it (the exposed button or the row's
 * ⋯), or to the table when that row has gone. After a dialog form saved, the list reloads in place
 * (the dialog form's own follow-up); if the reloaded rows no longer hold the row, focus moves to the
 * table instead of being lost.
 */
export function useRowToolHost(
  rows: readonly GridRow[],
  root: RefObject<HTMLElement | null>,
): RowToolHost {
  const [state, setState] = useState<OpenTool | null>(null);
  const cells = useRef(new Map<string, HTMLElement>());
  const opener = useRef<HTMLElement | null>(null);
  const openRow = useRef<string | null>(null);
  // `index`: where the row stood, when the row that takes its place should get focus.
  const savedRow = useRef<{ id: string; index?: number } | null>(null);
  const stopWaiting = useRef<(() => void) | null>(null);

  // The saved row's claim on focus lasts until the reload answers (the rows change). The adapter
  // does not say when a reload failed, so the user's next press (pointer or key) ends it too: a
  // much later change of the rows must not move focus the user has taken elsewhere.
  const forgetSaved = useCallback(() => {
    savedRow.current = null;
    stopWaiting.current?.();
    stopWaiting.current = null;
  }, []);
  const rememberSaved = useCallback(
    (rowId: string, index?: number) => {
      forgetSaved();
      savedRow.current = { id: rowId, index };
      const onPress = () => forgetSaved();
      document.addEventListener('pointerdown', onPress, true);
      document.addEventListener('keydown', onPress, true);
      stopWaiting.current = () => {
        document.removeEventListener('pointerdown', onPress, true);
        document.removeEventListener('keydown', onPress, true);
      };
    },
    [forgetSaved],
  );
  useEffect(() => forgetSaved, [forgetSaved]);

  const returnTarget = useCallback((): HTMLElement | null => {
    if (opener.current?.isConnected) return opener.current;
    const id = openRow.current;
    const menu = id === null ? null : menuButton(cells.current.get(id));
    return menu ?? tableTarget(root.current);
  }, [root]);
  // Read when the dialog closes, so it sees the rows as they are then.
  const restoreFocusRef = useMemo<RefObject<HTMLElement | null>>(
    () => ({
      get current() {
        return returnTarget();
      },
      set current(_value) {},
    }),
    [returnTarget],
  );

  const openRowTool = useCallback(
    (def: RowToolDef, row: GridRow, url: string, from?: HTMLElement | null) => {
      const rowId = String(row.id);
      opener.current = from ?? menuButton(cells.current.get(rowId));
      openRow.current = rowId;
      forgetSaved();
      setState((prev) => ({ def, rowId, url, open: true, n: (prev?.n ?? 0) + 1 }));
    },
    [forgetSaved],
  );
  const registerRowActions = useCallback((rowId: string, element: HTMLElement) => {
    cells.current.set(rowId, element);
    return () => {
      // A newer cell of the same row may have registered meanwhile.
      if (cells.current.get(rowId) === element) cells.current.delete(rowId);
    };
  }, []);

  // The reload after a save answered: a row that is gone took the focused ⋯ with it.
  useEffect(() => {
    const saved = savedRow.current;
    if (saved === null) return;
    forgetSaved();
    if (rows.some((row) => String(row.id) === saved.id)) return;
    if (!focusLost()) return;
    const next = saved.index === undefined ? undefined : (rows[saved.index] ?? rows.at(-1));
    const menu = next ? menuButton(cells.current.get(String(next.id))) : null;
    (menu ?? tableTarget(root.current))?.focus();
  }, [rows, root, forgetSaved]);

  const keepRowFocus = useCallback(
    (rowId: string) => {
      const index = rows.findIndex((row) => String(row.id) === rowId);
      if (index >= 0) rememberSaved(rowId, index);
    },
    [rows, rememberSaved],
  );
  const recoverFocus = useCallback(() => {
    requestAnimationFrame(() => {
      if (focusLost()) tableTarget(root.current)?.focus({ preventScroll: true });
    });
  }, [root]);

  const onOpenChange = useCallback((open: boolean) => {
    if (!open) setState((prev) => (prev ? { ...prev, open: false } : prev));
  }, []);

  let dialog: ReactNode = null;
  if (state) {
    const { def, url, open, n } = state;
    const title = def.title ?? def.label;
    if (def.kind === 'modal')
      dialog = (
        <ModalDialog
          key={n}
          open={open}
          onOpenChange={onOpenChange}
          title={title}
          size={def.size}
          lazyUrl={url}
          restoreFocusRef={restoreFocusRef}
        />
      );
    else if (def.kind === 'dialogTable')
      dialog = (
        <DialogTableDialog
          key={n}
          open={open}
          onOpenChange={onOpenChange}
          title={title}
          size={def.size}
          url={url}
          restoreFocusRef={restoreFocusRef}
        />
      );
    else if (def.kind === 'dialogForm')
      dialog = (
        <DialogFormDialog
          key={n}
          open={open}
          onOpenChange={onOpenChange}
          url={url}
          title={def.label}
          size={def.size}
          returnFocusRef={restoreFocusRef}
          onSaved={() => rememberSaved(state.rowId)}
        />
      );
  }
  return { openRowTool, registerRowActions, keepRowFocus, recoverFocus, dialog };
}
