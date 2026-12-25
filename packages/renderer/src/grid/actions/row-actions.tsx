import {
  ActionMenu,
  Button,
  isPlainClick,
  Link,
  LinkButton,
  type MenuAction,
  RowContextMenu,
  resolveIcon,
  Tooltip,
  useBrume,
} from '@brume-ui/brume-react';
import type { ActionDef, GridRow, ListColumn, ListPage, RowToolDef } from '@brume-ui/brume-schema';
import { Pencil } from 'lucide-react';
import { Fragment, type MouseEvent, type ReactElement, type ReactNode, useCallback } from 'react';
import { formatCell, GridCell } from '../displays';
import { useGrid } from '../grid-context';
import { allowedRowActions, hasRowTools, rowEntries } from '../tools/row-tools';
import { rowLabel } from './row-label';
import { useActionRunner } from './run-action';

/** At most this many exposed actions show as buttons on the row (row-actions mockup B). */
const MAX_EXPOSED = 2;

export interface RowMenuHandlers {
  /** Opens the row for editing; without it there is no 「編輯」 item. */
  edit?(): void;
  /** Runs a row action on this row; without it the row actions are left out. */
  run?(def: ActionDef): void;
  /** Whether that action is already running on this row (its item is disabled meanwhile). */
  isRunning?(def: ActionDef): boolean;
  /** Follows a link tool in-app (a plain click on its menu link). */
  visit?(url: string): void;
  /** Opens a dialog tool with this row's URL; without it dialog tools are left out. */
  openTool?(def: RowToolDef, url: string): void;
}

export { allowedRowActions };

/**
 * The row's full menu, shared by the ⋯ button and the right-click menu: 「編輯」 (E) first, then
 * the allowed row actions and the row's tools (in `rowOrder`, else actions then tools). Link tools
 * are real links. ActionMenu puts danger items last.
 */
export function rowMenuItems(
  page: ListPage,
  row: GridRow,
  handlers: RowMenuHandlers,
  t: (key: 'grid.edit') => string,
): MenuAction[] {
  const items: MenuAction[] = [];
  const { edit, run, isRunning, visit, openTool } = handlers;
  if (edit) {
    items.push({
      key: '__edit',
      label: t('grid.edit'),
      icon: Pencil,
      shortcut: 'E',
      onSelect: edit,
    });
  }
  for (const entry of rowEntries(page, row, Boolean(run))) {
    const icon = entry.def.icon ? resolveIcon(entry.def.icon) : undefined;
    if (entry.type === 'action') {
      const action = entry.def;
      items.push({
        key: action.key,
        label: action.label,
        icon,
        shortcut: action.shortcut,
        tone: action.tone,
        disabled: isRunning?.(action) || undefined,
        onSelect: () => run?.(action),
      });
    } else if (entry.def.kind === 'link') {
      const { def, url } = entry;
      items.push({
        key: def.key,
        label: def.label,
        icon,
        href: url,
        newTab: def.newTab,
        onSelect: () => visit?.(url),
      });
    } else if (openTool) {
      const { def, url } = entry;
      items.push({ key: def.key, label: def.label, icon, onSelect: () => openTool(def, url) });
    }
  }
  return items;
}

/** How the row opens for editing: `onEdit` first, else a visit to `_meta.editUrl`. */
function useEditHandler(row: GridRow): (() => void) | undefined {
  const { onEdit } = useGrid();
  const { adapter } = useBrume();
  const editUrl = row._meta?.editUrl;
  if (onEdit) return () => onEdit(row);
  if (editUrl) return () => adapter.visit(editUrl);
  return undefined;
}

export { rowLabel };

/** Whether the grid needs a row-actions column at all. */
export function hasRowActions(page: ListPage, canEdit: boolean): boolean {
  return (
    canEdit || (page.actions.row.length > 0 && Boolean(page.endpoints?.action)) || hasRowTools(page)
  );
}

function useRowMenu(row: GridRow) {
  const { page, openRowTool } = useGrid();
  const { adapter, t } = useBrume();
  const edit = useEditHandler(row);
  const runner = useActionRunner();
  const { run, isRunning } = runner;
  const items = rowMenuItems(
    page,
    row,
    {
      edit,
      run: run ? (def) => void run(def, 'row', [row.id], row) : undefined,
      isRunning: (def) => isRunning(def, 'row', [row.id]),
      visit: (url) => adapter.visit(url),
      openTool: openRowTool ? (def, url) => openRowTool(def, row, url) : undefined,
    },
    t,
  );
  return { items, runner };
}

/**
 * The last cell of a row: up to two exposed actions or tools as pill buttons, then the ⋯ menu.
 * Phones show only the ⋯ (it lists the exposed ones too): this column is sticky, and the buttons
 * would cover half of the row.
 */
export function RowActions({ row }: { row: GridRow }) {
  const { page, openRowTool, registerRowActions } = useGrid();
  const { t } = useBrume();
  const { items, runner } = useRowMenu(row);
  const { run, isRunning } = runner;
  const rowId = String(row.id);
  const cellRef = useCallback(
    (element: HTMLDivElement | null) =>
      element && registerRowActions ? registerRowActions(rowId, element) : undefined,
    [registerRowActions, rowId],
  );
  if (items.length === 0) return null;
  const exposed = rowEntries(page, row, Boolean(run))
    .filter((entry) => entry.def.exposed)
    .slice(0, MAX_EXPOSED);
  return (
    <div ref={cellRef} className="br:inline-flex br:items-center br:justify-end br:gap-1.5">
      <div className="br:sm:contents br:max-sm:hidden">
        {exposed.map((entry) => {
          if (entry.type === 'action') {
            const def = entry.def;
            return (
              <Button
                key={def.key}
                variant="outline"
                size="sm"
                loading={isRunning(def, 'row', [row.id])}
                onClick={() => void run?.(def, 'row', [row.id], row)}
              >
                {def.label}
              </Button>
            );
          }
          const { def, url } = entry;
          const icon = def.icon ? resolveIcon(def.icon) : undefined;
          const button =
            def.kind === 'link' ? (
              <Link href={url} variant="button" size="sm" external={def.newTab} iconStart={icon}>
                {def.label}
              </Link>
            ) : openRowTool ? (
              <Button
                variant="outline"
                size="sm"
                iconStart={icon}
                aria-haspopup="dialog"
                onClick={(event) => openRowTool(def, row, url, event.currentTarget)}
              >
                {def.label}
              </Button>
            ) : null;
          if (!button) return null;
          return (
            <Fragment key={def.key}>
              {def.tooltip ? <Tooltip text={def.tooltip}>{button}</Tooltip> : button}
            </Fragment>
          );
        })}
      </div>
      <ActionMenu items={items} label={t('menu.moreActions', { name: rowLabel(page, row) })} />
    </div>
  );
}

/** Wraps a row's `<tr>` so a right click opens the same menu as its ⋯ button. */
export function RowMenu({ row, children }: { row: GridRow; children: ReactElement }) {
  const { items } = useRowMenu(row);
  if (items.length === 0) return children;
  return <RowContextMenu items={items}>{children}</RowContextMenu>;
}

/**
 * The primary column's cell: its text is the edit entry. With an `editUrl` it is a real link
 * (open in a new tab works) whose plain click goes to `onEdit` when there is one; with only
 * `onEdit` it is a link-styled button. Other displays render as usual.
 */
export function PrimaryCell({ column, row }: { column: ListColumn; row: GridRow }): ReactNode {
  const { onEdit } = useGrid();
  const editUrl = row._meta?.editUrl;
  const plain = !column.display || column.display.type === 'text';
  if (!plain || (!onEdit && !editUrl)) return <GridCell column={column} row={row} />;
  const label = formatCell(row[column.key]) || `#${row.id}`;
  if (editUrl) {
    const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
      if (!onEdit || !isPlainClick(event)) return;
      event.preventDefault();
      onEdit(row);
    };
    return (
      <Link href={editUrl} onClick={handleClick}>
        {label}
      </Link>
    );
  }
  return <LinkButton onClick={() => onEdit?.(row)}>{label}</LinkButton>;
}
