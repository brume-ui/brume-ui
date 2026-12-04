import { Button, FormControls, useBrume } from '@brume-ui/brume-react';
import type { FormPage } from '@brume-ui/brume-schema';
import { useEffect, useRef, useState } from 'react';
import { formIdentity } from '../form/form-identity';
import { FormView, type FormViewHandle } from '../form/form-view';
import { useFormState } from '../form/use-form-state';
import { useFormSubmit } from '../form/use-form-submit';
import { followSaved } from './followup';

/**
 * A form inside a page: the same form machinery as the form page and the dialog, in a third
 * container. It submits by XHR to its own URL, draws no sticky save bar and keeps its state
 * (values, errors, dirty flag, ids) to itself, so several forms can share a page. An envelope
 * refresh of the same form keeps what the user typed.
 */
export function EmbeddedForm({ form }: { form: FormPage }) {
  // After a save without a redirect the page reloads; this instance (and only this one) starts over
  // from the reloaded schema once it arrives, so a create form is empty again and an edit form shows
  // what the server saved.
  const [epoch, setEpoch] = useState(0);
  const [awaiting, setAwaiting] = useState<FormPage | null>(null);
  const latest = useRef(form);
  latest.current = form;
  if (awaiting && form !== awaiting) {
    setAwaiting(null);
    setEpoch(epoch + 1);
  }
  return (
    <LoadedEmbeddedForm
      key={`${formIdentity(form)}#${epoch}`}
      page={form}
      onReloaded={() => setAwaiting(latest.current)}
    />
  );
}

function LoadedEmbeddedForm({ page, onReloaded }: { page: FormPage; onReloaded(): void }) {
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
    if (followSaved(adapter, result.feedback?.redirect) === 'reloaded') onReloaded();
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset here would nest in FormControls' own fieldset.
    <div
      role="group"
      aria-label={page.title}
      className="br:grid br:gap-4"
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.defaultPrevented) return;
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        const target = event.target;
        const shortcut = event.metaKey || event.ctrlKey;
        // Plain Enter submits from a single-line text input only; never from a textarea, a rich
        // text editor, a combobox or select (its popup owns Enter), a button or a checkbox.
        const plain =
          !shortcut &&
          target instanceof HTMLInputElement &&
          !target.closest('[role="combobox"],[role="listbox"],[contenteditable]') &&
          target.getAttribute('aria-expanded') !== 'true' &&
          ['text', 'email', 'url', 'tel', 'search', 'password', 'number'].includes(target.type);
        if (!shortcut && !plain) return;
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
