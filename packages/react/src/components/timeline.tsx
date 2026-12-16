import type { ReactNode } from 'react';
import { Button } from './button';

export interface TimelineItem {
  id: string;
  time: string;
  dateTime?: string;
  title: ReactNode;
  detail?: ReactNode;
}

export interface TimelineProps {
  label: string;
  items: readonly TimelineItem[];
  empty: ReactNode;
  /** The caller owns pagination and supplies localized labels. Omit when exhausted. */
  more?: {
    label: string;
    loading?: boolean;
    error?: { message: string; retryLabel: string };
    onLoad: () => void;
  };
}

/** Ordered events with an optional control to append older entries. */
export function Timeline({ label, items, empty, more }: TimelineProps) {
  return (
    <section
      aria-label={label}
      className="br:min-w-0 br:rounded-card br:bg-surface br:p-4 br:shadow-row"
    >
      <h2 className="br:mb-4 br:font-semibold br:text-text">{label}</h2>
      <div aria-live="polite" aria-busy={more?.loading}>
        {items.length === 0 ? (
          empty
        ) : (
          <ol>
            {items.map(({ id, time, dateTime, title, detail }) => (
              <li
                key={id}
                className="br:relative br:ms-1 br:border-s br:border-border br:ps-5 br:pb-5 br:last:border-transparent br:wrap-anywhere"
              >
                <span
                  aria-hidden="true"
                  className="br:absolute br:top-1.5 br:-start-1 br:size-2 br:rounded-full br:bg-accent"
                />
                {dateTime ? (
                  <time dateTime={dateTime} className="br:text-xs br:text-text-muted">
                    {time}
                  </time>
                ) : (
                  <span className="br:text-xs br:text-text-muted">{time}</span>
                )}
                <div className="br:font-medium br:text-text">{title}</div>
                {detail != null && <div className="br:text-sm br:text-text-muted">{detail}</div>}
              </li>
            ))}
          </ol>
        )}
      </div>
      {more && (
        <>
          {more.error && (
            <p role="alert" className="br:mb-2 br:text-danger">
              {more.error.message}
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            loading={more.loading}
            disabled={more.loading}
            onClick={more.onLoad}
          >
            {more.error?.retryLabel ?? more.label}
          </Button>
        </>
      )}
    </section>
  );
}
