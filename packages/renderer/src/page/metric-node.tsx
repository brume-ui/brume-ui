import {
  BarChart,
  type BarChartProps,
  DonutChart,
  type DonutChartProps,
  LineChart,
  type LineChartProps,
  MetricCard,
  RadialChart,
  type RadialChartProps,
  StatCard,
  type StatCardProps,
} from '@brume-ui/brume-react';
import type { MetricKind, MetricNode } from '@brume-ui/brume-schema';
import { Component, type ReactNode, useState } from 'react';
import { useMetricRange } from './use-metric-range';

/**
 * Body height of an error-state card, so it is as tall as a loaded card of its kind: the charts'
 * default plot heights (line, bar 240; donut, radial 200) and a stat figure with its change row.
 */
const ERROR_HEIGHT: Record<MetricKind, number> = {
  stat: 84,
  line: 240,
  bar: 240,
  donut: 200,
  radial: 200,
};

/**
 * The chart of one kind. The schema's props mirror the brume-react props minus the ones the card
 * owns (title, description, loading, animate, className); JSON Intl options are `Intl` options.
 * The chart keeps the card title as its accessible name only: the card shows it.
 */
function MetricBody({ node }: { node: MetricNode }) {
  const { title } = node;
  switch (node.kind) {
    case 'stat':
      return <StatCard {...(node.props as Omit<StatCardProps, 'label'>)} label={title} bare />;
    case 'line':
      return (
        <LineChart {...(node.props as Omit<LineChartProps, 'title'>)} title={title} hideTitle />
      );
    case 'bar':
      return <BarChart {...(node.props as Omit<BarChartProps, 'title'>)} title={title} hideTitle />;
    case 'donut':
      return (
        <DonutChart {...(node.props as Omit<DonutChartProps, 'title'>)} title={title} hideTitle />
      );
    case 'radial':
      return <RadialChart {...(node.props as RadialChartProps)} title={title} />;
    default:
      return null;
  }
}

/**
 * Catches a chart that throws while drawing (a JSON Intl option Intl rejects, say `style:
 * 'currency'` without `currency`) so only that card fails, not the whole page.
 */
class BodyBoundary extends Component<
  { onError(): void; children: ReactNode },
  { caught: boolean }
> {
  state = { caught: false };
  static getDerivedStateFromError() {
    return { caught: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.caught ? null : this.props.children;
  }
}

/** A metric card: the chart of its kind in a `MetricCard`, with the range switch when it has ranges. */
export function MetricNodeView({ node: given }: { node: MetricNode }) {
  const { node, busy, select } = useMetricRange(given);
  // The props whose chart threw: that card shows its error state until other props arrive
  // (a switch keeps the props object while in flight, so the error state stays until it lands).
  const [threw, setThrew] = useState<MetricNode['props'] | null>(null);
  const failed = node.error === true || node.props === undefined || node.props === threw;
  return (
    <MetricCard
      title={node.title}
      description={node.description}
      hint={node.hint}
      ranges={node.ranges}
      range={node.range}
      onRangeChange={select}
      busy={busy}
      error={failed}
      minBodyHeight={failed ? ERROR_HEIGHT[node.kind] : undefined}
    >
      {failed ? null : (
        <BodyBoundary onError={() => setThrew(node.props)}>
          <MetricBody node={node} />
        </BodyBoundary>
      )}
    </MetricCard>
  );
}
