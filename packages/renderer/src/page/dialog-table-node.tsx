import { Button, Dialog, useBrume } from '@brume-ui/brume-react';
import type { PageNode } from '@brume-ui/brume-schema';
import { type RefObject, useRef, useState } from 'react';
import { FragmentBody } from './fragment-body';
import { isButtonHref } from './safe-href';
import { TriggerButton } from './trigger-button';
import { useFragment } from './use-fragment';
import { useOpenings } from './use-openings';

type DialogTableDef = Extract<PageNode, { type: 'dialogTable' }>;

function TableContent({ url }: { url: string }) {
  const { t } = useBrume();
  const [requested, setRequested] = useState(1);
  const fragment = useFragment(url, { page: requested });
  // The server's page once it answered; the asked-for page while loading or after a failure.
  const current = fragment.status === 'ready' ? (fragment.page ?? requested) : requested;
  const paged = fragment.page !== undefined || fragment.hasMore !== undefined;
  const busy = fragment.status === 'loading';
  return (
    <div className="br:flex br:flex-col br:gap-3">
      <FragmentBody fragment={fragment} />
      {paged ? (
        <nav
          aria-label={t('pagination.label')}
          className="br:flex br:items-center br:justify-end br:gap-3"
        >
          <Button
            variant="secondary"
            size="sm"
            disabled={busy || current <= 1}
            onClick={() => setRequested(current - 1)}
          >
            {t('pagination.previous')}
          </Button>
          <span aria-live="polite">{t('pagination.page', { page: current })}</span>
          <Button
            variant="secondary"
            size="sm"
            disabled={busy || fragment.status !== 'ready' || fragment.hasMore !== true}
            onClick={() => setRequested(current + 1)}
          >
            {t('pagination.next')}
          </Button>
        </nav>
      ) : null}
    </div>
  );
}

export interface DialogTableDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  size?: DialogTableDef['size'];
  /** Fetched on every opening (with `page=N` once paged). */
  url: string;
  /** Where focus goes on close (the element that opened it). */
  restoreFocusRef?: RefObject<HTMLElement | null>;
}

/** The dialog itself, opened and closed by its owner; every opening starts again at page 1. */
export function DialogTableDialog({
  open,
  onOpenChange,
  title,
  size,
  url,
  restoreFocusRef,
}: DialogTableDialogProps) {
  const opening = useOpenings(open);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      size={size}
      restoreFocusRef={restoreFocusRef}
    >
      <TableContent key={opening} url={url} />
    </Dialog>
  );
}

/** A dialog holding a lazily fetched table, with previous/next when the server pages it. */
export function DialogTableNode({ node }: { node: DialogTableDef }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <TriggerButton
        ref={trigger}
        trigger={node.trigger}
        disabled={!isButtonHref(node.url)}
        onClick={() => setOpen(true)}
      />
      <DialogTableDialog
        open={open}
        onOpenChange={setOpen}
        title={node.title}
        size={node.size}
        url={node.url}
        restoreFocusRef={trigger}
      />
    </>
  );
}
