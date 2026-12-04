import { Alert, useBrume } from '@brume-ui/brume-react';

/**
 * Stands in for the nodes that need the embedded form and dialog runtime (form, modal, dialogForm,
 * dialogTable). The single place to replace when those are rendered.
 */
export function NotAvailable() {
  const { t } = useBrume();
  return (
    <div data-testid="not-available">
      <Alert tone="info" role="status">
        {t('renderer.page.notAvailable')}
      </Alert>
    </div>
  );
}
