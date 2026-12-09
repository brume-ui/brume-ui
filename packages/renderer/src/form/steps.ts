import type { FormDef, FormNode } from '@brume-ui/brume-schema';
import { evaluateCondition } from './conditions';
import type { FormApi } from './use-form-state';
import { collectFields } from './validate';

export type Section = Extract<FormNode, { type: 'section' }>;

/** A section without `showWhen` always shows; otherwise its condition decides. */
export function sectionVisible(node: FormNode, api: Pick<FormApi, 'values' | 'getField'>): boolean {
  if (node.type !== 'section' || !node.showWhen) return true;
  return evaluateCondition(node.showWhen, api.values, undefined, {
    getField: (path) => api.getField(path)?.def,
  });
}

export function visibleSections(form: FormDef, api: Pick<FormApi, 'values' | 'getField'>) {
  return form.nodes.filter(
    (node): node is Section => node.type === 'section' && sectionVisible(node, api),
  );
}

/** The root field names declared inside a section: the field set the server validates for a step. */
export function stepRoots(section: Section): string[] {
  return [
    ...new Set(collectFields(section.children).map(({ path }) => path.split('.')[0] as string)),
  ];
}

/**
 * Step forms never send the values of a step hidden by its condition: the server ignores them
 * anyway (no new value is written), and leaving them out keeps the request honest.
 */
export function withoutHiddenSteps(
  form: FormDef,
  api: Pick<FormApi, 'values' | 'getField'>,
  values: Record<string, unknown>,
): Record<string, unknown> {
  if (form.sections !== 'steps') return values;
  const visible = new Set(visibleSections(form, api).flatMap(stepRoots));
  const hidden = form.nodes
    .filter((node): node is Section => node.type === 'section' && !sectionVisible(node, api))
    .flatMap(stepRoots)
    .filter((name) => !visible.has(name) && name in values);
  if (!hidden.length) return values;
  const next = { ...values };
  for (const name of hidden) delete next[name];
  return next;
}
