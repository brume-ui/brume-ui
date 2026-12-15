import type { GridRow, ListPage } from '@brume-ui/brume-schema';
import { formatCell } from '../displays/format';

/** The name shown for a row in labels: its primary (else first) column, else `#id`. */
export function rowLabel(page: ListPage, row: GridRow): string {
  const col = page.columns.find((c) => c.primary) ?? page.columns[0];
  const text = col ? formatCell(row[col.key]) : '';
  return text || `#${row.id}`;
}
