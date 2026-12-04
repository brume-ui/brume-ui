import type { EmbeddedList, ListPage } from '@brume-ui/brume-schema';
import { useMemo } from 'react';
import { GridView } from './grid/grid-view';
import { ResourceGridView } from './grid/resource/resource-grid';

export { hrefForPage } from './grid/use-grid-navigation';

function Body({ page, embedded }: { page: ListPage; embedded: boolean }) {
  return page.resource || page.quickCreate ? (
    <ResourceGridView key={page.gridId} page={page} embedded={embedded} />
  ) : (
    <GridView page={page} embedded={embedded} />
  );
}

export const ListPageView = ({ page }: { page: ListPage }) => <Body page={page} embedded={false} />;

/**
 * The list without its page frame. `embedded` leaves out the title row (a custom page has its own);
 * the toolbar, filters, table, pagination, editing and URL handling are exactly the list page's.
 */
export function ListBody({ page, embedded }: { page: EmbeddedList; embedded?: boolean }) {
  // One stable object per schema, so the Grid's memoised state keeps its identity between renders.
  const list = useMemo<ListPage>(() => ({ ...page, type: 'list' }), [page]);
  return <Body page={list} embedded={embedded === true} />;
}
