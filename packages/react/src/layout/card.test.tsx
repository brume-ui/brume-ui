import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createMemoryAdapter } from '../memory-adapter';
import { BrumeProvider } from '../provider';
import { Card } from './card';

function wrap(node: React.ReactNode) {
  return render(<BrumeProvider adapter={createMemoryAdapter()}>{node}</BrumeProvider>);
}

describe('Card', () => {
  it('keeps the plain title + body markup', () => {
    render(<Card title="基本">內容</Card>);
    expect(screen.getByRole('heading', { name: '基本' })).toBeTruthy();
    expect(screen.getByText('內容')).toBeTruthy();
  });

  it('shows a description, tools and a tone bar; flush drops the inner padding', () => {
    const { container } = render(
      <Card
        title="訂單"
        description="本月"
        tone="danger"
        flush
        tools={<button type="button">匯出</button>}
      >
        <p>body</p>
      </Card>,
    );
    expect(screen.getByText('本月')).toBeTruthy();
    expect(screen.getByRole('button', { name: '匯出' })).toBeTruthy();
    const section = container.querySelector('section');
    expect(section?.getAttribute('data-tone')).toBe('danger');
    expect(screen.getByText('body').parentElement?.className).not.toContain('br:p-5');
  });

  it('collapsible: aria-expanded toggles and the body hides but stays mounted', () => {
    wrap(
      <Card title="進階" collapsible>
        <p>細節</p>
      </Card>,
    );
    const toggle = screen.getByRole('button', { name: /進階/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByText('細節', { selector: 'p' }).closest('[hidden]')).toBeTruthy();
    expect(document.getElementById(toggle.getAttribute('aria-controls') ?? '')).toBeTruthy();
    fireEvent.click(toggle);
    expect(screen.getByText('細節').closest('[hidden]')).toBeNull();
  });

  it('defaultCollapsed does not mount children until first expanded, then keeps them', () => {
    wrap(
      <Card title="進階" collapsible defaultCollapsed>
        <p>細節</p>
      </Card>,
    );
    expect(screen.queryByText('細節')).toBeNull();
    const toggle = screen.getByRole('button', { name: /進階/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(screen.getByText('細節')).toBeTruthy();
    fireEvent.click(toggle);
    expect(screen.getByText('細節', { selector: 'p' }).closest('[hidden]')).toBeTruthy();
  });
});
