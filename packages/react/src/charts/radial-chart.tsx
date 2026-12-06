import { useMemo } from 'react';
import { cn } from '../cn';
import { RollingNumber } from '../components/rolling-number';
import { useBrume } from '../provider';
import { makeFormatter, seriesColor, toNumber } from './data';
import { arcPath } from './donut-chart';
import { enterDelay, useEnterAnimation } from './use-chart';

export interface RadialRing {
  label: string;
  /** A number or numeric string (PHP DECIMAL sums arrive as strings). */
  value: number | string;
  /** The value that fills the ring. Default 100. */
  max?: number | string;
}

export interface RadialChartProps {
  /** 1 to 4 rings, outermost first. */
  rings: RadialRing[];
  /** Intl options for the values in the legend and the accessible name. */
  valueFormat?: Intl.NumberFormatOptions;
  /** Height (and width) of the plot in px. Default 200. */
  height?: number;
  /** Arcs sweep in on mount. Default true; always off under reduced motion. */
  animate?: boolean;
  /** Accessible name; the rings are listed after it. */
  title?: string;
  description?: string;
  className?: string;
}

const MAX_RINGS = 4;

/**
 * Concentric progress rings. One ring shows its value as a percent of `max` in the centre; two
 * to four list label and value in a legend. The arc never overshoots a full turn, the figures
 * always show the real value.
 */
export function RadialChart({
  rings,
  valueFormat,
  height = 200,
  animate,
  title,
  description,
  className,
}: RadialChartProps) {
  const { locale } = useBrume();
  const play = useEnterAnimation(animate);
  const format = useMemo(() => makeFormatter(locale, valueFormat), [locale, valueFormat]);
  const percent = useMemo(
    () => makeFormatter(locale, { style: 'percent', maximumFractionDigits: 1 }),
    [locale],
  );

  const items = rings.slice(0, MAX_RINGS).map((ring, i) => {
    const value = toNumber(ring.value) ?? 0;
    const max = toNumber(ring.max) ?? 100;
    const ratio = max > 0 ? value / max : 0;
    return {
      ...ring,
      value,
      ratio,
      fraction: Math.min(1, Math.max(0, ratio)),
      color: seriesColor({}, i),
    };
  });

  const size = height;
  const c = size / 2;
  const thickness = Math.max(8, Math.round(size * (items.length > 2 ? 0.07 : 0.1)));
  const step = thickness + (items.length > 1 ? 4 : 0);
  const single = items.length === 1 ? items[0] : undefined;

  const name = [
    title,
    ...items.map((r) => `${r.label} ${single ? percent(r.ratio) : format(r.value)}`),
  ]
    .filter(Boolean)
    .join('：');

  return (
    <figure
      className={cn(
        'br:m-0 br:flex br:min-w-0 br:flex-wrap br:items-center br:gap-x-8 br:gap-y-4',
        className,
      )}
    >
      {description ? <figcaption className="br:sr-only">{description}</figcaption> : null}
      <div
        role="img"
        aria-label={name}
        className="br:relative br:shrink-0"
        style={{ width: size, height: size }}
        data-chart="radial"
      >
        <svg width={size} height={size} aria-hidden="true" className="br:block br:overflow-visible">
          {items.map((ring, i) => {
            const r = c - 4 - thickness / 2 - i * step;
            if (r <= 0) return null;
            const whole = ring.fraction >= 1;
            const start = -Math.PI / 2;
            const d = whole
              ? `${arcPath(c, r, start, start + Math.PI)}${arcPath(c, r, start + Math.PI, start + 2 * Math.PI).replace(/^M[^A]+/, '')}`
              : arcPath(c, r, start, start + ring.fraction * Math.PI * 2);
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: rings are positional and labels may repeat
              <g key={i}>
                <circle
                  cx={c}
                  cy={c}
                  r={r}
                  fill="none"
                  stroke="var(--br-chart-grid)"
                  strokeWidth={thickness}
                />
                {ring.fraction > 0 ? (
                  <path
                    d={d}
                    pathLength={1}
                    fill="none"
                    stroke={ring.color}
                    strokeWidth={thickness}
                    strokeLinecap={whole ? 'butt' : 'round'}
                    data-ring={i}
                    data-fraction={ring.fraction}
                    className={cn(
                      play &&
                        'br:animate-[br-chart-draw_var(--br-duration-slow)_var(--br-ease-out)_both] br:motion-reduce:animate-none',
                    )}
                    style={
                      play ? { animationDelay: `${enterDelay(i, items.length)}ms` } : undefined
                    }
                  />
                ) : null}
              </g>
            );
          })}
        </svg>
        {single ? (
          <div
            data-radial-centre=""
            className="br:pointer-events-none br:absolute br:inset-0 br:flex br:flex-col br:items-center br:justify-center br:px-6 br:text-center"
          >
            <span className="br:text-2xl br:font-semibold br:leading-tight br:text-text">
              <RollingNumber
                value={single.ratio}
                format={{ style: 'percent', maximumFractionDigits: 1 }}
                animateOnMount={play}
              />
            </span>
            <span className="br:text-xs br:text-text-muted br:wrap-anywhere">{single.label}</span>
          </div>
        ) : null}
      </div>
      {single ? null : (
        <ul
          data-radial-legend=""
          className="br:m-0 br:flex br:list-none br:flex-col br:gap-2 br:p-0"
        >
          {items.map((ring, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: rings are positional and labels may repeat
            <li key={i} className="br:flex br:items-center br:gap-2 br:text-sm">
              <span
                aria-hidden="true"
                className="br:size-2.5 br:shrink-0 br:rounded-sm"
                style={{ background: ring.color }}
              />
              <span className="br:text-text-muted br:wrap-anywhere">{ring.label}</span>
              <span className="br:font-semibold br:tabular-nums br:text-text">
                {format(ring.value)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}
