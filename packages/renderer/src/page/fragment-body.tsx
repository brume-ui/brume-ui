import { Alert, Button, Skeleton, useBrume } from '@brume-ui/brume-react';
import { PageNodes } from './page-nodes';
import type { FragmentState } from './use-fragment';

const IN_MODAL = { inModal: true } as const;

/** What a lazy dialog shows for a fragment: loading, a failure with retry, nothing, or its nodes. */
export function FragmentBody({ fragment }: { fragment: FragmentState }) {
  const { t } = useBrume();
  if (fragment.status === 'error')
    return (
      <div className="br:flex br:flex-col br:items-start br:gap-3">
        <Alert tone="danger">{fragment.error ?? t('renderer.fragment.error')}</Alert>
        <Button variant="secondary" onClick={fragment.retry}>
          {t('resource.retry')}
        </Button>
      </div>
    );
  if (fragment.nodes.length === 0 && fragment.status === 'loading')
    return (
      <div role="status" aria-label={t('form.loading')}>
        <Skeleton />
      </div>
    );
  if (fragment.nodes.length === 0) return <p>{t('renderer.fragment.empty')}</p>;
  return (
    <div aria-busy={fragment.status === 'loading' || undefined}>
      <PageNodes nodes={fragment.nodes} context={IN_MODAL} />
    </div>
  );
}
