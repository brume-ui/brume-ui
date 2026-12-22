import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Locale } from '../i18n';
import { createMemoryAdapter } from '../memory-adapter';
import { BrumeProvider } from '../provider';
import { Calendar } from './calendar';
import { RangeInput } from './range-input';

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

function setup(
  props: Partial<Parameters<typeof Calendar>[0]> = {},
  locale: Locale = 'en',
): ReturnType<typeof vi.fn> {
  const onChange = vi.fn();
  render(
    <BrumeProvider adapter={createMemoryAdapter()} locale={locale}>
      <Calendar label="Due" value="2026-12-15" withTime={false} onChange={onChange} {...props} />
    </BrumeProvider>,
  );
  return onChange;
}

const open = () => userEvent.click(screen.getByRole('button', { name: 'Calendar for Due' }));
const day = (iso: string) => screen.getByRole('button', { name: iso });
const apply = () => userEvent.click(screen.getByRole('button', { name: 'Apply' }));

describe('Calendar', () => {
  it('opens on the month of the value and closes without a change on Escape', async () => {
    const onChange = setup();
    expect(screen.queryByRole('dialog')).toBeNull();
    await open();
    const dialog = screen.getByRole('dialog', { name: 'Due' });
    expect(within(dialog).getByText('2026 / 12')).toBeTruthy();
    expect(day('2026-12-15').getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(day('2026-12-20'));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('applies the picked day and moves between months', async () => {
    const onChange = setup();
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('2027 / 01')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Previous' }));
    await userEvent.click(day('2026-12-03'));
    await apply();
    expect(onChange).toHaveBeenCalledWith('2026-12-03');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the existing time of a datetime exactly, seconds included', async () => {
    const onChange = setup({ withTime: true, value: '2026-12-01T10:30:45' });
    await open();
    expect((screen.getByLabelText('Time') as HTMLInputElement).value).toBe('10:30:45');
    await userEvent.click(day('2026-12-05'));
    await apply();
    expect(onChange).toHaveBeenCalledWith('2026-12-05T10:30:45');
  });

  it('starts an empty datetime at midnight and applies an edited time', async () => {
    const onChange = setup({ withTime: true, value: '' });
    await open();
    const time = screen.getByLabelText('Time') as HTMLInputElement;
    expect(time.value).toBe('00:00');
    fireEvent.change(time, { target: { value: '08:15' } });
    await apply();
    expect(onChange.mock.calls[0]?.[0]).toMatch(/^\d{4}-\d{2}-\d{2}T08:15$/);
  });

  it('paints the selected day with the on-accent token, never a fixed white', async () => {
    setup();
    await open();
    for (const cell of screen.getAllByRole('gridcell')) {
      const button = within(cell).getByRole('button');
      expect(button.className).toContain('br:aria-pressed:bg-accent');
      expect(button.className).toContain('br:aria-pressed:text-text-on-accent');
      expect(button.className).not.toContain('text-white');
    }
  });

  it('exposes a date grid with one tab stop', async () => {
    setup();
    await open();
    const grid = screen.getByRole('grid', { name: 'December 2026' });
    expect(within(grid).getAllByRole('columnheader')).toHaveLength(7);
    expect(within(grid).getAllByRole('gridcell')).toHaveLength(31);
    // 2026-12-01 is a Tuesday: the first week holds 5 days, then full weeks.
    const rows = within(grid).getAllByRole('row');
    expect(within(rows[1] as HTMLElement).getAllByRole('gridcell')).toHaveLength(5);
    expect(within(rows[2] as HTMLElement).getAllByRole('gridcell')).toHaveLength(7);
    const stops = within(grid)
      .getAllByRole('button')
      .filter((b) => b.tabIndex === 0);
    expect(stops).toEqual([day('2026-12-15')]);
    expect(screen.getByRole('gridcell', { selected: true }).contains(day('2026-12-15'))).toBe(true);
  });

  it('moves by day, week, week bounds and month with the keyboard, and selects with Enter', async () => {
    const onChange = setup();
    await open();
    day('2026-12-15').focus();
    const focused = () => document.activeElement?.getAttribute('aria-label');
    await userEvent.keyboard('{ArrowRight}');
    expect(focused()).toBe('2026-12-16');
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(focused()).toBe('2026-12-14');
    await userEvent.keyboard('{ArrowDown}');
    expect(focused()).toBe('2026-12-21');
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(focused()).toBe('2026-12-07');
    await userEvent.keyboard('{Home}');
    expect(focused()).toBe('2026-12-06');
    await userEvent.keyboard('{End}');
    expect(focused()).toBe('2026-12-12');
    await userEvent.keyboard('{PageDown}');
    expect(focused()).toBe('2027-01-12');
    expect(screen.getByText('2027 / 01')).toBeTruthy();
    await userEvent.keyboard('{PageUp}{PageUp}');
    expect(focused()).toBe('2026-11-12');
    // Crossing a month edge with an arrow follows into the next month.
    await userEvent.keyboard('{End}{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(focused()).toBe('2026-12-05');
    expect(day('2026-12-05').tabIndex).toBe(0);
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    expect(day('2026-12-05').getAttribute('aria-pressed')).toBe('true');
    await apply();
    expect(onChange).toHaveBeenCalledWith('2026-12-05');
  });

  it('clamps the day when paging into a shorter month', async () => {
    setup({ value: '2027-01-31' });
    await open();
    day('2027-01-31').focus();
    await userEvent.keyboard('{PageDown}');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('2027-02-28');
  });

  it('refuses days outside min and max', async () => {
    const onChange = setup({ min: '2026-12-10', max: '2026-12-20T08:00' });
    await open();
    expect(day('2026-12-09').getAttribute('aria-disabled')).toBe('true');
    expect(day('2026-12-21').getAttribute('aria-disabled')).toBe('true');
    expect(day('2026-12-10').getAttribute('aria-disabled')).toBeNull();
    expect(day('2026-12-20').getAttribute('aria-disabled')).toBeNull();
    await userEvent.click(day('2026-12-09'));
    expect(day('2026-12-15').getAttribute('aria-pressed')).toBe('true');
    day('2026-12-21').focus();
    await userEvent.keyboard('{Enter}');
    expect(day('2026-12-21').getAttribute('aria-pressed')).toBe('false');
    await apply();
    expect(onChange).toHaveBeenCalledWith('2026-12-15');
  });

  it('does not apply a current value that is out of range', async () => {
    setup({ value: '2026-12-25', max: '2026-12-20' });
    await open();
    expect((screen.getByRole('button', { name: 'Apply' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it.each([
    ['en', 'Calendar for Due', 'Su', 'Sunday', 'December 2026', 'Apply', 'Time'],
    ['zh-TW', '日曆 · Due', '日', '星期日', '2026年12月', '套用', '時間'],
    ['zh-CN', '日历 · Due', '日', '星期日', '2026年12月', '应用', '时间'],
  ] as const)(
    'labels the calendar in %s',
    async (locale, trigger, short, long, month, ok, time) => {
      setup({ withTime: true }, locale);
      await userEvent.click(screen.getByRole('button', { name: trigger }));
      const header = screen.getAllByRole('columnheader')[0] as HTMLElement;
      expect(header.textContent).toBe(short);
      expect(header.getAttribute('aria-label')).toBe(long);
      expect(screen.getByRole('grid', { name: month })).toBeTruthy();
      expect(screen.getByRole('button', { name: ok })).toBeTruthy();
      expect(screen.getByLabelText(time)).toBeTruthy();
    },
  );

  it('is inert while disabled', () => {
    setup({ disabled: true });
    expect(
      (screen.getByRole('button', { name: 'Calendar for Due' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});

describe('RangeInput calendars', () => {
  it('bound each calendar and native field by the other end of the range', async () => {
    const onChange = vi.fn();
    render(
      <BrumeProvider adapter={createMemoryAdapter()} locale="en">
        <RangeInput
          calendar
          of="date"
          label="Stay"
          value={{ start: '2026-12-10', end: '2026-12-20' }}
          onChange={onChange}
        />
      </BrumeProvider>,
    );
    expect((screen.getByLabelText('Stay (from)') as HTMLInputElement).max).toBe('2026-12-20');
    expect((screen.getByLabelText('Stay (to)') as HTMLInputElement).min).toBe('2026-12-10');
    await userEvent.click(screen.getByRole('button', { name: 'Calendar for Stay (to)' }));
    expect(day('2026-12-09').getAttribute('aria-disabled')).toBe('true');
    await userEvent.click(day('2026-12-09'));
    await userEvent.click(day('2026-12-10'));
    await apply();
    expect(onChange).toHaveBeenCalledWith({ start: '2026-12-10', end: '2026-12-10' });
    await userEvent.click(screen.getByRole('button', { name: 'Calendar for Stay (from)' }));
    expect(day('2026-12-21').getAttribute('aria-disabled')).toBe('true');
    expect(day('2026-12-20').getAttribute('aria-disabled')).toBeNull();
  });
});
