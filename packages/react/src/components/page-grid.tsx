import type { ReactNode } from 'react';

export interface PageGridColumn {
  /** 1–12; anything else is clamped. */
  width: number;
  children?: ReactNode;
}

export interface PageGridProps {
  columns: PageGridColumn[];
}

// Written out so Tailwind sees every class.
const SPAN = [
  'br:md:col-span-1',
  'br:md:col-span-2',
  'br:md:col-span-3',
  'br:md:col-span-4',
  'br:md:col-span-5',
  'br:md:col-span-6',
  'br:md:col-span-7',
  'br:md:col-span-8',
  'br:md:col-span-9',
  'br:md:col-span-10',
  'br:md:col-span-11',
  'br:md:col-span-12',
] as const;

/** A 12-column row of a page; below the `md` breakpoint the columns stack into one. */
export function PageGrid({ columns }: PageGridProps) {
  return (
    <div
      data-brume-page-row={columns.map((col) => col.width).join(',')}
      className="br:grid br:max-md:grid-cols-1 br:gap-4 br:md:grid-cols-12"
    >
      {columns.map((col, i) => {
        const width = Math.min(12, Math.max(1, Math.round(col.width) || 1));
        return (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: columns have no id
            key={i}
            // responsive.css re-flows narrow columns by this width when the row's container is small.
            data-brume-col={width}
            className={`br:flex br:min-w-0 br:flex-col br:gap-4 ${SPAN[width - 1]}`}
          >
            {col.children}
          </div>
        );
      })}
    </div>
  );
}
