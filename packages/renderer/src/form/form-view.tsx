import { FieldLayoutContext } from '@brume-ui/brume-react';
import type { FormDef } from '@brume-ui/brume-schema';
import { forwardRef, useId, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ErrorSummary } from './error-summary';
import { type FieldErrors, isPathWithin } from './errors';
import { FieldRevealContext, FieldsetRevealContext } from './field-navigation';
import { fieldId, Nodes } from './layout/nodes';
import { FormTabs } from './layout/tabs';
import { sectionVisible, visibleSections } from './steps';
import { findValueFieldOwner } from './traversal';
import type { FormApi } from './use-form-state';
import { collectFields } from './validate';

export { isLongField } from './layout/nodes';
export interface FormViewHandle {
  /**
   * Focuses the first error, switching section or step when needed. With `scope` (field paths),
   * only errors within those paths count: a step's check never sends the user elsewhere.
   */
  focusFirstError(scope?: readonly string[]): boolean;
}
export function sectionErrorKeys(form: FormDef, errors: FieldErrors): Set<string> {
  return new Set(
    form.nodes.flatMap((node) =>
      node.type === 'section' &&
      collectFields(node.children).some(({ path }) =>
        Object.entries(errors).some(
          ([key, messages]) => messages.length && isPathWithin(key, path),
        ),
      )
        ? [node.key]
        : [],
    ),
  );
}
export const FormView = forwardRef<
  FormViewHandle,
  {
    form: FormDef;
    api: FormApi;
    uploadUrl?: string;
    idPrefix?: string;
    sectionIdPrefix?: string;
    sectionsAs?: 'stack' | 'tabs' | 'steps';
    /** Steps mode: the current step (a section key); the owner keeps it. */
    step?: string;
    /** Steps mode: an error in another step asks to show that step before focusing. */
    onStepChange?(key: string): void;
  }
>(function FormView(
  { form, api, uploadUrl, idPrefix, sectionsAs, sectionIdPrefix, step, onStepChange },
  ref,
) {
  const instance = useId();
  const prefix = `${idPrefix ?? 'form'}-${instance}`;
  const root = useRef<HTMLDivElement>(null);
  const revealers = useRef(new Map<string, () => void>());
  const navigation = useMemo(
    () => ({
      register(path: string, reveal: () => void) {
        revealers.current.set(path, reveal);
        return () => {
          if (revealers.current.get(path) === reveal) revealers.current.delete(path);
        };
      },
    }),
    [],
  );
  // A section hidden by its `showWhen` disappears in every mode, with its tab or step.
  const sections = visibleSections(form, api);
  const firstSection = form.nodes.findIndex((node) => node.type === 'section');
  const [active, setActive] = useState(sections[0]?.key ?? '');
  const [reveal, setReveal] = useState<{ path: string; n: number } | null>(null);
  const mode = sectionsAs ?? form.sections;
  const tabs = mode === 'tabs';
  const steps = mode === 'steps';
  const fields = api.fields;
  const entries = Object.entries(api.errors)
    .filter(([, messages]) => messages.length > 0)
    .map(([path, messages]) => {
      const field = findValueFieldOwner(fields, api.values, path);
      const owner = collectFields(form.nodes).find(
        (item) =>
          item.def.type === 'upload' &&
          field &&
          item.path !== field.path &&
          isPathWithin(field.path, item.path),
      );
      const base = field
        ? owner
          ? `${fieldId(prefix, owner.path)}-extra-${encodeURIComponent(field.path.slice(owner.path.length + 1))}`
          : fieldId(prefix, field.path)
        : undefined;
      let target = base;
      if (
        field &&
        (field.def.type === 'dateRange' ||
          field.def.type === 'datetimeRange' ||
          field.def.type === 'range' ||
          field.def.type === 'timeRange' ||
          field.def.type === 'map')
      ) {
        const bound = path.slice(field.path.length + 1);
        if (bound === 'start' || bound === 'end' || bound === 'lat' || bound === 'lng')
          target = `${base}-${bound}`;
      }
      return { path, messages, label: field?.def.label, target, field };
    });
  const focus = (path: string): boolean => {
    const error = entries.find((entry) => entry.path === path);
    if (!error) return false;
    if ((tabs || steps) && error.field) {
      const section = sections.find((section) =>
        collectFields(section.children).some(
          ({ path }) => error.field && isPathWithin(error.field.path, path),
        ),
      );
      if (tabs && section && section.key !== active) flushSync(() => setActive(section.key));
      if (steps && section && section.key !== step && onStepChange) {
        const key = section.key;
        flushSync(() => onStepChange(key));
      }
    }
    // Collapsed fieldsets around the target reopen, however often the user closed them.
    if (error.field) {
      const target = error.field.path;
      flushSync(() => setReveal((previous) => ({ path: target, n: (previous?.n ?? 0) + 1 })));
    }
    // Open outer composites first; their layout effects register any nested revealers.
    for (const field of fields) {
      if (
        error.field &&
        field.path !== error.field.path &&
        isPathWithin(error.field.path, field.path)
      ) {
        const reveal = revealers.current.get(field.path);
        if (reveal) flushSync(reveal);
      }
    }
    const ownerElement = error.target ? document.getElementById(error.target) : null;
    const childPath =
      error.field?.def.type === 'custom' && error.path.startsWith(`${error.field.path}.`)
        ? error.path.slice(error.field.path.length + 1)
        : undefined;
    // Custom composite authors opt in with a relative path; compare strings instead of
    // interpolating server-provided paths into a selector.
    const child = childPath
      ? Array.from(
          ownerElement?.querySelectorAll<HTMLElement>('[data-brume-field-part]') ?? [],
        ).find((element) => element.dataset.brumeFieldPart === childPath)
      : undefined;
    const element = child ?? ownerElement;
    const focusable = element?.matches(
      'input:not([type=hidden]),textarea,select,button,a[href],[tabindex]',
    )
      ? element
      : element?.querySelector<HTMLElement>(
          'input:not([type=hidden]):not(:disabled),textarea:not(:disabled),select:not(:disabled),button:not(:disabled),[tabindex="0"]',
        );
    // A control in a hidden panel (the Markdown editor's preview tab, narrow) may reveal itself.
    if (focusable instanceof HTMLElement && focusable.closest('[hidden]'))
      focusable.dispatchEvent(new CustomEvent('brume:reveal', { bubbles: true }));
    if (
      focusable instanceof HTMLElement &&
      !focusable.closest('[hidden]') &&
      !focusable.matches(':disabled')
    ) {
      focusable.focus({ preventScroll: true });
      if (document.activeElement === focusable) {
        // Native focus reveals only the control. Include its label, help and validation message
        // in the same reveal request, so a dialog's scrolling body keeps the explanation visible.
        const field = focusable.closest('[data-field-layout]') ?? focusable;
        field.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        return true;
      }
    }
    const summary = root.current?.querySelector<HTMLElement>('[role="alert"]');
    summary?.focus();
    return Boolean(summary && document.activeElement === summary);
  };
  useImperativeHandle(ref, () => ({
    focusFirstError: (scope) => {
      const scoped = scope
        ? entries.filter((entry) => scope.some((root) => isPathWithin(entry.path, root)))
        : entries;
      return scoped.length
        ? focus(
            fields.flatMap((field) => scoped.filter((entry) => entry.field?.path === field.path))[0]
              ?.path ??
              scoped[0]?.path ??
              '',
          )
        : false;
    },
  }));
  const render = (nodes: FormDef['nodes']) => (
    <Nodes
      nodes={nodes}
      api={api}
      idPrefix={prefix}
      layout={form.layout}
      uploadUrl={uploadUrl}
      sectionIdPrefix={sectionIdPrefix}
    />
  );
  return (
    <FieldRevealContext.Provider value={navigation}>
      <FieldsetRevealContext.Provider value={reveal}>
        <FieldLayoutContext.Provider value={form.layout}>
          <div ref={root} className="br:@container br:grid br:gap-6">
            <ErrorSummary id={`${prefix}-summary`} errors={entries} onFocus={focus} />
            {steps && sections.length ? (
              <>
                {firstSection > 0 ? render(form.nodes.slice(0, firstSection)) : null}
                {sections.map((section) => (
                  // Every visible step stays mounted, like tab panels, so local field state survives.
                  <div
                    key={section.key}
                    data-form-step={section.key}
                    hidden={section.key !== (step ?? sections[0]?.key)}
                  >
                    {render([section])}
                  </div>
                ))}
              </>
            ) : tabs && sections.length ? (
              <>
                {render(form.nodes.slice(0, firstSection))}
                <FormTabs
                  sections={sections}
                  errors={sectionErrorKeys(form, api.errors)}
                  value={
                    sections.some((section) => section.key === active)
                      ? active
                      : (sections[0]?.key ?? '')
                  }
                  onChange={setActive}
                >
                  {(section) => render([section])}
                </FormTabs>
                {render(
                  form.nodes.slice(firstSection + 1).filter((node) => node.type !== 'section'),
                )}
              </>
            ) : (
              render(form.nodes.filter((node) => sectionVisible(node, api)))
            )}
          </div>
        </FieldLayoutContext.Provider>
      </FieldsetRevealContext.Provider>
    </FieldRevealContext.Provider>
  );
});
