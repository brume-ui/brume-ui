import type { TableCell } from '@brume-ui/brume-schema';
import { cn } from '../cn';
import { isSafeHref } from '../http';
import { useBrume } from '../provider';
import { Badge } from './badge';
import { FOCUS_RING } from './focus';
import { Link } from './link';
import { Tooltip } from './tooltip';

export interface StaticTableColumn {
  key: string;
  label: string;
  align?: 'start' | 'center' | 'end';
  /** Plain-text hint on the header; the header becomes keyboard-focusable. */
  tooltip?: string;
}

export interface StaticTableProps {
  columns: StaticTableColumn[];
  rows: Array<Record<string, TableCell | undefined>>;
  /** Shown across all columns when there are no rows. */
  empty?: string;
  striped?: boolean;
  /** Accessible name of the table and of its scroll box. */
  caption?: string;
}

const ALIGN = {
  start: 'br:text-start',
  center: 'br:text-center',
  end: 'br:text-end',
} as const;

/**
 * A cell: text, a tone badge, or a link. A link whose URL fails the same allow-list the rest of
 * the UI uses (`isSafeHref`) is shown as text, never as an anchor.
 */
function Cell({ cell }: { cell: TableCell | undefined }) {
  if (cell === undefined) return null;
  if (typeof cell === 'string') return cell;
  if (cell.type === 'badge') return <Badge tone={cell.tone}>{cell.text}</Badge>;
  if (!isSafeHref(cell.href)) return cell.text;
  return (
    <Link href={cell.href} external={cell.newTab === true}>
      {cell.text}
    </Link>
  );
}

/**
 * A read-only table for page content: a header and plain rows, no sorting or paging. It scrolls
 * sideways inside its own box so a wide table never widens the page. Rows hold no state or
 * effects, so a few hundred of them render in one pass.
 */
export function StaticTable({ columns, rows, empty, striped = false, caption }: StaticTableProps) {
  const { t } = useBrume();
  return (
    // biome-ignore lint/a11y/useSemanticElements: a named, focusable scroll box (a group, not a landmark: pages hold many)
    <div
      role="group"
      aria-label={caption ?? t('table.scrollRegion')}
      // A scroll box must be reachable by keyboard.
      // biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable region
      tabIndex={0}
      className={cn('br:max-w-full br:overflow-x-auto br:rounded-input', FOCUS_RING)}
    >
      <table
        data-striped={striped || undefined}
        className="br:w-full br:border-collapse br:text-sm br:text-text"
      >
        {caption ? <caption className="br:sr-only">{caption}</caption> : null}
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={cn(
                  'br:border-b br:border-border br:px-3 br:py-2 br:font-semibold br:whitespace-nowrap br:text-text-muted',
                  ALIGN[col.align ?? 'start'],
                )}
              >
                {col.tooltip ? (
                  <Tooltip text={col.tooltip}>
                    <span
                      // biome-ignore lint/a11y/noNoninteractiveTabindex: focus shows the tooltip
                      tabIndex={0}
                      className={cn(
                        'br:rounded-[4px] br:underline br:decoration-dotted br:underline-offset-4',
                        FOCUS_RING,
                      )}
                    >
                      {col.label}
                    </span>
                  </Tooltip>
                ) : (
                  col.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={cn(striped && 'br:[&>tr:nth-child(even)]:bg-surface-canvas')}>
          {rows.length === 0 && empty ? (
            <tr>
              <td
                colSpan={columns.length}
                className="br:px-3 br:py-6 br:text-center br:text-text-muted"
              >
                {empty}
              </td>
            </tr>
          ) : null}
          {rows.map((row, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static rows have no id
            <tr key={i} data-brume-hover="">
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={cn(
                    'br:border-b br:border-border br:px-3 br:py-2 br:align-top br:wrap-anywhere',
                    ALIGN[col.align ?? 'start'],
                  )}
                >
                  <Cell cell={row[col.key]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
