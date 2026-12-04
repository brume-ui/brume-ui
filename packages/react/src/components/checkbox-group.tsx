import type { Option } from '@brume-ui/brume-schema';
import { type ReactNode, useId } from 'react';
import { cn } from '../cn';
import { Checkbox } from './checkbox';
import { ariaOn, type FieldControlProps } from './field';

export interface CheckboxGroupProps extends FieldControlProps {
  options: Option[];
  onBlur?(): void;
  disabled?: boolean;
  value: string[];
  /** The new selection, in option order. */
  onChange(value: string[]): void;
  /** Accessible name of the group. */
  label: string;
  /** Default 'horizontal' (options wrap on narrow widths). */
  orientation?: 'horizontal' | 'vertical';
  /**
   * Labelled runs of adjacent options (vertical lists): each shows its label as a plain heading
   * above its slightly indented options, which form a `group` named by that heading. Options in no
   * section stay at the top level; every option keeps its place in option order.
   */
  sections?: Array<{ label: string; values: string[] }>;
}

const SECTION_LABEL = 'br:pt-1 br:text-xs br:font-semibold br:text-text-muted';

/**
 * Several independent choices; each option is a Checkbox, Tab moves between them. The group
 * carries the description and error (`aria-describedby`); `aria-invalid` goes on each checkbox,
 * since `group` does not support it. `group` has no required state either (ARIA), so a required
 * group shows it in its caption only.
 */
export function CheckboxGroup({
  options,
  onBlur,
  disabled,
  value,
  onChange,
  label,
  orientation = 'horizontal',
  sections,
  id,
  'aria-labelledby': labelledBy,
  'aria-describedby': describedBy,
  'aria-invalid': ariaInvalid,
  invalid,
}: CheckboxGroupProps) {
  const isInvalid = Boolean(invalid) || ariaOn(ariaInvalid);
  const selected = new Set(value);
  const box = (o: Option) => (
    <Checkbox
      key={o.value}
      label={o.label}
      disabled={disabled || o.disabled}
      invalid={isInvalid}
      checked={selected.has(o.value)}
      onCheckedChange={(checked) => {
        const next = new Set(selected);
        if (checked) next.add(o.value);
        else next.delete(o.value);
        onChange(options.map((x) => x.value).filter((v) => next.has(v)));
      }}
    />
  );
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would need a visible legend; the group is named by aria-label.
    <div
      id={id}
      onBlur={onBlur}
      role="group"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className={cn(
        'br:flex br:gap-x-5 br:gap-y-2',
        orientation === 'horizontal' ? 'br:flex-row br:flex-wrap' : 'br:flex-col',
      )}
    >
      {sections && sections.length > 0 ? withSections(options, sections, box) : options.map(box)}
    </div>
  );
}

/** The options with each section's members gathered under its heading, at its first member. */
function withSections(
  options: Option[],
  sections: Array<{ label: string; values: string[] }>,
  box: (o: Option) => ReactNode,
): ReactNode[] {
  const sectionOf = new Map<string, number>();
  sections.forEach((section, i) => {
    for (const v of section.values) sectionOf.set(v, i);
  });
  const out: ReactNode[] = [];
  const placed = new Set<number>();
  for (const o of options) {
    const index = sectionOf.get(o.value);
    if (index === undefined) {
      out.push(box(o));
      continue;
    }
    if (placed.has(index)) continue;
    placed.add(index);
    out.push(
      <CheckboxSection key={`section-${index}`} label={sections[index]?.label ?? ''}>
        {options.filter((x) => sectionOf.get(x.value) === index).map(box)}
      </CheckboxSection>,
    );
  }
  return out;
}

/** A section: its label as plain text naming a group of slightly indented options. */
function CheckboxSection({ label, children }: { label: string; children: ReactNode }) {
  const labelId = useId();
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset's legend does not lay out as a plain line; the group is named by aria-labelledby.
    <div role="group" aria-labelledby={labelId} className="br:flex br:flex-col br:gap-y-2">
      <span id={labelId} className={SECTION_LABEL}>
        {label}
      </span>
      <div className="br:flex br:flex-col br:gap-y-2 br:pl-3">{children}</div>
    </div>
  );
}
