import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { Timeline } from './timeline';

it('supports keyboard paging, waiting, retry and exhaustion', async () => {
  const user = userEvent.setup();
  const props = {
    label: '訂單歷程',
    empty: '尚無紀錄',
    items: [{ id: '1', title: '已寄出', time: '今天', detail: '宅配' }],
  };
  const more = { label: '載入更早', onLoad: vi.fn() };
  const { rerender } = render(<Timeline {...props} more={more} />);
  await user.tab();
  await user.keyboard('{Enter}');
  expect(more.onLoad).toHaveBeenCalledTimes(1);
  rerender(<Timeline {...props} more={{ ...more, loading: true }} />);
  await user.click(screen.getByRole('button'));
  expect(more.onLoad).toHaveBeenCalledTimes(1);
  rerender(
    <Timeline {...props} more={{ ...more, error: { message: '失敗', retryLabel: '重試' } }} />,
  );
  expect(screen.getByRole('alert').textContent).toBe('失敗');
  await user.click(screen.getByRole('button', { name: '重試' }));
  expect(more.onLoad).toHaveBeenCalledTimes(2);
  rerender(
    <Timeline {...props} items={[...props.items, { id: '2', title: '已付款', time: '昨天' }]} />,
  );
  expect(screen.getAllByRole('listitem').map((x) => x.textContent)).toEqual([
    '今天已寄出宅配',
    '昨天已付款',
  ]);
  expect(screen.queryByRole('button')).toBeNull();
});
it('renders an empty activity log', () => {
  render(<Timeline label="操作紀錄" items={[]} empty="尚無活動" />);
  expect(screen.getByText('尚無活動')).toBeTruthy();
});
