import { type ReactNode, useId } from 'react';
import { cn } from '../cn';
import { Select } from '../components/select';
import { Card } from '../layout/card';
import { useBrume } from '../provider';

export interface MetricRangeOption {
  value: string;
  label: string;
}

export interface MetricCardProps {
  title: string;
  description?: string;
  /** Small footer line. */
  hint?: ReactNode;
  /** Range selector options; none, no selector. */
  ranges?: MetricRangeOption[];
  /** Selected range value. */
  range?: string;
  onRangeChange?(value: string): void;
  /** A switch is in flight: dimmed, previous content kept, no skeleton. */
  busy?: boolean;
  /** Replaces the body with 「資料載入失敗」; the selector stays so another range can be tried. */
  error?: boolean;
  /** Keeps the error state as tall as a loaded card of the same kind. */
  minBodyHeight?: number;
  children?: ReactNode;
  className?: string;
}

/**
 * The selector never takes more than 9rem of the title bar (its visible label truncates), so
 * the title keeps the rest instead of wrapping a character per line.
 */
const RANGE_TRIGGER =
  'br:w-auto br:min-w-32 br:max-w-36 br:[&>span:first-child]:min-w-0 br:[&>span:first-child]:truncate';

/** Card frame for a metric: title bar with the range selector at the right, body or error state. */
export function MetricCard({
  title,
  description,
  hint,
  ranges,
  range,
  onRangeChange,
  busy = false,
  error = false,
  minBodyHeight,
  children,
  className,
}: MetricCardProps) {
  const { t } = useBrume();
  const titleId = useId();
  // Every card's selector is named 「統計區間」; the card title, hidden, is its description.
  const tools =
    ranges && ranges.length > 0 ? (
      <Select
        aria-label={t('metric.range')}
        aria-describedby={titleId}
        options={ranges}
        value={range}
        onValueChange={(v) => onRangeChange?.(v)}
        className={RANGE_TRIGGER}
      />
    ) : undefined;

  return (
    <div data-metric-card="" aria-busy={busy || undefined} className={cn('br:min-w-0', className)}>
      {tools ? (
        <span id={titleId} hidden>
          {title}
        </span>
      ) : null}
      <Card title={title} description={description} tools={tools}>
        <div
          data-metric-body=""
          className={cn(
            'br:transition-opacity br:duration-fast br:motion-reduce:transition-none',
            busy && 'br:opacity-50',
            error && 'br:flex br:items-center br:justify-center',
          )}
          style={minBodyHeight ? { minHeight: minBodyHeight } : undefined}
        >
          {/* A status, not an alert: a page with failed cards does not interrupt on load. */}
          {error ? (
            <p role="status" className="br:m-0 br:text-sm br:text-text-muted">
              {t('metric.error')}
            </p>
          ) : (
            children
          )}
        </div>
        {hint ? (
          <p className="br:m-0 br:mt-3 br:border-t br:border-border br:pt-3 br:text-xs br:text-text-muted">
            {hint}
          </p>
        ) : null}
      </Card>
    </div>
  );
}
