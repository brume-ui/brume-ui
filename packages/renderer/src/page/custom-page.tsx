import { PageHeader } from '@brume-ui/brume-react';
import type { CustomPage } from '@brume-ui/brume-schema';
import { PageGridContext, PageNodes } from './page-nodes';

const OUTSIDE_MODAL = { inModal: false } as const;

/** A page laid out freely with widget nodes; the one embedded Grid comes from `page.grid`. */
export function CustomPageView({ page }: { page: CustomPage }) {
  return (
    <PageGridContext.Provider value={page.grid}>
      <div className="br:flex br:flex-col br:gap-4">
        <PageHeader title={page.title} description={page.description} />
        <PageNodes nodes={page.body} context={OUTSIDE_MODAL} />
      </div>
    </PageGridContext.Provider>
  );
}
