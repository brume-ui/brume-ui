import type { BrumeAdapter } from '@brume-ui/brume-react';
import { isSafeHref } from '@brume-ui/brume-react';

/**
 * What every page-embedded save does next. A server redirect that passes the URL allow-list is
 * followed; one that does not is dropped (nothing runs). With no redirect the page behind the form
 * refreshes its envelope, the same mechanism the Grid uses.
 */
export function followSaved(
  adapter: BrumeAdapter,
  redirect?: string,
): 'visited' | 'blocked' | 'reloaded' {
  if (redirect !== undefined) {
    if (!isSafeHref(redirect)) return 'blocked';
    adapter.visit(redirect);
    return 'visited';
  }
  adapter.reload({ only: ['envelope'] });
  return 'reloaded';
}
