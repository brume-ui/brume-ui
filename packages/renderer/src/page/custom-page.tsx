import { PageHeader, useBrume } from '@brume-ui/brume-react';
import type { CustomPage } from '@brume-ui/brume-schema';
import { PageGridContext, PageNodes } from './page-nodes';

const OUTSIDE_MODAL = { inModal: false } as const;

/** A page laid out freely with widget nodes; the one embedded Grid comes from `page.grid`. */
export function CustomPageView({ page }: { page: CustomPage }) {
  const { adapter } = useBrume();
  // Another page (another path) starts with fresh tab and card memory; a refresh of the same path
  // (a Grid filter, a save that reloads) keeps everything mounted.
  const identity = adapter.currentUrl().split(/[?#]/)[0];
  return (
    <PageGridContext.Provider value={page.grid}>
      <div className="br:flex br:flex-col br:gap-4">
        <PageHeader title={page.title} description={page.description} />
        <PageNodes key={identity} nodes={page.body} context={OUTSIDE_MODAL} />
      </div>
    </PageGridContext.Provider>
  );
}
