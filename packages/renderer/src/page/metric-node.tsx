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

/** A metric card: the chart of its kind in a `MetricCard`, with the range switch when it has ranges. */
export function MetricNodeView({ node: given }: { node: MetricNode }) {
  const { node, busy, select } = useMetricRange(given);
  const failed = node.error === true || node.props === undefined;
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
      {failed ? null : <MetricBody node={node} />}
    </MetricCard>
  );
}
