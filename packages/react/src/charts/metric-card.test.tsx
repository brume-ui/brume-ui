import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter } from '../memory-adapter';
import { BrumeProvider } from '../provider';
import { MetricCard } from './metric-card';

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

function renderCard(ui: ReactElement) {
  return render(
    <BrumeProvider adapter={createMemoryAdapter()} locale="zh-TW">
      {ui}
    </BrumeProvider>,
  );
}

const RANGES = [
  { value: '7', label: '近 7 天' },
  { value: '30', label: '近 30 天' },
  { value: '365', label: '近一年' },
];

describe('MetricCard', () => {
  it('shows title, description, hint and children', () => {
    renderCard(
      <MetricCard title="營收" description="含稅" hint="統計至今日">
        <p>內容</p>
      </MetricCard>,
    );
    expect(screen.getByText('營收')).toBeTruthy();
    expect(screen.getByText('含稅')).toBeTruthy();
    expect(screen.getByText('統計至今日')).toBeTruthy();
    expect(screen.getByText('內容')).toBeTruthy();
  });

  it('has no selector without ranges', () => {
    renderCard(<MetricCard title="營收">x</MetricCard>);
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('lists the ranges with the current one selected, named 統計區間', async () => {
    const user = userEvent.setup();
    renderCard(
      <MetricCard title="營收" ranges={RANGES} range="30" onRangeChange={() => {}}>
        x
      </MetricCard>,
    );
    const trigger = screen.getByRole('combobox', { name: '統計區間' });
    expect(trigger.textContent).toContain('近 30 天');
    await user.click(trigger);
    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(screen.getByRole('option', { name: '近 30 天' }).getAttribute('aria-selected')).toBe(
      'true',
    );
  });

  it('calls onRangeChange with the value from the keyboard', async () => {
    const user = userEvent.setup();
    const onRangeChange = vi.fn();
    renderCard(
      <MetricCard title="營收" ranges={RANGES} range="7" onRangeChange={onRangeChange}>
        x
      </MetricCard>,
    );
    screen.getByRole('combobox', { name: '統計區間' }).focus();
    await user.keyboard('{ArrowDown}'); // opens on the current option
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');
    expect(onRangeChange).toHaveBeenCalledWith('30');
  });

  it('busy sets aria-busy and keeps the children', () => {
    const { container } = renderCard(
      <MetricCard title="營收" busy>
        <p>舊資料</p>
      </MetricCard>,
    );
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.getByText('舊資料')).toBeTruthy();
  });

  it('is not busy by default', () => {
    const { container } = renderCard(<MetricCard title="營收">x</MetricCard>);
    expect(container.querySelector('[aria-busy]')).toBeNull();
  });

  it('error shows the message in place of children and keeps the selector', () => {
    renderCard(
      <MetricCard title="營收" error ranges={RANGES} range="7" onRangeChange={() => {}}>
        <p>不該出現</p>
      </MetricCard>,
    );
    expect(screen.getByText('資料載入失敗')).toBeTruthy();
    // Polite: failed cards on a page do not interrupt as alerts.
    expect(screen.getByRole('status').textContent).toBe('資料載入失敗');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('不該出現')).toBeNull();
    expect(screen.getByRole('combobox', { name: '統計區間' })).toBeTruthy();
  });

  it('each selector is described by its card title, with the same name and no visible change', () => {
    renderCard(
      <>
        <MetricCard title="營收" ranges={RANGES} range="7" onRangeChange={() => {}}>
          x
        </MetricCard>
        <MetricCard title="訂單" ranges={RANGES} range="7" onRangeChange={() => {}}>
          y
        </MetricCard>
      </>,
    );
    const [a, b] = screen.getAllByRole('combobox', { name: '統計區間' });
    const describedBy = (el?: HTMLElement) =>
      document.getElementById(el?.getAttribute('aria-describedby') ?? '');
    expect(describedBy(a)?.textContent).toBe('營收');
    expect(describedBy(b)?.textContent).toBe('訂單');
    // Only the heading shows the title; the description source is hidden.
    expect(describedBy(a)?.hidden).toBe(true);
    expect(screen.getAllByRole('heading', { name: '營收' })).toHaveLength(1);
  });

  it('error body takes minBodyHeight', () => {
    const { container } = renderCard(
      <MetricCard title="營收" error minBodyHeight={240}>
        x
      </MetricCard>,
    );
    const body = container.querySelector('[data-metric-body]') as HTMLElement;
    expect(body.style.minHeight).toBe('240px');
  });

  it('renders title, description and labels as text', async () => {
    const user = userEvent.setup();
    const evil = '<script>alert(1)</script>';
    const { container } = renderCard(
      <MetricCard
        title={evil}
        description={evil}
        ranges={[{ value: 'a', label: evil }]}
        range="a"
        onRangeChange={() => {}}
      >
        x
      </MetricCard>,
    );
    await user.click(screen.getByRole('combobox'));
    expect(container.querySelector('script')).toBeNull();
    expect(document.body.querySelector('script')).toBeNull();
    expect(container.textContent).toContain(evil);
  });

  it('caps a long range label so the title keeps its room', () => {
    renderCard(
      <MetricCard
        title="營收"
        ranges={[{ value: 'a', label: '<script>window.__pwned = 4</script>7 天' }]}
        range="a"
        onRangeChange={() => {}}
      >
        x
      </MetricCard>,
    );
    const cls = screen.getByRole('combobox', { name: '統計區間' }).className;
    expect(cls).toContain('max-w-36');
    expect(cls).toContain('[&>span:first-child]:truncate');
    expect(cls).toContain('[&>span:first-child]:min-w-0');
  });
});
