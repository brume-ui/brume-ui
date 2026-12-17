import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { setup } from './test-utils';

afterEach(() => vi.unstubAllGlobals());

const options = [
  { label: 'North', value: 'n', depth: 0 },
  { label: 'Taipei', value: 't', depth: 1 },
  { label: 'South', value: 's', depth: 0 },
];

it('loads a scoped tree on open, cancels changes and preserves selections during search', async () => {
  const user = userEvent.setup();
  const load = vi.fn(async () => new Response(JSON.stringify({ options })));
  vi.stubGlobal('fetch', load);
  const { onChange } = setup(
    {
      type: 'tree',
      name: 'value',
      label: 'Regions',
      mode: 'leaves',
      treeUrl: '/regions',
      options: [],
      dialog: true,
      searchable: true,
    },
    { value: ['s'] },
  );
  expect(load).not.toHaveBeenCalled();
  const opener = screen.getByRole('button', { name: /Regions/ });
  await user.click(opener);
  await user.click(await screen.findByRole('treeitem', { name: /North/ }));
  await user.keyboard('{Escape}');
  expect(onChange).not.toHaveBeenCalled();
  await user.click(opener);
  await user.type(await screen.findByRole('searchbox'), 'Tai');
  await user.click(screen.getByRole('button', { name: 'Taipei' }));
  expect(document.activeElement).toBe(screen.getByRole('treeitem', { name: /Taipei/ }));
  await user.keyboard(' ');
  await user.click(screen.getByRole('button', { name: /Apply|套用/ }));
  expect(onChange).toHaveBeenCalledWith(['t', 's']);
});

it('preserves selected ids outside the current remote branch', async () => {
  const user = userEvent.setup();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: URL) => {
      const second = url.searchParams.get('page') === '2';
      return new Response(
        JSON.stringify({
          options: second ? options.slice(2) : options.slice(0, 2),
          hasMore: !second,
        }),
      );
    }),
  );
  const { onChange } = setup(
    {
      type: 'tree',
      name: 'value',
      label: 'Regions',
      mode: 'independent',
      treeUrl: '/regions',
      options: [],
      dialog: true,
      searchable: true,
    },
    { value: ['t'] },
  );
  await user.click(screen.getByRole('button', { name: /Regions/ }));
  await user.click(await screen.findByRole('button', { name: /Next|下一頁/ }));
  await user.click(await screen.findByRole('treeitem', { name: /South/ }));
  await user.click(screen.getByRole('button', { name: /Apply|套用/ }));
  expect(onChange).toHaveBeenCalledWith(['t', 's']);
});
