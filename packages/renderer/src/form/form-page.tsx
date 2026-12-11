import {
  ActionBar,
  Button,
  FormBackLink,
  FormControls,
  FormPageContent,
  FormSectionLink,
  isSafeHref,
  PageHeader,
  Select,
  Stepper,
  useBrume,
  useConfirm,
} from '@brume-ui/brume-react';
import type { AfterSave, FormPage } from '@brume-ui/brume-schema';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { readAfterSave, writeAfterSave } from './after-save';
import { DraftBanner } from './draft-banner';
import { formIdentity } from './form-identity';
import { FormView, type FormViewHandle, sectionErrorKeys } from './form-view';
import { type Section, visibleSections } from './steps';
import { UploadMetaContext } from './upload-meta';
import { useDraft } from './use-draft';
import { useFormState } from './use-form-state';
import { useFormSubmit } from './use-form-submit';
import { useSteps } from './use-steps';
import { collectFields } from './validate';

export function FormPageView({ page }: { page: FormPage }) {
  // New records remount; ordinary envelope refreshes preserve the user's edits.
  return <LoadedFormPage key={formIdentity(page)} page={page} />;
}
function LoadedFormPage({ page }: { page: FormPage }) {
  const { adapter, t } = useBrume();
  const confirm = useConfirm();
  const api = useFormState(page.form, page.values, t);
  const view = useRef<FormViewHandle>(null);
  const { submit, submitting } = useFormSubmit(page, api, view);
  const [after, setAfter] = useState(() => readAfterSave(page));
  const prefix = useId();
  const root = useRef<HTMLDivElement>(null);
  // Without `submit` the page is read-only: no save, no draft, no way to advance by submitting.
  const editable = Boolean(page.submit);
  const stepped = page.form.sections === 'steps';
  const drafts = editable && stepped && page.form.drafts === true && Boolean(page.draftUrl);
  const draft = useDraft(page, api);
  const focusStep = (key: string) =>
    root.current?.querySelector<HTMLElement>(`[data-form-section="${CSS.escape(key)}"]`)?.focus();
  const steps = useSteps(page.form, api, page.mode, {
    stepUrl: page.stepUrl,
    // Only the current step's errors: a stale error elsewhere must not move the user.
    onInvalid: (roots) => view.current?.focusFirstError(roots),
    onMove(key, how) {
      focusStep(key);
      // Autosave follows a passed step only; jumping with the stepper never saves.
      if (how === 'next' && drafts) void draft.autosave(key);
    },
  });
  const passwords = useMemo(
    () => collectFields(page.form.nodes).some(({ def }) => def.type === 'password'),
    [page.form.nodes],
  );
  // A section hidden by its condition leaves the section links too.
  const sectionKeys = visibleSections(page.form, api)
    .map((section) => section.key)
    .join('\n');
  const sections = useMemo(() => {
    const keys = new Set(sectionKeys.split('\n'));
    return page.form.nodes.filter(
      (node): node is Section => node.type === 'section' && keys.has(node.key),
    );
  }, [page.form.nodes, sectionKeys]);
  const errors = sectionErrorKeys(page.form, api.errors);
  const [active, setActive] = useState(sections[0]?.key);
  const latest = useRef({ api, page, draft });
  latest.current = { api, page, draft };
  const off = useRef<() => void>(() => {});
  const leaving = useRef(false);
  const asking = useRef(false);
  const alive = useRef(true);
  function release() {
    leaving.current = true;
    off.current();
  }
  const ask = () =>
    confirm({
      title: t('dialog.discard.title'),
      confirmLabel: t('dialog.discard.confirm'),
      tone: 'danger',
    });
  const askRef = useRef(ask);
  askRef.current = ask;
  useEffect(() => {
    alive.current = true;
    // After a draft save the saved values are the baseline, until the next edit.
    const unsaved = () =>
      latest.current.api.dirty && !latest.current.draft.isSaved(latest.current.api.values);
    const remove = adapter.guardNavigation((target) => {
      if (leaving.current || !unsaved()) return true;
      if ('unload' in target) return false;
      if (!asking.current) {
        asking.current = true;
        void askRef
          .current()
          .then((ok) => {
            if (ok && alive.current) {
              leaving.current = true;
              remove();
              adapter.visit(target.url);
            }
          })
          .finally(() => {
            asking.current = false;
          });
      }
      return false;
    });
    off.current = remove;
    const unload = (event: BeforeUnloadEvent) => {
      if (!leaving.current && unsaved()) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', unload);
    return () => {
      alive.current = false;
      remove();
      window.removeEventListener('beforeunload', unload);
    };
  }, [adapter]);
  const save = async () => {
    const owner = formIdentity(latest.current.page);
    const result = await submit(after);
    if (!result || !alive.current || formIdentity(latest.current.page) !== owner) return;
    const url =
      result.feedback?.redirect ??
      (after === 'list' ? (result.urls.list ?? page.listUrl) : result.urls[after]);
    if (url && isSafeHref(url)) {
      release();
      adapter.visit(url);
    }
  };
  const advance = async () => {
    await steps.next();
  };
  // In create mode the submit buttons only exist on the last step; before it, Enter goes on.
  const primary = stepped && page.mode === 'create' && !steps.isLast ? advance : save;
  const saveRef = useRef(primary);
  saveRef.current = primary;
  useEffect(() => {
    if (!editable) return;
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.key !== 'Enter' ||
        !(event.metaKey || event.ctrlKey)
      )
        return;
      if (document.querySelector('[role="alertdialog"]')) return;
      event.preventDefault();
      void saveRef.current();
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [editable]);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(visible.target.getAttribute('data-toc-key') ?? undefined);
      },
      { rootMargin: '0px 0px -65% 0px' },
    );
    for (const section of sections) {
      const heading = root.current?.querySelector<HTMLElement>(
        `[data-form-section="${CSS.escape(section.key)}"]`,
      );
      if (heading) {
        heading.dataset.tocKey = section.key;
        observer.observe(heading);
      }
    }
    return () => observer.disconnect();
  }, [sections]);
  const resume = () => {
    const step = draft.resume();
    steps.restore(step);
    focusStep(step);
  };
  // With one (or no) choice there is nothing to pick: the save still uses it.
  const submitButtons = (
    <>
      {page.after.options.length > 1 ? (
        <>
          <label className="br:shrink-0" htmlFor={`${prefix}-after`}>
            {t('form.after')}
          </label>
          <div className="br:w-36 br:shrink-0">
            <Select
              id={`${prefix}-after`}
              aria-label={t('form.after')}
              disabled={submitting}
              value={after}
              options={page.after.options.map((value) => ({
                value,
                label: t(`form.${value}`),
              }))}
              onValueChange={(value) => {
                setAfter(value as AfterSave);
                writeAfterSave(page.formId, value as AfterSave);
              }}
            />
          </div>
        </>
      ) : null}
      <div className="br:shrink-0">
        <Button loading={submitting} onClick={() => void save()}>
          {submitting ? t('form.saving') : page.submit?.label}
        </Button>
      </div>
    </>
  );
  const busy = submitting || steps.checking;
  const stepButtons =
    stepped && editable ? (
      <>
        {steps.isFirst ? null : (
          <Button variant="secondary" disabled={busy} onClick={() => steps.previous()}>
            {t('steps.previous')}
          </Button>
        )}
        {drafts ? (
          <Button
            variant="secondary"
            loading={draft.saving}
            disabled={busy || draft.busy}
            onClick={() => void draft.save(steps.current)}
          >
            {t('steps.saveDraft')}
          </Button>
        ) : null}
        {steps.isLast ? null : (
          <Button
            variant={page.mode === 'edit' ? 'secondary' : 'primary'}
            loading={steps.checking}
            disabled={submitting}
            onClick={() => void advance()}
          >
            {t('steps.next')}
          </Button>
        )}
      </>
    ) : null;
  const showSubmit = editable && (!stepped || page.mode === 'edit' || steps.isLast);
  async function discard() {
    if (asking.current || api.submitting) return;
    asking.current = true;
    const version = api.resetVersion;
    try {
      if ((await ask()) && alive.current && latest.current.api.resetVersion === version)
        latest.current.api.reset();
    } finally {
      asking.current = false;
    }
  }
  return (
    <div ref={root} className="br:grid br:gap-6">
      <PageHeader
        title={page.title}
        description={page.description}
        actions={
          page.listUrl && isSafeHref(page.listUrl) ? (
            <FormBackLink
              href={page.listUrl}
              onClick={(event) => {
                event.preventDefault();
                adapter.visit(page.listUrl as string);
              }}
            >
              {t('form.list')}
            </FormBackLink>
          ) : undefined
        }
      />
      <div className="br:flex br:items-start br:gap-6">
        {!stepped && sections.length >= 2 ? (
          <nav
            aria-label={t('form.sections')}
            className="br:max-lg:hidden br:w-48 br:shrink-0 br:sticky br:top-4 br:lg:block"
          >
            {sections.map((section) => (
              <FormSectionLink
                key={section.key}
                href={`#${prefix}-${encodeURIComponent(section.key)}`}
                current={active === section.key}
                invalid={errors.has(section.key)}
                errorLabel={t('form.sectionError')}
                onClick={(event) => {
                  event.preventDefault();
                  const heading = root.current?.querySelector<HTMLElement>(
                    `[data-form-section="${CSS.escape(section.key)}"]`,
                  );
                  heading?.scrollIntoView?.({ block: 'start' });
                  heading?.focus();
                  setActive(section.key);
                }}
              >
                {section.title}
              </FormSectionLink>
            ))}
          </nav>
        ) : null}
        <FormPageContent
          actions={
            <ActionBar formFooter label={api.dirty ? t('form.dirty') : undefined}>
              {api.dirty ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={submitting}
                  onClick={() => void discard()}
                >
                  {t('form.discard')}
                </Button>
              ) : null}
              <div className="br:ml-auto br:flex br:flex-wrap br:items-center br:justify-end br:gap-2">
                {stepButtons}
                {showSubmit ? (
                  stepped ? (
                    // The label stays with its select when the footer wraps on a narrow screen.
                    <div className="br:flex br:items-center br:gap-2">{submitButtons}</div>
                  ) : (
                    submitButtons
                  )
                ) : null}
              </div>
            </ActionBar>
          }
        >
          {stepped ? (
            <div className="br:grid br:gap-6">
              {drafts && draft.pending ? (
                <DraftBanner
                  draft={draft.pending}
                  passwords={passwords}
                  disabled={busy || draft.busy}
                  onResume={resume}
                  onDiscard={() => void draft.discard()}
                />
              ) : null}
              <Stepper id={`${prefix}-steps`} steps={steps.steps} onSelect={steps.go} />
              <UploadMetaContext.Provider value={draft.uploads}>
                <FormControls disabled={busy}>
                  <FormView
                    ref={view}
                    form={page.form}
                    api={api}
                    uploadUrl={page.uploadUrl}
                    sectionsAs="steps"
                    sectionIdPrefix={prefix}
                    step={steps.current}
                    onStepChange={steps.show}
                  />
                </FormControls>
              </UploadMetaContext.Provider>
            </div>
          ) : (
            <FormControls disabled={submitting}>
              <FormView
                ref={view}
                form={page.form}
                api={api}
                uploadUrl={page.uploadUrl}
                sectionsAs="stack"
                sectionIdPrefix={prefix}
              />
            </FormControls>
          )}
        </FormPageContent>
      </div>
    </div>
  );
}
