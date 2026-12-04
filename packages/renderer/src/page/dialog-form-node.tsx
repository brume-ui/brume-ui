import { Alert, Button, Dialog, isSafeHref, Skeleton, useBrume } from '@brume-ui/brume-react';
import type { AfterSave, FormSubmitSuccess, PageNode } from '@brume-ui/brume-schema';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { FormDialog } from '../form/form-dialog';
import { useFormLoader } from '../grid/resource/use-form-loader';
import { followSaved } from './followup';
import { isButtonHref, isSameOrigin } from './safe-href';
import { TriggerButton } from './trigger-button';

type DialogFormDef = Extract<PageNode, { type: 'dialogForm' }>;

export interface DialogFormDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** The form's URL, loaded on every opening. */
  url: string;
  /** The stand-in dialog's title until the form has loaded (the trigger's label). */
  title: string;
  /** Wins over the form's own size. */
  size?: DialogFormDef['size'];
  /** Where focus goes on close (the element that opened it). */
  returnFocusRef?: RefObject<HTMLElement | null>;
  /** After a save that stays on this page (the page behind is reloading). */
  onSaved?(): void;
}

/**
 * The existing form dialog, opened and closed by its owner; the form is loaded on every opening.
 * Until it has loaded (loading, a failure with retry, a refused URL) one dialog titled `title`
 * stands in, so a failure and its retry never swap the dialog under the user.
 */
export function DialogFormDialog({
  open,
  onOpenChange,
  url,
  title,
  size,
  returnFocusRef,
  onSaved,
}: DialogFormDialogProps) {
  const { adapter, t } = useBrume();
  const loader = useFormLoader();
  const { load } = loader;
  // A URL on another origin is never requested: the load would carry the session's CSRF header.
  const unsafe = !isButtonHref(url);
  const refused = unsafe || !isSameOrigin(url);
  const loaded = loader.page;
  // The node's size wins over the form's; the object keeps its identity until either changes.
  const sized = useMemo(() => (loaded && size ? { ...loaded, size } : loaded), [loaded, size]);
  useEffect(() => {
    if (open && !refused) void load(url);
  }, [open, refused, url, load]);
  function close() {
    loader.clear();
    onOpenChange(false);
  }
  function saved(result: FormSubmitSuccess, after: AfterSave) {
    const target = result.feedback?.redirect ?? (after === 'view' ? result.urls.view : undefined);
    if (target !== undefined) {
      if (followSaved(adapter, target) === 'visited') return;
      // A target that fails the URL allow-list is dropped. The save happened, so the dialog
      // closes and the page behind it reloads instead of nothing happening.
      close();
      followSaved(adapter);
      onSaved?.();
      return;
    }
    const again =
      after === 'edit' ? result.urls.edit : after === 'create' ? result.urls.create : undefined;
    if (again && isSafeHref(again)) void load(again);
    else close();
    // The page behind the dialog shows the new data.
    followSaved(adapter);
    onSaved?.();
  }
  const error = unsafe
    ? t('renderer.fragment.error')
    : refused
      ? t('renderer.fragment.crossOrigin')
      : loader.error;
  return open && !sized ? (
    <Dialog
      open
      title={title}
      size={size}
      restoreFocusRef={returnFocusRef}
      onOpenChange={(value) => {
        if (!value) close();
      }}
    >
      {error ? (
        <div className="br:flex br:flex-col br:items-start br:gap-3">
          <Alert tone="danger">{error}</Alert>
          {refused ? null : (
            <Button variant="secondary" onClick={() => void load(url)}>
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
      returnFocusTo={returnFocusRef}
      onOpenChange={(value) => {
        if (!value) close();
      }}
      onSaved={saved}
    />
  );
}

/** Trigger plus the form dialog; a URL that fails the button-link rule leaves it disabled. */
export function DialogFormNode({ node }: { node: DialogFormDef }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const url = node.url;
  return (
    <>
      <TriggerButton
        ref={trigger}
        trigger={node.trigger}
        disabled={!isButtonHref(url)}
        onClick={() => {
          if (isButtonHref(url)) setOpen(true);
        }}
      />
      <DialogFormDialog
        open={open}
        onOpenChange={setOpen}
        url={url}
        title={node.trigger.label}
        size={node.size}
        returnFocusRef={trigger}
      />
    </>
  );
}
