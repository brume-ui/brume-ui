import { Alert, Button, Dialog, isSafeHref, useBrume } from '@brume-ui/brume-react';
import type { AfterSave, FormSubmitSuccess, PageNode } from '@brume-ui/brume-schema';
import { useMemo, useRef, useState } from 'react';
import { FormDialog } from '../form/form-dialog';
import { useFormLoader } from '../grid/resource/use-form-loader';
import { isButtonHref } from './safe-href';
import { TriggerButton } from './trigger-button';

type DialogFormDef = Extract<PageNode, { type: 'dialogForm' }>;

/** Trigger plus the existing form dialog; the form is loaded on every opening. */
export function DialogFormNode({ node }: { node: DialogFormDef }) {
  const { adapter, t } = useBrume();
  const loader = useFormLoader();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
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
    void loader.load(url);
  }
  function close() {
    setOpen(false);
    loader.clear();
  }
  function saved(result: FormSubmitSuccess, after: AfterSave) {
    const redirect = result.feedback?.redirect;
    if (redirect) {
      if (isSafeHref(redirect)) adapter.visit(redirect);
      return;
    }
    const next = after === 'view' ? result.urls.view : undefined;
    if (next && isSafeHref(next)) {
      adapter.visit(next);
      return;
    }
    const again =
      after === 'edit' ? result.urls.edit : after === 'create' ? result.urls.create : undefined;
    if (again && isSafeHref(again)) void loader.load(again);
    else close();
    // The page behind the dialog shows the new data.
    adapter.reload({ only: ['envelope'] });
  }
  return (
    <>
      <TriggerButton
        ref={trigger}
        trigger={node.trigger}
        disabled={!isButtonHref(url)}
        onClick={openDialog}
      />
      {loader.error && open ? (
        <Dialog
          open
          title={t('form.loading')}
          size={node.size}
          restoreFocusRef={trigger}
          onOpenChange={(value) => {
            if (!value) close();
          }}
        >
          <div className="br:flex br:flex-col br:items-start br:gap-3">
            <Alert tone="danger">{loader.error}</Alert>
            <Button variant="secondary" onClick={() => void loader.load(url)}>
              {t('resource.retry')}
            </Button>
          </div>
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
