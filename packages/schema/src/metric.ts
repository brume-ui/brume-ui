import { type Static, type TSchema, Type } from '@sinclair/typebox';

/**
 * The `metric` page node: one statistic card (a figure or a chart) that may offer a range switch.
 * The per-kind `props` mirror the brume-react chart props minus `title`, `description`,
 * `loading`, `animate` and `className` (the card shell owns those); this package never imports
 * react, so the shapes are written out here.
 */

export const METRIC_KINDS = ['stat', 'line', 'bar', 'donut', 'radial'] as const;
export const MetricKindSchema = Type.Union(METRIC_KINDS.map((kind) => Type.Literal(kind)));
export type MetricKind = (typeof METRIC_KINDS)[number];

/** Key of a metric card: unique within a page; also the `metric[<key>]` query parameter. */
export const METRIC_KEY_PATTERN = '^[a-z0-9-]+$';

export const MetricRangeSchema = Type.Object({ value: Type.String(), label: Type.String() });
export type MetricRange = Static<typeof MetricRangeSchema>;

/** A number, or a numeric string (PHP DECIMAL sums arrive as strings). */
const NumberLike = Type.Union([Type.Number(), Type.String()]);
/** `Intl.NumberFormatOptions` / `Intl.DateTimeFormatOptions` as JSON. */
const IntlOptions = Type.Record(
  Type.String(),
  Type.Union([Type.String(), Type.Number(), Type.Boolean()]),
);
const ChartRow = Type.Record(Type.String(), Type.Unknown());
const ChartSeriesSchema = Type.Object({
  key: Type.String(),
  label: Type.String(),
  color: Type.Optional(Type.Integer({ minimum: 1 })),
});

export const StatMetricPropsSchema = Type.Object({
  value: NumberLike,
  format: Type.Optional(IntlOptions),
  delta: Type.Optional(
    Type.Object({
      value: NumberLike,
      format: Type.Optional(IntlOptions),
      period: Type.Optional(Type.String()),
      good: Type.Optional(
        Type.Union([Type.Literal('up'), Type.Literal('down'), Type.Literal('none')]),
      ),
    }),
  ),
  trend: Type.Optional(Type.Array(NumberLike)),
});
export type StatMetricProps = Static<typeof StatMetricPropsSchema>;

export const LineMetricPropsSchema = Type.Object({
  data: Type.Array(ChartRow),
  xKey: Type.String(),
  xType: Type.Optional(Type.Union([Type.Literal('time'), Type.Literal('category')])),
  xFormat: Type.Optional(IntlOptions),
  series: Type.Array(ChartSeriesSchema),
  area: Type.Optional(Type.Boolean()),
  curve: Type.Optional(Type.Union([Type.Literal('smooth'), Type.Literal('linear')])),
  includeZero: Type.Optional(Type.Boolean()),
  valueFormat: Type.Optional(IntlOptions),
  axisFormat: Type.Optional(IntlOptions),
  height: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
  emptyMessage: Type.Optional(Type.String()),
});
export type LineMetricProps = Static<typeof LineMetricPropsSchema>;

export const BarMetricPropsSchema = Type.Object({
  data: Type.Array(ChartRow),
  categoryKey: Type.String(),
  series: Type.Array(ChartSeriesSchema),
  orientation: Type.Optional(Type.Union([Type.Literal('vertical'), Type.Literal('horizontal')])),
  layout: Type.Optional(Type.Union([Type.Literal('grouped'), Type.Literal('stacked')])),
  valueFormat: Type.Optional(IntlOptions),
  axisFormat: Type.Optional(IntlOptions),
  height: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
  emptyMessage: Type.Optional(Type.String()),
});
export type BarMetricProps = Static<typeof BarMetricPropsSchema>;

export const DonutMetricPropsSchema = Type.Object({
  data: Type.Array(
    Type.Object({
      label: Type.String(),
      value: NumberLike,
      key: Type.Optional(Type.String()),
      color: Type.Optional(Type.Integer({ minimum: 1 })),
    }),
  ),
  centerLabel: Type.Optional(Type.String()),
  maxSlices: Type.Optional(Type.Integer({ minimum: 1 })),
  valueFormat: Type.Optional(IntlOptions),
  size: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
  emptyMessage: Type.Optional(Type.String()),
});
export type DonutMetricProps = Static<typeof DonutMetricPropsSchema>;

/** One to four concentric rings, each a value against its `max` (default 100). */
export const RadialMetricPropsSchema = Type.Object({
  rings: Type.Array(
    Type.Object({
      label: Type.String(),
      value: NumberLike,
      max: Type.Optional(NumberLike),
    }),
    { minItems: 1, maxItems: 4 },
  ),
  valueFormat: Type.Optional(IntlOptions),
  /** Height (and width) of the plot in px; RadialChart's default is 200. */
  height: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
});
export type RadialMetricProps = Static<typeof RadialMetricPropsSchema>;

/** The props schema each kind demands (JSON Schema cannot tie `props` to `kind`; the rules do). */
export const METRIC_PROPS_SCHEMAS: Record<MetricKind, TSchema> = {
  stat: StatMetricPropsSchema,
  line: LineMetricPropsSchema,
  bar: BarMetricPropsSchema,
  donut: DonutMetricPropsSchema,
  radial: RadialMetricPropsSchema,
};

export const MetricNodeSchema = Type.Object({
  type: Type.Literal('metric'),
  kind: MetricKindSchema,
  key: Type.String({ pattern: METRIC_KEY_PATTERN }),
  title: Type.String(),
  description: Type.Optional(Type.String()),
  hint: Type.Optional(Type.String()),
  /**
   * At least two options with unique values (hand-written rule); `range` and `defaultRange` are
   * then required and must be among them.
   */
  ranges: Type.Optional(Type.Array(MetricRangeSchema, { minItems: 2 })),
  /** The range shown. */
  range: Type.Optional(Type.String()),
  /** The declared default: left out of the URL (`metric[<key>]`) when selected. */
  defaultRange: Type.Optional(Type.String()),
  /** Exactly one of `props` / `error` (hand-written rule), and `props` must match `kind`. */
  props: Type.Optional(
    Type.Union([
      StatMetricPropsSchema,
      LineMetricPropsSchema,
      BarMetricPropsSchema,
      DonutMetricPropsSchema,
      RadialMetricPropsSchema,
    ]),
  ),
  error: Type.Optional(Type.Literal(true)),
});

export type MetricNode = {
  type: 'metric';
  kind: MetricKind;
  key: string;
  title: string;
  description?: string;
  hint?: string;
  ranges?: MetricRange[];
  range?: string;
  defaultRange?: string;
  props?: StatMetricProps | LineMetricProps | BarMetricProps | DonutMetricProps | RadialMetricProps;
  error?: true;
};
