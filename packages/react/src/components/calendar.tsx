import { useState } from 'react';
import { useBrume } from '../provider';
import { Button } from './button';
import { Dialog } from './dialog';
import { TextInput } from './text-input';

const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) =>
  [String(d.getFullYear()).padStart(4, '0'), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
export function Calendar({
  label,
  value,
  withTime,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  withTime: boolean;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  const { locale } = useBrume();
  const en = locale === 'en';
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [month, setMonth] = useState(new Date());
  const y = month.getFullYear(),
    m = month.getMonth();
  const offset = new Date(y, m, 1).getDay();
  const count = new Date(y, m + 1, 0).getDate();
  const move = (step: number) => setMonth(new Date(y, m + step, 1));
  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        aria-label={en ? 'Calendar for ' + label : '日曆 · ' + label}
        onClick={() => {
          const initial = value.slice(0, 10) || localDate(new Date());
          setDate(initial);
          setTime(value.slice(11, 16) || '00:00');
          setMonth(new Date(initial + 'T12:00'));
          setOpen(true);
        }}
      >
        {en ? 'Calendar' : '日曆'}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        size="sm"
        title={label}
        footer={
          <Button
            type="button"
            disabled={!date || (withTime && !time)}
            onClick={() => {
              onChange(withTime ? date + 'T' + time : date);
              setOpen(false);
            }}
          >
            {en ? 'Apply' : '套用'}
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
            {en ? 'Previous' : '上月'}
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
            {en ? 'Next' : '下月'}
          </Button>
        </div>
        <div className="br:grid br:grid-cols-7 br:gap-1 br:text-center br:text-sm">
          {(en ? ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] : [...'日一二三四五六']).map((day) => (
            <span key={day}>{day}</span>
          ))}
          {Array.from({ length: count }, (_, i) => {
            const day = localDate(new Date(y, m, i + 1));
            return (
              <button
                type="button"
                key={day}
                aria-label={day}
                aria-pressed={day === date}
                style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}
                className="br:cursor-pointer br:rounded-input br:py-2 br:hover:bg-accent-tint br:aria-pressed:bg-accent br:aria-pressed:text-white"
                onClick={() => setDate(day)}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
        {withTime && (
          <TextInput
            type="time"
            aria-label={en ? 'Time' : '時間'}
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        )}
      </Dialog>
    </>
  );
}
