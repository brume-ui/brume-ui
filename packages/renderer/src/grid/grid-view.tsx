import {
  type DataColumn,
  DataTable,
  PageHeader,
  Pagination,
  Select,
  TreeLabel,
  useBrume,
} from '@brume-ui/brume-react';
import type { ActionDef, ActionRequest, GridRow, ListPage } from '@brume-ui/brume-schema';
import { type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ActionFormDialog } from './actions/action-form-dialog';
import { BatchBar } from './actions/batch-bar';
import { hasRowActions, PrimaryCell, RowActions, RowMenu, rowLabel } from './actions/row-actions';
import { readHiddenColumns, writeHiddenColumns } from './column-visibility';
import { RowExpansion, renderCell } from './displays';
import { useRowSaves } from './editing/row-saves';
import { useGridEmptyState } from './empty';
import { ColumnFilter } from './filters/column-filter';
import { FilterChips } from './filters/filter-chips';
import { FilterPanelToggle, FilterPanelView } from './filters/filter-panel';
import { GridScopes } from './filters/scopes';
import { GridSelectors } from './filters/selectors';
import { GridContext, type GridContextValue, useGrid } from './grid-context';
import { ReorderDialogButton } from './ordering/reorder-dialog-button';
import { TreeToolbarButtons, TreeView, useTreeCollapse } from './ordering/tree-view';
import { useReorder } from './ordering/use-reorder';
import { ExportMenu, GridToolbar, ToolActions } from './toolbar';
import { useRowToolHost } from './tools/dialog-host';
import { ToolbarTools } from './tools/toolbar-tools';
import { GRID_VISIT, hrefForPage, useGridNavigation, withLiveHash } from './use-grid-navigation';

export interface GridViewProps {
  page: ListPage;
  toolbarStart?: ReactNode;
  /** Opens a row for editing (sub-plan 2 swaps in a form dialog). */
  onEdit?(row: GridRow): void;
  /** Drawn inside a custom page: no title row (the page has its own); everything else is the same. */
  embedded?: boolean;
}

/** One list page: toolbar, table and pagination, all driven by the URL (see useGridNavigation). */
export function GridView(props: GridViewProps) {
  // Preserved navigation may reuse this component for an unrelated resource, including
  // overlapping row IDs. State and in-flight action results belong to one endpoint owner.
  const owner = JSON.stringify([props.page.gridId, props.page.endpoints?.action ?? null]);
  return <OwnedGridView key={owner} {...props} />;
}

function OwnedGridView({ page, onEdit, toolbarStart, embedded = false }: GridViewProps) {
  const [actionForm, setActionForm] = useState<{
    def: ActionDef;
    request: ActionRequest;
    endpoint: string;
    opener: HTMLElement | null;
  } | null>(null);
  const actionOwner = useRef<((value: boolean) => void) | null>(null);
  useEffect(
    () => () => {
      actionOwner.current?.(false);
      actionOwner.current = null;
    },
    [],
  );
  const endpoint = page.endpoints?.action;
  const runFormAction = useCallback(
    (def: ActionDef, request: ActionRequest, opener: HTMLElement | null = null) => {
      if (!endpoint || actionOwner.current) return Promise.resolve(false);
      return new Promise<boolean>((resolve) => {
        actionOwner.current = resolve;
        setActionForm({ def, request, endpoint, opener });
      });
    },
    [endpoint],
  );
  function finishActionForm(ran: boolean) {
    if (ran && actionForm?.request.target === 'row')
      keepRowFocus(String(actionForm.request.ids[0]));
    actionOwner.current?.(ran);
    actionOwner.current = null;
    setActionForm(null);
  }
  const [hidden, setHidden] = useState(() => readHiddenColumns(page));
  const [hiddenFor, setHiddenFor] = useState(page.gridId);
  if (hiddenFor !== page.gridId) {
    setHiddenFor(page.gridId);
    setHidden(readHiddenColumns(page));
  }
  const changeHidden = (next: Set<string>) => {
    setHidden(next);
    writeHiddenColumns(page.gridId, next);
  };

  const [selection, setSelection] = useState<ReadonlySet<string>>(() => new Set());
  // Open `expand` cells, keyed "rowId␀columnKey".
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  // Another view of the list (grid, sort, filters, search, scope, page size or page) starts with
  // nothing selected and nothing expanded; new rows for the same view (a refresh) keep the ids that
  // are still there.
  const viewKey = JSON.stringify([page.gridId, page.query, page.pagination.page]);
  const [selectionFor, setSelectionFor] = useState({ viewKey, rows: page.rows });
  if (selectionFor.viewKey !== viewKey) {
    setSelectionFor({ viewKey, rows: page.rows });
    if (selection.size > 0) setSelection(new Set());
    if (expanded.size > 0) setExpanded(new Set());
  } else if (selectionFor.rows !== page.rows) {
    setSelectionFor({ viewKey, rows: page.rows });
    const present = new Set(page.rows.map((row) => String(row.id)));
    const kept = [...selection].filter((id) => present.has(id));
    if (kept.length !== selection.size) setSelection(new Set(kept));
  }

  const expansionPrefix = useId();
  const toggleExpanded = useCallback((rowId: string, key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      const id = `${rowId}\u0000${key}`;
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);
  const expansionId = useCallback(
    (rowId: string, key: string) =>
      `${expansionPrefix}-${encodeURIComponent(rowId)}-${encodeURIComponent(key)}`,
    [expansionPrefix],
  );

  const { rows, rowById, beginRowSave, endRowSave, replaceRow } = useRowSaves(page.rows);

  // Actions in flight. The ref answers at once (a second click in the same tick sees the first);
  // the state re-renders the buttons and menus.
  const running = useRef(new Set<string>());
  const [runningActions, setRunningActions] = useState<ReadonlySet<string>>(() => new Set());
  const startAction = useCallback((key: string) => {
    if (running.current.has(key)) return false;
    running.current.add(key);
    setRunningActions(new Set(running.current));
    return true;
  }, []);
  const endAction = useCallback((key: string) => {
    if (!running.current.delete(key)) return;
    setRunningActions(new Set(running.current));
  }, []);

  // The Grid's root, where the row-tool host finds the table to focus when a row is gone.
  const root = useRef<HTMLDivElement>(null);
  const {
    openRowTool,
    registerRowActions,
    keepRowFocus,
    recoverFocus,
    dialog: toolDialog,
  } = useRowToolHost(page.rows, root);

  const grid = useMemo<GridContextValue>(
    () => ({
      page,
      runFormAction,
      rows,
      rowById,
      beginRowSave,
      endRowSave,
      replaceRow,
      selection,
      setSelection,
      onEdit,
      isExpanded: (rowId, key) => expanded.has(`${rowId}\u0000${key}`),
      toggleExpanded,
      expansionId,
      runningActions,
      startAction,
      endAction,
      openRowTool,
      registerRowActions,
      keepRowFocus,
      recoverFocus,
    }),
    [
      page,
      runFormAction,
      rows,
      rowById,
      beginRowSave,
      endRowSave,
      replaceRow,
      selection,
      onEdit,
      expanded,
      toggleExpanded,
      expansionId,
      runningActions,
      startAction,
      endAction,
      openRowTool,
      registerRowActions,
      keepRowFocus,
      recoverFocus,
    ],
  );

  const filterPanelId = useId();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const treeMode = page.ordering?.mode === 'tree';
  const collapse = useTreeCollapse(page);

  return (
    <GridContext.Provider value={grid}>
      <div ref={root} className="br:flex br:flex-col br:gap-4">
        {embedded ? null : <PageHeader title={page.title} description={page.description} />}
        <GridToolbar
          beforeSearch={toolbarStart}
          hidden={hidden}
          onHiddenChange={changeHidden}
          start={
            <>
              <GridScopes />
              <FilterPanelToggle
                open={filtersOpen}
                onToggle={() => setFiltersOpen((open) => !open)}
                panelId={filterPanelId}
              />
            </>
          }
          end={
            <>
              {treeMode ? <TreeToolbarButtons collapse={collapse} /> : null}
              {/* 「調整順序」 stays first; then the declared toolbar (or, without one, the tool
                  actions); export last. */}
              <ReorderDialogButton />
              {page.toolbar ? <ToolbarTools tools={page.toolbar} /> : <ToolActions />}
              <ExportMenu />
            </>
          }
        />
        <FilterPanelView id={filterPanelId} open={filtersOpen} />
        <FilterChips />
        <GridSelectors />
        {treeMode ? (
          <TreeView collapse={collapse} hidden={hidden} />
        ) : (
          <>
            <GridTable hidden={hidden} />
            <GridFooter />
          </>
        )}
        <BatchBar />
        {actionForm ? (
          <ActionFormDialog
            def={actionForm.def}
            request={actionForm.request}
            endpoint={actionForm.endpoint}
            opener={actionForm.opener}
            onDone={finishActionForm}
          />
        ) : null}
        {toolDialog}
      </div>
    </GridContext.Provider>
  );
}

function GridTable({ hidden }: { hidden: ReadonlySet<string> }) {
  const { page, rows, rowById, isExpanded, selection, setSelection, onEdit } = useGrid();
  const { navigate } = useGridNavigation();
  const empty = useGridEmptyState();
  const sort = page.query.sort;
  const { columnFilters } = page;

  const columns = useMemo<DataColumn<GridRow>[]>(
    () =>
      page.columns.map((col) => ({
        key: col.key,
        header: col.label,
        numeric: col.numeric,
        width: col.width,
        fixed: col.fixed,
        hidden: hidden.has(col.key),
        cell: (row) => {
          const content = col.primary ? (
            <PrimaryCell column={col} row={row} />
          ) : (
            renderCell(col, row)
          );
          // A tree column indents each row by its depth; rows arrive in tree order.
          return col.tree ? (
            <TreeLabel depth={row._meta?.depth?.[col.key] ?? 0}>{content}</TreeLabel>
          ) : (
            content
          );
        },
        // Unsorted → ascending → descending → unsorted.
        sort: col.sortable
          ? {
              direction: sort?.key === col.key ? sort.direction : null,
              onToggle: () => {
                const current = sort?.key === col.key ? sort.direction : null;
                navigate({
                  sort:
                    current === null
                      ? { key: col.key, direction: 'asc' }
                      : current === 'asc'
                        ? { key: col.key, direction: 'desc' }
                        : undefined,
                });
              },
            }
          : undefined,
        headerAccessory: (() => {
          const def = col.filter ? columnFilters?.find((f) => f.key === col.filter) : undefined;
          return def ? <ColumnFilter def={def} /> : undefined;
        })(),
      })),
    [page.columns, columnFilters, hidden, sort, navigate],
  );

  const expandColumns = page.columns.filter(
    (col) => col.display?.type === 'expand' && !hidden.has(col.key),
  );
  const rowExpansion = (row: GridRow) => {
    const open = expandColumns.filter(
      (col) => row._meta?.content?.[col.key] && isExpanded(String(row.id), col.key),
    );
    return open.length > 0 ? <RowExpansion row={row} columns={open} /> : null;
  };

  const runnable = Boolean(page.endpoints?.action);
  // Checkboxes only when something acts on a selection: batch actions or 「已選取的 N 筆」 export.
  const selectable = (runnable && page.actions.batch.length > 0) || Boolean(page.export);
  const canEdit = Boolean(onEdit) || rows.some((row) => row._meta?.editUrl);
  const withRowActions = hasRowActions(page, canEdit);

  // Handles move rows only while the list shows the whole base order (no sort, search, scope or
  // filter); the toolbar's 「調整順序」 works regardless.
  const reorder = useReorder(page);
  const { t } = useBrume();
  const ordering = page.ordering?.mode === 'list' && page.endpoints?.reorder;
  const orderIntact =
    !page.query.sort && !page.query.q && !page.query.scope && page.appliedFilters.length === 0;
  const dragReorder = ordering
    ? {
        enabled: orderIntact,
        disabledReason: t('grid.reorderDisabled'),
        // Announced positions count from the first page, not this one.
        positionOffset: (page.pagination.page - 1) * page.pagination.perPage,
        onMove: (m: { id: string; before?: string; after?: string }) => {
          // The table reports string ids; the server wants each row's own value.
          const original = (id: string) => rowById.get(id)?.id ?? id;
          return reorder.move({
            id: original(m.id),
            ...(m.before !== undefined ? { before: original(m.before) } : {}),
            ...(m.after !== undefined ? { after: original(m.after) } : {}),
          });
        },
      }
    : undefined;

  return (
    <DataTable
      columns={columns}
      columnGroups={page.columnGroups}
      rows={rows}
      getRowId={(row) => String(row.id)}
      caption={page.title}
      empty={empty}
      rowExpansion={expandColumns.length > 0 ? rowExpansion : undefined}
      selection={
        selectable
          ? {
              selected: selection,
              onChange: setSelection,
              rowLabel: (row) => rowLabel(page, row),
            }
          : undefined
      }
      rowWrapper={(row, tr) => <RowMenu row={row}>{tr}</RowMenu>}
      reorder={dragReorder}
      rowActions={withRowActions ? (row) => <RowActions row={row} /> : undefined}
    />
  );
}

function GridFooter() {
  const { page } = useGrid();
  const { adapter, t } = useBrume();
  const { navigate } = useGridNavigation();
  const { pagination } = page;
  // The current size stays selectable even when the server allows a size outside the options.
  const sizes = [...new Set([...page.perPageOptions, pagination.perPage])].sort((a, b) => a - b);
  const showSizes = sizes.length > 1;
  if (!showSizes && pagination.lastPage <= 1) return null;
  return (
    <div className="br:flex br:flex-wrap br:items-center br:justify-end br:gap-3">
      {showSizes ? (
        <div className="br:w-36">
          <Select
            aria-label={t('grid.perPageLabel')}
            value={String(pagination.perPage)}
            options={sizes.map((n) => ({ value: String(n), label: t('grid.perPage', { n }) }))}
            onValueChange={(value) => navigate({ perPage: Number(value) })}
          />
        </div>
      ) : null}
      <Pagination
        page={pagination.page}
        lastPage={pagination.lastPage}
        hrefFor={(n) => hrefForPage(adapter.currentUrl(), n)}
        // The link was drawn at render; a tab set elsewhere on the page may have changed the hash
        // since without re-rendering the Grid, so the hash is taken from the address now.
        onNavigate={(href) => adapter.visit(withLiveHash(href, adapter.currentUrl()), GRID_VISIT)}
      />
    </div>
  );
}
