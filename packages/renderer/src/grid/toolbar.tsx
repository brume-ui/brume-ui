import {
  ActionMenu,
  Button,
  CheckboxGroup,
  CheckboxTree,
  type CheckboxTreeOption,
  IconButton,
  Popover,
  resolveIcon,
  SearchInput,
  useBrume,
} from '@brume-ui/brume-react';
import type { ActionDef, ListPage } from '@brume-ui/brume-schema';
import { Columns3, Download, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { triggerDownload } from './actions/feedback';
import { useActionRunner } from './actions/run-action';
import { useGrid } from './grid-context';
import { useGridNavigation } from './use-grid-navigation';

export interface GridToolbarProps {
  hidden: ReadonlySet<string>;
  onHiddenChange(next: Set<string>): void;
  /** After quick search: the filter button and applied-filter chips (Task 9). */
  start?: ReactNode;
  beforeSearch?: ReactNode;
  /** Before the column toggle: tool actions and export (Task 11). */
  end?: ReactNode;
}

/**
 * Left: quick search → `start`. Right: `end` → column toggle → refresh. Wraps onto two lines on
 * narrow screens.
 */
export function GridToolbar({
  hidden,
  onHiddenChange,
  start,
  end,
  beforeSearch,
}: GridToolbarProps) {
  const { page } = useGrid();
  const { t } = useBrume();
  const { navigate, refresh } = useGridNavigation();
  return (
    <div className="br:flex br:flex-wrap br:items-center br:gap-2 br:sm:justify-between br:max-sm:justify-start">
      {/* On phones both halves dissolve into the toolbar's one wrapping row, so the icons wrap
          with the buttons instead of onto a line of their own. */}
      <div className="br:min-w-0 br:flex-1 br:flex-wrap br:items-center br:gap-2 br:sm:flex br:max-sm:contents">
        {beforeSearch}
        {page.quickSearch ? (
          <div className="br:max-sm:w-full br:sm:w-72">
            <SearchInput
              value={page.query.q ?? ''}
              onSearch={(q) => navigate({ q: q || undefined })}
              placeholder={page.quickSearch.placeholder ?? t('grid.search')}
              label={t('grid.search')}
            />
          </div>
        ) : null}
        {start}
      </div>
      <div className="br:flex-wrap br:items-center br:gap-1 br:sm:flex br:max-sm:contents">
        <div className="br:flex-wrap br:items-center br:gap-2 br:empty:hidden br:sm:flex br:max-sm:contents">
          {end}
        </div>
        {/* The two icons stay together (neither wraps onto a line alone) and keep to the end edge. */}
        <div className="br:flex br:shrink-0 br:items-center br:gap-1 br:max-sm:ms-auto">
          <ColumnToggle hidden={hidden} onHiddenChange={onHiddenChange} />
          <IconButton icon={RefreshCw} label={t('grid.refresh')} onClick={refresh} />
        </div>
      </div>
    </div>
  );
}

/**
 * The column menu as a tree: each column group is a parent node (its label) over its columns,
 * in column order (group keys are adjacent); ungrouped columns are roots.
 */
function columnMenuTree(page: ListPage): CheckboxTreeOption[] {
  const keys = new Set(page.columns.map((c) => c.key));
  const groupValue = (index: number) => {
    let value = `group:${index}`;
    while (keys.has(value)) value = `_${value}`;
    return value;
  };
  const groupOf = new Map<string, number>();
  page.columnGroups?.forEach((g, i) => {
    for (const key of g.keys) groupOf.set(key, i);
  });
  const options: CheckboxTreeOption[] = [];
  const opened = new Set<number>();
  for (const c of page.columns) {
    const index = groupOf.get(c.key);
    if (index !== undefined && !opened.has(index)) {
      opened.add(index);
      options.push({
        value: groupValue(index),
        label: page.columnGroups?.[index]?.label ?? '',
        depth: 0,
      });
    }
    options.push({
      value: c.key,
      label: c.label,
      depth: index === undefined ? 0 : 1,
      disabled: c.hideable === false,
    });
  }
  return options;
}

function ColumnToggle({ hidden, onHiddenChange }: Omit<GridToolbarProps, 'start' | 'end'>) {
  const { page } = useGrid();
  const { t } = useBrume();
  const label = t('grid.columns');
  const value = page.columns.filter((c) => !hidden.has(c.key)).map((c) => c.key);
  const onChange = (visible: string[]) => {
    const shown = new Set(visible);
    onHiddenChange(
      new Set(
        page.columns.filter((c) => c.hideable !== false && !shown.has(c.key)).map((c) => c.key),
      ),
    );
  };
  return (
    <Popover align="end" title={label} trigger={<IconButton icon={Columns3} label={label} />}>
      {page.columnGroups && page.columnGroups.length > 0 ? (
        <CheckboxTree
          label={label}
          mode="leaves"
          defaultExpanded
          options={columnMenuTree(page)}
          value={value}
          onChange={onChange}
        />
      ) : (
        <CheckboxGroup
          label={label}
          orientation="vertical"
          options={page.columns.map((c) => ({
            value: c.key,
            label: c.label,
            disabled: c.hideable === false,
          }))}
          value={value}
          onChange={onChange}
        />
      )}
    </Popover>
  );
}

/** Tool actions (no rows): one button each, before the export menu. */
export function ToolActions() {
  const { page } = useGrid();
  const { run } = useActionRunner();
  if (!run || page.actions.tools.length === 0) return null;
  return page.actions.tools.map((def) => <ToolActionButton key={def.key} def={def} />);
}

/** One tool action's button (with a spinner while it runs); nothing without an action endpoint. */
export function ToolActionButton({ def }: { def: ActionDef }) {
  const { run, isRunning } = useActionRunner();
  if (!run) return null;
  return (
    <Button
      variant={def.tone === 'danger' ? 'danger' : 'secondary'}
      iconStart={def.icon ? resolveIcon(def.icon) : undefined}
      loading={isRunning(def, 'tool', [])}
      onClick={() => void run(def, 'tool', [])}
    >
      {def.label}
    </Button>
  );
}

export type ExportScope = 'all' | 'page' | 'selected';

/**
 * `export.url` with the current list query, `export_scope` and (for `selected`) `ids[]`.
 * Keys stay readable (`ids[]`, not `ids%5B%5D`); values are encoded.
 */
export function exportHref(
  exportUrl: string,
  currentUrl: string,
  scope: ExportScope,
  ids: ReadonlyArray<string | number> = [],
): string {
  const params = new URL(currentUrl, 'http://localhost').searchParams;
  params.delete('export_scope');
  params.delete('ids[]');
  const parts = [
    params.toString(),
    `export_scope=${scope}`,
    ...(scope === 'selected' ? ids.map((id) => `ids[]=${encodeURIComponent(String(id))}`) : []),
  ].filter(Boolean);
  return `${exportUrl}${exportUrl.includes('?') ? '&' : '?'}${parts.join('&')}`;
}

/** 「匯出 Excel」: all matching rows, this page, or the selected rows; a plain download. */
export function ExportMenu() {
  const { page, selection } = useGrid();
  const { adapter, t } = useBrume();
  const url = page.export?.url;
  if (!url) return null;
  const selectedIds = page.rows.filter((r) => selection.has(String(r.id))).map((r) => r.id);
  const download = (scope: ExportScope) =>
    triggerDownload(exportHref(url, adapter.currentUrl(), scope, selectedIds));
  const label = t('grid.export');
  return (
    <ActionMenu
      label={label}
      trigger={
        <Button variant="secondary" iconStart={Download}>
          {label}
        </Button>
      }
      items={[
        { key: 'all', label: t('grid.exportAll'), onSelect: () => download('all') },
        { key: 'page', label: t('grid.exportPage'), onSelect: () => download('page') },
        ...(selectedIds.length > 0
          ? [
              {
                key: 'selected',
                label: t('grid.exportSelected', { count: selectedIds.length }),
                onSelect: () => download('selected'),
              },
            ]
          : []),
      ]}
    />
  );
}
