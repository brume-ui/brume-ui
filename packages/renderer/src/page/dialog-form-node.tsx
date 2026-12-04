import { Alert, Button, Dialog, isSafeHref, Skeleton, useBrume } from '@brume-ui/brume-react';
import type { AfterSave, FormSubmitSuccess, PageNode } from '@brume-ui/brume-schema';
import { useMemo, useRef, useState } from 'react';
import { FormDialog } from '../form/form-dialog';
import { useFormLoader } from '../grid/resource/use-form-loader';
import { followSaved } from './followup';
import { isButtonHref, isSameOrigin } from './safe-href';
import { TriggerButton } from './trigger-button';

type DialogFormDef = Extract<PageNode, { type: 'dialogForm' }>;

/**
 * Trigger plus the existing form dialog; the form is loaded on every opening. Until it has loaded
 * (loading, a failure with retry, a refused URL) one dialog titled with the trigger's label stands
 * in, so a failure and its retry never swap the dialog under the user.
 */
export function DialogFormNode({ node }: { node: DialogFormDef }) {
  const { adapter, t } = useBrume();
  const loader = useFormLoader();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // A URL on another origin is never requested: the load would carry the session's CSRF header.
  const [refused, setRefused] = useState(false);
  const url = node.url;
  const loaded = loader.page;
  // The node's size wins over the form's; the object keeps its identity until either changes.
  const sized = useMemo(
    () => (loaded && node.size ? { ...loaded, size: node.size } : loaded),
    [loaded, node.size],
  );
  function openDialog() {
    if (!isButtonHref(url)) return;
    setOpen(true);
    if (!isSameOrigin(url)) {
      setRefused(true);
      return;
    }
    setRefused(false);
    void loader.load(url);
  }
  function close() {
    setOpen(false);
    loader.clear();
  }
  function saved(result: FormSubmitSuccess, after: AfterSave) {
    const target = result.feedback?.redirect ?? (after === 'view' ? result.urls.view : undefined);
    if (target !== undefined) {
      if (followSaved(adapter, target) === 'visited') return;
      // A target that fails the URL allow-list is dropped. The save happened, so the dialog
      // closes and the page behind it reloads instead of nothing happening.
      close();
      followSaved(adapter);
      return;
    }
    const again =
      after === 'edit' ? result.urls.edit : after === 'create' ? result.urls.create : undefined;
    if (again && isSafeHref(again)) void loader.load(again);
    else close();
    // The page behind the dialog shows the new data.
    followSaved(adapter);
  }
  const error = refused ? t('renderer.fragment.crossOrigin') : loader.error;
  return (
    <>
      <TriggerButton
        ref={trigger}
        trigger={node.trigger}
        disabled={!isButtonHref(url)}
        onClick={openDialog}
      />
      {open && !sized ? (
        <Dialog
          open
          title={node.trigger.label}
          size={node.size}
          restoreFocusRef={trigger}
          onOpenChange={(value) => {
            if (!value) close();
          }}
        >
          {error ? (
            <div className="br:flex br:flex-col br:items-start br:gap-3">
              <Alert tone="danger">{error}</Alert>
              {refused ? null : (
                <Button variant="secondary" onClick={() => void loader.load(url)}>
                  {t('resource.retry')}
                </Button>
              )}
            </div>
          ) : (
            <div role="status" aria-label={t('form.loading')}>
              <Skeleton />
            </div>
          )}
        </Dialog>
      ) : (
        <FormDialog
          open={open}
          page={sized}
          returnFocusTo={trigger}
          onOpenChange={(value) => {
            if (!value) close();
          }}
          onSaved={saved}
        />
      )}
    </>
  );
}
