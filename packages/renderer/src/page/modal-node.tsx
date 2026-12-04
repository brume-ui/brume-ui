import { Dialog } from '@brume-ui/brume-react';
import type { PageNode } from '@brume-ui/brume-schema';
import { type RefObject, useRef, useState } from 'react';
import { FragmentBody } from './fragment-body';
import { type PageNodeContext, PageNodes } from './page-nodes';
import { isButtonHref } from './safe-href';
import { TriggerButton } from './trigger-button';
import { useFragment } from './use-fragment';
import { useOpenings } from './use-openings';

type ModalDef = Extract<PageNode, { type: 'modal' }>;
const IN_MODAL: PageNodeContext = { inModal: true };

/** Lives only while the dialog is open, so each opening fetches afresh. */
function LazyContent({ url }: { url: string }) {
  return <FragmentBody fragment={useFragment(url)} />;
}

export interface ModalDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  size?: ModalDef['size'];
  /** Fetched on every opening; without it `nodes` are shown. */
  lazyUrl?: string;
  nodes?: PageNode[];
  /** Where focus goes on close (the element that opened it). */
  restoreFocusRef?: RefObject<HTMLElement | null>;
}

/** The modal itself, opened and closed by its owner: static nodes, or a fragment fetched on opening. */
export function ModalDialog({
  open,
  onOpenChange,
  title,
  size,
  lazyUrl,
  nodes,
  restoreFocusRef,
}: ModalDialogProps) {
  const opening = useOpenings(open);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      size={size}
      restoreFocusRef={restoreFocusRef}
    >
      {lazyUrl !== undefined ? (
        <LazyContent key={opening} url={lazyUrl} />
      ) : (
        <PageNodes nodes={nodes ?? []} context={IN_MODAL} />
      )}
    </Dialog>
  );
}

/** Trigger and dialog; static children render with the page, a lazy URL is fetched on opening. */
export function ModalNode({ node }: { node: ModalDef }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const lazy = node.lazyUrl;
  return (
    <>
      <TriggerButton
        ref={trigger}
        trigger={node.trigger}
        disabled={lazy !== undefined && !isButtonHref(lazy)}
        onClick={() => setOpen(true)}
      />
      <ModalDialog
        open={open}
        onOpenChange={setOpen}
        title={node.title}
        size={node.size}
        lazyUrl={lazy}
        nodes={node.children}
        restoreFocusRef={trigger}
      />
    </>
  );
}
