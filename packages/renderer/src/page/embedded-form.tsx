import { Button, FormControls, isSafeHref, useBrume } from '@brume-ui/brume-react';
import type { FormPage } from '@brume-ui/brume-schema';
import { useEffect, useRef } from 'react';
import { formIdentity } from '../form/form-identity';
import { FormView, type FormViewHandle } from '../form/form-view';
import { useFormState } from '../form/use-form-state';
import { useFormSubmit } from '../form/use-form-submit';

/**
 * A form inside a page: the same form machinery as the form page and the dialog, in a third
 * container. It submits by XHR to its own URL, draws no sticky save bar and keeps its state
 * (values, errors, dirty flag, ids) to itself, so several forms can share a page. An envelope
 * refresh of the same form keeps what the user typed.
 */
export function EmbeddedForm({ form }: { form: FormPage }) {
  return <LoadedEmbeddedForm key={formIdentity(form)} page={form} />;
}

function LoadedEmbeddedForm({ page }: { page: FormPage }) {
  const { adapter, t } = useBrume();
  const api = useFormState(page.form, page.values, t);
  const view = useRef<FormViewHandle>(null);
  const { submit, submitting } = useFormSubmit(page, api, view);
  const alive = useRef(true);
  const dirty = useRef(false);
  dirty.current = api.dirty;
  useEffect(() => {
    alive.current = true;
    // This form's own unsaved-changes prompt when the tab closes; same-page visits are not asked.
    const unload = (event: BeforeUnloadEvent) => {
      if (!dirty.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', unload);
    return () => {
      alive.current = false;
      window.removeEventListener('beforeunload', unload);
    };
  }, []);
  async function save() {
    const result = await submit(page.after.default);
    if (!result || !alive.current) return;
    // The server's own follow-up (after hook) wins; otherwise the page behind shows the new data.
    const redirect = result.feedback?.redirect;
    if (redirect) {
      if (isSafeHref(redirect)) adapter.visit(redirect);
      return;
    }
    adapter.reload({ only: ['envelope'] });
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset here would nest in FormControls' own fieldset.
    <div
      role="group"
      aria-label={page.title}
      className="br:grid br:gap-4"
      onKeyDown={(event) => {
        if (
          event.key !== 'Enter' ||
          !(event.metaKey || event.ctrlKey) ||
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          event.keyCode === 229
        )
          return;
        event.preventDefault();
        void save();
      }}
    >
      <FormControls disabled={submitting}>
        <FormView ref={view} form={page.form} api={api} uploadUrl={page.uploadUrl} />
      </FormControls>
      <div className="br:flex br:justify-end">
        <Button loading={submitting} onClick={() => void save()}>
          {submitting ? t('form.saving') : page.submit.label}
        </Button>
      </div>
    </div>
  );
}
