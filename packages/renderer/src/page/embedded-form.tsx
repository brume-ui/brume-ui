import { Button, FormControls, useBrume } from '@brume-ui/brume-react';
import type { FormPage } from '@brume-ui/brume-schema';
import { useEffect, useRef, useState } from 'react';
import { formIdentity } from '../form/form-identity';
import { FormView, type FormViewHandle } from '../form/form-view';
import { useFormState } from '../form/use-form-state';
import { useFormSubmit } from '../form/use-form-submit';
import { followSaved } from './followup';

/** The first control a keyboard user can type into again (or press) inside `root`. */
const FOCUSABLE =
  'input:not([type="hidden"]):not([disabled]),textarea:not([disabled]),select:not([disabled]),[contenteditable="true"],button:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Whether `target` is the page at `current`: same origin, path and query (the hash aside). */
function isCurrentPage(target: string, current: string): boolean {
  try {
    const a = new URL(target, window.location.href);
    const b = new URL(current, window.location.href);
    return a.origin === b.origin && a.pathname === b.pathname && a.search === b.search;
  } catch {
    return false;
  }
}

/**
 * A form inside a page: the same form machinery as the form page and the dialog, in a third
 * container. It submits by XHR to its own URL, draws no sticky save bar and keeps its state
 * (values, errors, dirty flag, ids) to itself, so several forms can share a page. An envelope
 * refresh of the same form keeps what the user typed.
 */
export function EmbeddedForm({
  form,
  followAfter = false,
}: {
  form: FormPage;
  followAfter?: boolean;
}) {
  const { requestTimeoutMs } = useBrume();
  // After a save without a redirect the page reloads; this instance (and only this one) starts over
  // from the reloaded schema once it arrives, so a create form is empty again and an edit form shows
  // what the server saved. Until then the form is disabled, so nothing typed can be lost.
  const [epoch, setEpoch] = useState(0);
  const [awaiting, setAwaiting] = useState<FormPage | null>(null);
  const latest = useRef(form);
  latest.current = form;
  const root = useRef<HTMLDivElement>(null);
  // Whether focus was in this form when it saved, so it is put back once the form is usable again.
  const refocus = useRef(false);
  if (awaiting && form !== awaiting) {
    setAwaiting(null);
    setEpoch(epoch + 1);
  }
  // A reload that fails or never lands must not leave the form disabled, nor arm a later remount
  // (an unrelated refresh, a Grid sort) that would wipe what was typed since.
  useEffect(() => {
    if (!awaiting) return;
    const timer = setTimeout(() => setAwaiting(null), requestTimeoutMs);
    return () => clearTimeout(timer);
  }, [awaiting, requestTimeoutMs]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `epoch` is the remount to react to.
  useEffect(() => {
    if (awaiting || !refocus.current) return;
    refocus.current = false;
    // The saved control was disabled or replaced, so focus fell to the body; somewhere else the
    // user has gone meanwhile is left alone.
    const active = document.activeElement;
    if (active && active !== document.body && !root.current?.contains(active)) return;
    root.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, [awaiting, epoch]);
  return (
    <div ref={root}>
      <LoadedEmbeddedForm
        key={`${formIdentity(form)}#${epoch}`}
        page={form}
        followAfter={followAfter}
        awaiting={awaiting !== null}
        onReloaded={() => {
          refocus.current =
            root.current?.contains(document.activeElement) === true ||
            document.activeElement === document.body;
          setAwaiting(latest.current);
        }}
      />
    </div>
  );
}

function LoadedEmbeddedForm({
  page,
  followAfter,
  awaiting,
  onReloaded,
}: {
  page: FormPage;
  followAfter: boolean;
  /** Saved; the reloaded page has not arrived yet. */
  awaiting: boolean;
  onReloaded(): void;
}) {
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
    if (awaiting) return;
    const after = page.after.default;
    const result = await submit(after);
    if (!result || !alive.current) return;
    // Where the standalone form page would go (`form-page.tsx`), only when the node asks for it.
    const declared = followAfter
      ? after === 'list'
        ? (result.urls.list ?? page.listUrl)
        : result.urls[after]
      : undefined;
    const target = result.feedback?.redirect ?? declared;
    // The current page itself is a reload (it keeps the scroll and the other forms); a missing
    // or blocked target is a reload too: the save happened, so the page shows the new data.
    if (
      target !== undefined &&
      !isCurrentPage(target, adapter.currentUrl()) &&
      followSaved(adapter, target) === 'visited'
    )
      return;
    followSaved(adapter);
    onReloaded();
  }
  const busy = submitting || awaiting;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset here would nest in FormControls' own fieldset.
    <div
      role="group"
      aria-label={page.title}
      className="br:grid br:gap-4"
      onKeyDown={(event) => {
        if (!page.submit || event.key !== 'Enter' || event.defaultPrevented) return;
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
      <FormControls disabled={busy}>
        <FormView ref={view} form={page.form} api={api} uploadUrl={page.uploadUrl} />
      </FormControls>
      {page.submit ? (
        <div className="br:flex br:justify-end">
          <Button loading={busy} onClick={() => void save()}>
            {busy ? t('form.saving') : page.submit.label}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
