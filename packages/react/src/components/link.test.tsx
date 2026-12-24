import { act, fireEvent, render, screen } from '@testing-library/react';
import { Download } from 'lucide-react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { VisitOptions } from '../adapter';
import { createMemoryAdapter } from '../memory-adapter';
import { BrumeProvider } from '../provider';
import { Link, LinkButton } from './link';

function setup(ui: ReactNode) {
  const adapter = createMemoryAdapter('/admin');
  render(<BrumeProvider adapter={adapter}>{ui}</BrumeProvider>);
  return adapter;
}
const visits = (adapter: ReturnType<typeof createMemoryAdapter>) =>
  adapter.calls.filter((c) => c.fn === 'visit');

describe('Link', () => {
  it('is a real link; a plain left click visits through the adapter', () => {
    const adapter = setup(<Link href="/admin/orders/1">訂單 1</Link>);
    const link = screen.getByRole('link', { name: '訂單 1' });
    expect(link.getAttribute('href')).toBe('/admin/orders/1');
    expect(fireEvent.click(link)).toBe(false);
    expect(visits(adapter).map((c) => c.args[0])).toEqual(['/admin/orders/1']);
  });

  it('leaves modified and middle clicks to the browser', () => {
    const adapter = setup(<Link href="/admin/orders/1">訂單 1</Link>);
    const link = screen.getByRole('link');
    expect(fireEvent.click(link, { metaKey: true })).toBe(true);
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(true);
    expect(fireEvent.click(link, { button: 1 })).toBe(true);
    expect(visits(adapter)).toHaveLength(0);
  });

  it('external links open a new tab, say so to screen readers and skip the adapter', () => {
    const adapter = setup(
      <Link href="https://example.com" external>
        官網
      </Link>,
    );
    const link = screen.getByRole('link', { name: '官網（另開新分頁）' });
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByText('（另開新分頁）').className).toContain('br:sr-only');
    fireEvent.click(link);
    expect(visits(adapter)).toHaveLength(0);
  });

  it('links to another origin are native even when not marked external', () => {
    const adapter = setup(<Link href="https://other.example/x">別站</Link>);
    const link = screen.getByRole('link', { name: '別站' });
    expect(link.hasAttribute('target')).toBe(false);
    expect(fireEvent.click(link)).toBe(true);
    expect(visits(adapter)).toHaveLength(0);
  });

  it('download links are native', () => {
    const adapter = setup(
      <Link href="/files/a.pdf" download="a.pdf" iconStart={Download}>
        a.pdf
      </Link>,
    );
    const link = screen.getByRole('link', { name: 'a.pdf' });
    expect(link.getAttribute('download')).toBe('a.pdf');
    expect(fireEvent.click(link)).toBe(true);
    expect(visits(adapter)).toHaveLength(0);
  });

  it('button variant takes the Button look', () => {
    setup(
      <Link href="/admin/new" variant="button" buttonVariant="primary">
        新增
      </Link>,
    );
    expect(screen.getByRole('link').className).toContain('br:bg-accent');
  });
});

describe('Link as a button: loading', () => {
  const press = () => {
    const adapter = setup(
      <Link href="/admin/report?range=90" variant="button">
        近 90 天
      </Link>,
    );
    const link = screen.getByRole('link', { name: '近 90 天' });
    fireEvent.click(link);
    return { adapter, link, options: visits(adapter)[0]?.args[1] as VisitOptions };
  };

  it('spins from the start of its visit to the end, keeping its name', () => {
    const { link, options } = press();
    expect(link.getAttribute('aria-busy')).toBeNull();
    act(() => options.onStart?.());
    expect(link.getAttribute('aria-busy')).toBe('true');
    expect(link.querySelector('svg.br\\:animate-spin')).not.toBeNull();
    expect(screen.getByRole('link', { name: '近 90 天' })).toBe(link);
    act(() => options.onFinish?.());
    expect(link.getAttribute('aria-busy')).toBeNull();
    expect(link.querySelector('svg')).toBeNull();
  });

  it('ignores another press while loading, and works again afterwards', () => {
    const { adapter, link, options } = press();
    act(() => options.onStart?.());
    expect(fireEvent.click(link)).toBe(false);
    expect(visits(adapter)).toHaveLength(1);
    act(() => options.onFinish?.());
    fireEvent.click(link);
    expect(visits(adapter)).toHaveLength(2);
  });

  it('does not spin when the visit never starts (an unsaved form said no)', () => {
    const { link } = press();
    expect(link.getAttribute('aria-busy')).toBeNull();
  });
});

describe('Link as a button: scroll', () => {
  const preserveScroll = (href: string) => {
    const adapter = createMemoryAdapter('/admin/report?range=30');
    const { unmount } = render(
      <BrumeProvider adapter={adapter}>
        <Link href={href} variant="button">
          go
        </Link>
      </BrumeProvider>,
    );
    fireEvent.click(screen.getByRole('link'));
    unmount();
    return (visits(adapter)[0]?.args[1] as VisitOptions | undefined)?.preserveScroll;
  };

  it("stays put when it only changes the current page's query", () => {
    expect(preserveScroll('/admin/report?range=90')).toBe(true);
    expect(preserveScroll('?range=90')).toBe(true);
  });

  it('starts at the top of another page, and lets an anchor scroll', () => {
    expect(preserveScroll('/admin/orders')).toBe(false);
    expect(preserveScroll('/admin/report?range=90#products')).toBe(false);
  });
});

describe('LinkButton', () => {
  it('is a button with the text-link look that runs onClick', () => {
    const onClick = vi.fn();
    setup(<LinkButton onClick={onClick}>ORD-1</LinkButton>);
    const button = screen.getByRole('button', { name: 'ORD-1' });
    expect(button.getAttribute('type')).toBe('button');
    expect(button.className).toContain('br:underline');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });
});
