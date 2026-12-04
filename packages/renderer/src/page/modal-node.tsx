import { Dialog } from '@brume-ui/brume-react';
import type { PageNode } from '@brume-ui/brume-schema';
import { useRef, useState } from 'react';
import { FragmentBody } from './fragment-body';
import { type PageNodeContext, PageNodes } from './page-nodes';
import { isButtonHref } from './safe-href';
import { TriggerButton } from './trigger-button';
import { useFragment } from './use-fragment';

type ModalDef = Extract<PageNode, { type: 'modal' }>;
const IN_MODAL: PageNodeContext = { inModal: true };

/** Lives only while the dialog is open, so each opening fetches afresh. */
function LazyContent({ url }: { url: string }) {
  return <FragmentBody fragment={useFragment(url)} />;
}

/** Trigger and dialog; static children render with the page, a lazy URL is fetched on opening. */
export function ModalNode({ node }: { node: ModalDef }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [opening, setOpening] = useState({ open: false, n: 0 });
  const lazy = node.lazyUrl;
  return (
    <>
      <TriggerButton
        ref={trigger}
        trigger={node.trigger}
        disabled={lazy !== undefined && !isButtonHref(lazy)}
        onClick={() => setOpening((o) => ({ open: true, n: o.n + 1 }))}
      />
      <Dialog
        open={opening.open}
        onOpenChange={(open) => setOpening((o) => ({ ...o, open }))}
        title={node.title}
        size={node.size}
        restoreFocusRef={trigger}
      >
        {lazy !== undefined ? (
          <LazyContent key={opening.n} url={lazy} />
        ) : (
          <PageNodes nodes={node.children ?? []} context={IN_MODAL} />
        )}
      </Dialog>
    </>
  );
}
