import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { cn } from '../cn';
import { useBrume } from '../provider';
import { Button } from './button';
import { Dialog } from './dialog';
import { FOCUS_RING } from './focus';
import { TextInput } from './text-input';

const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) =>
  [String(d.getFullYear()).padStart(4, '0'), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
const at = (y: number, m: number, d: number) => new Date(y, m, d, 12);
const parse = (day: string) =>
  at(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
const MIN_DAY = '0100-01-01';
const MAX_DAY = '9999-12-31';

export function Calendar({
  label,
  value,
  withTime,
  disabled,
  min,
  max,
  onChange,
}: {
  label: string;
  value: string;
  withTime: boolean;
  disabled?: boolean;
  /** `YYYY-MM-DD` (a time part is ignored): earlier days cannot be picked. */
  min?: string;
  /** `YYYY-MM-DD` (a time part is ignored): later days cannot be picked. */
  max?: string;
  onChange: (next: string) => void;
}) {
  const { locale, t } = useBrume();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [month, setMonth] = useState(new Date());
  /** The day the arrow keys last moved to; it is the grid's tab stop while its month shows. */
  const [cursor, setCursor] = useState('');
  const grid = useRef<HTMLDivElement>(null);
  const follow = useRef(false);
  const y = month.getFullYear(),
    m = month.getMonth();
  const first = at(y, m, 1);
  const offset = first.getDay();
  const count = at(y, m + 1, 0).getDate();
  const days = Array.from({ length: count }, (_, i) => localDate(at(y, m, i + 1)));
  const weeks: string[][] = [];
  for (let i = -offset; i < count; i += 7) weeks.push(days.slice(Math.max(0, i), i + 7));
  const tabStop = days.includes(cursor) ? cursor : days.includes(date) ? date : days[0];
  const outside = (day: string) =>
    Boolean((min && day < min.slice(0, 10)) || (max && day > max.slice(0, 10)));
  const move = (step: number) => setMonth(at(y, m + step, 1));
  // Arrow keys move DOM focus only after the target day (possibly of another month) has rendered.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs for each cursor move.
  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }, [cursor]);
  function go(day: Date) {
    const next = localDate(day);
    if (next < MIN_DAY || next > MAX_DAY) return;
    follow.current = true;
    setCursor(next);
    setMonth(at(day.getFullYear(), day.getMonth(), 1));
  }
  function keydown(e: KeyboardEvent<HTMLDivElement>) {
    const current = e.target instanceof HTMLElement ? e.target.dataset.day : undefined;
    if (!current || e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
    const from = parse(current);
    const [cy, cm, cd] = [from.getFullYear(), from.getMonth(), from.getDate()];
    // Paging keeps the day of the month, or the last day of a shorter month.
    const paged = (months: number) =>
      at(cy, cm + months, Math.min(cd, at(cy, cm + months + 1, 0).getDate()));
    const target =
      e.key === 'ArrowLeft'
        ? at(cy, cm, cd - 1)
        : e.key === 'ArrowRight'
          ? at(cy, cm, cd + 1)
          : e.key === 'ArrowUp'
            ? at(cy, cm, cd - 7)
            : e.key === 'ArrowDown'
              ? at(cy, cm, cd + 7)
              : e.key === 'Home'
                ? at(cy, cm, cd - from.getDay())
                : e.key === 'End'
                  ? at(cy, cm, cd + 6 - from.getDay())
                  : e.key === 'PageUp'
                    ? paged(e.shiftKey ? -12 : -1)
                    : e.key === 'PageDown'
                      ? paged(e.shiftKey ? 12 : 1)
                      : undefined;
    if (!target) return;
    e.preventDefault();
    go(target);
  }
  const weekdays = t('calendar.weekdays').split(' ');
  const weekdayName = new Intl.DateTimeFormat(locale, { weekday: 'long' });
  const today = localDate(new Date());
  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        aria-label={t('calendar.open', { label })}
        onClick={() => {
          const initial = value.slice(0, 10) || localDate(new Date());
          setDate(initial);
          setCursor(initial);
          // The whole time part is kept (seconds too): only an edit of the time field changes it.
          setTime(value.slice(11) || '00:00');
          setMonth(parse(initial));
          setOpen(true);
        }}
      >
        {t('calendar.button')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        size="sm"
        title={label}
        footer={
          <Button
            type="button"
            disabled={!date || outside(date) || (withTime && !time)}
            onClick={() => {
              onChange(withTime ? `${date}T${time}` : date);
              setOpen(false);
            }}
          >
            {t('common.apply')}
          </Button>
        }
      >
        <div className="br:flex br:items-center br:justify-between">
          <Button
            type="button"
            variant="ghost"
            disabled={y <= 100 && m === 0}
            onClick={() => move(-1)}
          >
            {t('calendar.previous')}
          </Button>
          <strong aria-live="polite">
            {y} / {pad(m + 1)}
          </strong>
          <Button
            type="button"
            variant="ghost"
            disabled={y >= 9999 && m === 11}
            onClick={() => move(1)}
          >
            {t('calendar.next')}
          </Button>
        </div>
        {/* Rows are `display: contents`: the seven-column grid lays out their cells directly. */}
        {/* biome-ignore lint/a11y/useSemanticElements: a CSS grid of day buttons; a table would lose the layout. */}
        <div
          ref={grid}
          role="grid"
          aria-label={new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' }).format(
            first,
          )}
          className="br:grid br:grid-cols-7 br:gap-1 br:text-center br:text-sm"
          onKeyDown={keydown}
        >
          {/* biome-ignore lint/a11y/useSemanticElements: see the grid. */}
          {/* biome-ignore lint/a11y/useFocusableInteractive: only the day buttons take focus. */}
          <div role="row" className="br:contents">
            {weekdays.map((day, i) => (
              // biome-ignore lint/a11y/useSemanticElements: see the grid.
              // biome-ignore lint/a11y/useFocusableInteractive: only the day buttons take focus.
              <span
                key={day}
                role="columnheader"
                aria-label={weekdayName.format(at(2023, 0, i + 1))}
              >
                {day}
              </span>
            ))}
          </div>
          {weeks.map((week) => (
            // biome-ignore lint/a11y/useSemanticElements: see the grid.
            // biome-ignore lint/a11y/useFocusableInteractive: only the day buttons take focus.
            <div role="row" key={week[0]} className="br:contents">
              {week.map((day) => (
                // biome-ignore lint/a11y/useSemanticElements: see the grid.
                // biome-ignore lint/a11y/useFocusableInteractive: the day button inside takes focus.
                <div
                  role="gridcell"
                  key={day}
                  aria-selected={day === date}
                  style={day === days[0] ? { gridColumnStart: offset + 1 } : undefined}
                >
                  <button
                    type="button"
                    data-day={day}
                    aria-label={day}
                    aria-pressed={day === date}
                    aria-current={day === today ? 'date' : undefined}
                    aria-disabled={outside(day) || undefined}
                    tabIndex={day === tabStop ? 0 : -1}
                    className={cn(
                      'br:w-full br:cursor-pointer br:rounded-input br:py-2 br:hover:bg-accent-tint br:aria-pressed:bg-accent br:aria-pressed:text-text-on-accent br:aria-disabled:cursor-not-allowed br:aria-disabled:text-text-muted br:aria-disabled:line-through br:aria-disabled:hover:bg-transparent',
                      FOCUS_RING,
                    )}
                    onFocus={() => setCursor(day)}
                    onClick={() => {
                      if (!outside(day)) setDate(day);
                    }}
                  >
                    {Number(day.slice(8))}
                  </button>
                </div>
              ))}
            </div>
          ))}
        </div>
        {withTime && (
          <TextInput
            type="time"
            aria-label={t('calendar.time')}
            step={time.length > 8 ? 0.001 : time.length > 5 ? 1 : undefined}
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        )}
      </Dialog>
    </>
  );
}
