import { Button, Dialog, useBrume } from '@brume-ui/brume-react';
import type { PageNode } from '@brume-ui/brume-schema';
import { useRef, useState } from 'react';
import { FragmentBody } from './fragment-body';
import { isButtonHref } from './safe-href';
import { TriggerButton } from './trigger-button';
import { useFragment } from './use-fragment';

type DialogTableDef = Extract<PageNode, { type: 'dialogTable' }>;

function TableContent({ url }: { url: string }) {
  const { t } = useBrume();
  const [requested, setRequested] = useState(1);
  const fragment = useFragment(url, { page: requested });
  const current = fragment.page ?? requested;
  const paged = fragment.page !== undefined || fragment.hasMore !== undefined;
  const busy = fragment.status === 'loading';
  return (
    <div className="br:flex br:flex-col br:gap-3">
      <FragmentBody fragment={fragment} />
      {paged && fragment.status !== 'error' ? (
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
            disabled={busy || fragment.hasMore !== true}
            onClick={() => setRequested(current + 1)}
          >
            {t('pagination.next')}
          </Button>
        </nav>
      ) : null}
    </div>
  );
}

/** A dialog holding a lazily fetched table, with previous/next when the server pages it. */
export function DialogTableNode({ node }: { node: DialogTableDef }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [opening, setOpening] = useState({ open: false, n: 0 });
  return (
    <>
      <TriggerButton
        ref={trigger}
        trigger={node.trigger}
        disabled={!isButtonHref(node.url)}
        onClick={() => setOpening((o) => ({ open: true, n: o.n + 1 }))}
      />
      <Dialog
        open={opening.open}
        onOpenChange={(open) => setOpening((o) => ({ ...o, open }))}
        title={node.title}
        size={node.size}
        restoreFocusRef={trigger}
      >
        <TableContent key={opening.n} url={node.url} />
      </Dialog>
    </>
  );
}
