import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { renderWithBrume } from '../../test-utils';
import type { RemoteOptionsSource } from '../use-remote-options';
import { RemoteListbox } from './remote-listbox';

const option = (value: string) => ({ value, label: `Store ${value}` });
const page = (ids: string[], hasMore = false) => ({
  data: ids.map(option),
  pagination: { hasMore },
});
function field(
  scopeKey: string,
  request: ReturnType<typeof vi.fn>,
  resolveLabels = vi.fn(async (ids: string[]) => ids.map(option).reverse()),
) {
  const source = {
    scopeKey,
    enabled: true,
    request,
    resolveLabels,
    cancel: vi.fn(),
  } as unknown as RemoteOptionsSource;
  return (
    <RemoteListbox label="Stores" source={source} value={['59', '2']} onChange={vi.fn()} max={2} />
  );
}
test('preserves off-page selection order and retries a failed next page without duplicates', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(page(['1', '2'], true))
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(page(['1', '3']));
  const { container } = renderWithBrume(field('east', request), { locale: 'en' });
  fireEvent.click(await screen.findByText('Load more'));
  fireEvent.click(await screen.findByText('Retry'));
  await screen.findByText('Store 3');
  expect(request.mock.calls.map(([params]) => params.page)).toEqual([1, 2, 2]);
  expect(screen.getAllByText('Store 1')).toHaveLength(1);
  expect(
    Array.from(
      container.querySelectorAll('[data-pane="selected"] [role="option"]'),
      (el) => el.textContent,
    ),
  ).toEqual(['Store 59', 'Store 2']);
});
test('drops stale results on parent change and retries label hydration separately', async () => {
  let finish!: (v: unknown) => void;
  const old = vi.fn(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const { rerender } = renderWithBrume(field('east', old), { locale: 'en' });
  await waitFor(() => expect(old).toHaveBeenCalled());
  const fresh = vi.fn().mockResolvedValue(page(['7']));
  rerender(
    field(
      'west',
      fresh,
      vi
        .fn()
        .mockRejectedValueOnce(new Error())
        .mockResolvedValueOnce([option('59'), option('2')]),
    ),
  );
  fireEvent.click(await screen.findByText('Retry'));
  await screen.findByText('Store 59');
  await screen.findByText('Store 7');
  await act(async () => finish(page(['88'])));
  expect(screen.queryByText('Store 88')).toBeNull();
  expect(fresh).toHaveBeenCalledTimes(1);
});
