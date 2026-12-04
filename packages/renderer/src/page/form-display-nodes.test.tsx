import type { FormDef } from '@brume-ui/brume-schema';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Nodes } from '../form/layout/nodes';
import { useFormState } from '../form/use-form-state';
import { renderWithBrume } from '../test-utils';

function Harness({ form }: { form: FormDef }) {
  const api = useFormState(form, {});
  return <Nodes nodes={form.nodes} api={api} idPrefix="t" layout="stacked" />;
}

describe('display nodes inside a form layout', () => {
  it('renders alert, callout, markdown, code and table, with text as text', async () => {
    const { container } = renderWithBrume(
      <Harness
        form={{
          layout: 'stacked',
          nodes: [
            { type: 'alert', tone: 'warning', text: '<script>alert(1)</script>' },
            { type: 'callout', tone: 'info', title: 'Note', text: 'callout body' },
            { type: 'markdown', text: '**strong**' },
            { type: 'code', code: 'echo "hi"' },
            {
              type: 'table',
              columns: [{ key: 'a', label: 'Col' }],
              rows: [{ a: { type: 'link', text: 'bad', href: 'javascript:alert(1)' } }],
            },
          ],
        }}
      />,
    );
    expect(screen.getByText('<script>alert(1)</script>')).toBeTruthy();
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByText('callout body')).toBeTruthy();
    expect(await screen.findByText('strong')).toBeTruthy();
    expect(screen.getByText('echo "hi"')).toBeTruthy();
    expect(screen.getByText('bad')).toBeTruthy();
    expect(container.querySelector('a[href^="javascript"]')).toBeNull();
    expect(screen.queryByText(/Unsupported form node/)).toBeNull();
  });
});
