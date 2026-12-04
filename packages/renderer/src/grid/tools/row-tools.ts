import type { ActionDef, GridRow, ListPage, RowToolDef } from '@brume-ui/brume-schema';
import { isButtonHref } from '../../page/safe-href';

/** One entry of a row's menu: a row action, or a row tool with this row's URL. */
export type RowEntry =
  | { type: 'action'; key: string; def: ActionDef }
  | { type: 'tool'; key: string; def: RowToolDef; url: string };

/** The row actions this row allows (`_meta.actions` narrows them; omitted means all). */
export function allowedRowActions(page: ListPage, row: GridRow): ActionDef[] {
  const allowed = row._meta?.actions;
  return allowed ? page.actions.row.filter((a) => allowed.includes(a.key)) : page.actions.row;
}

/**
 * The row tools this row has: those with a URL in `_meta.tools` that passes the button-link rule
 * (any other URL leaves the tool out, like a missing one).
 */
export function rowToolsOf(page: ListPage, row: GridRow): Array<{ def: RowToolDef; url: string }> {
  const urls = row._meta?.tools;
  if (!page.rowTools || !urls) return [];
  const tools: Array<{ def: RowToolDef; url: string }> = [];
  for (const def of page.rowTools) {
    const url = Object.hasOwn(urls, def.key) ? urls[def.key] : undefined;
    if (url !== undefined && isButtonHref(url)) tools.push({ def, url });
  }
  return tools;
}

/**
 * The row's actions (when `withActions`, i.e. the grid can run them) and tools in menu order:
 * `rowOrder` when the page has one, else the actions then the tools.
 */
export function rowEntries(page: ListPage, row: GridRow, withActions: boolean): RowEntry[] {
  const entries: RowEntry[] = [
    ...(withActions ? allowedRowActions(page, row) : []).map(
      (def): RowEntry => ({ type: 'action', key: def.key, def }),
    ),
    ...rowToolsOf(page, row).map(
      ({ def, url }): RowEntry => ({ type: 'tool', key: def.key, def, url }),
    ),
  ];
  const order = page.rowOrder;
  if (!order) return entries;
  const rank = new Map(order.map((key, i) => [key, i]));
  // A key rowOrder does not name (a hand-written schema) keeps its place after the named ones.
  const at = (entry: RowEntry) => rank.get(entry.key) ?? order.length;
  return entries
    .map((entry, i) => ({ entry, i }))
    .sort((a, b) => at(a.entry) - at(b.entry) || a.i - b.i)
    .map(({ entry }) => entry);
}

/** Whether any row of the page has a tool to show. */
export function hasRowTools(page: ListPage): boolean {
  return (
    Boolean(page.rowTools?.length) && page.rows.some((row) => rowToolsOf(page, row).length > 0)
  );
}
