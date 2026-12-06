import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter } from '../memory-adapter';
import { mockReducedMotion } from '../motion/test-utils';
import { BrumeProvider } from '../provider';
import { RadialChart } from './radial-chart';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function renderChart(ui: ReactElement) {
  return render(
    <BrumeProvider adapter={createMemoryAdapter()} locale="zh-TW">
      {ui}
    </BrumeProvider>,
  );
}

const centre = (c: HTMLElement) => c.querySelector('[data-radial-centre]')?.textContent;

describe('RadialChart', () => {
  it('shows a single ring as a percent of the default max of 100', () => {
    const { container } = renderChart(<RadialChart rings={[{ label: '完成率', value: 75 }]} />);
    expect(centre(container)).toContain('75%');
    expect(container.querySelectorAll('path[data-ring]')).toHaveLength(1);
  });

  it('uses max for the percent', () => {
    const { container } = renderChart(
      <RadialChart rings={[{ label: '進度', value: 3, max: 4 }]} />,
    );
    expect(centre(container)).toContain('75%');
  });

  it('accepts numeric strings', () => {
    const { container } = renderChart(
      <RadialChart rings={[{ label: '進度', value: '3', max: '4' }]} />,
    );
    expect(centre(container)).toContain('75%');
  });

  it('clamps the arc above max but keeps the real figure', () => {
    const { container } = renderChart(<RadialChart rings={[{ label: '達成', value: 150 }]} />);
    expect(centre(container)).toContain('150%');
    // A full ring: the arc never overshoots one turn.
    expect(container.querySelector('path[data-ring]')?.getAttribute('data-fraction')).toBe('1');
  });

  it('draws nothing for zero and negative values', () => {
    const zero = renderChart(<RadialChart rings={[{ label: '零', value: 0 }]} />);
    expect(centre(zero.container)).toContain('0%');
    expect(zero.container.querySelectorAll('path[data-ring]')).toHaveLength(0);
    zero.unmount();
    const neg = renderChart(<RadialChart rings={[{ label: '負', value: -20 }]} />);
    expect(neg.container.querySelectorAll('path[data-ring]')).toHaveLength(0);
    expect(centre(neg.container)).toContain('-20%');
  });

  it('draws concentric rings with a legend of label and value', () => {
    const { container } = renderChart(
      <RadialChart
        rings={[
          { label: '北區', value: 80 },
          { label: '中區', value: 60 },
          { label: '南區', value: 40 },
          { label: '東區', value: 20 },
        ]}
      />,
    );
    expect(container.querySelectorAll('path[data-ring]')).toHaveLength(4);
    const items = container.querySelectorAll('[data-radial-legend] li');
    expect(items).toHaveLength(4);
    expect(items[1]?.textContent).toContain('中區');
    expect(items[1]?.textContent).toContain('60');
  });

  it('is an image named by its title and the rings', () => {
    renderChart(
      <RadialChart
        title="達成率"
        rings={[
          { label: '北區', value: 80 },
          { label: '中區', value: 60 },
        ]}
      />,
    );
    const img = screen.getByRole('img');
    const name = img.getAttribute('aria-label') ?? '';
    expect(name).toContain('達成率');
    expect(name).toContain('北區');
    expect(name).toContain('80');
    expect(name).toContain('中區');
  });

  it('renders labels as text', () => {
    const { container } = renderChart(
      <RadialChart rings={[{ label: '<script>alert(1)</script>', value: 5 }]} />,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.textContent).toContain('<script>alert(1)</script>');
  });

  it('animates only when motion is allowed', () => {
    mockReducedMotion(false);
    const on = renderChart(<RadialChart rings={[{ label: 'a', value: 50 }]} />);
    expect(on.container.innerHTML).toContain('br-chart-draw');
    on.unmount();
    mockReducedMotion(true);
    const off = renderChart(<RadialChart rings={[{ label: 'a', value: 50 }]} />);
    expect(off.container.innerHTML).not.toContain('br-chart-draw');
    expect(off.container.innerHTML).not.toContain('animation-delay');
  });

  it('does not animate when animate is false', () => {
    mockReducedMotion(false);
    const { container } = renderChart(
      <RadialChart animate={false} rings={[{ label: 'a', value: 50 }]} />,
    );
    expect(container.innerHTML).not.toContain('br-chart-draw');
  });
});
