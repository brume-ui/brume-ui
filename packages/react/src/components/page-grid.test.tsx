import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageGrid } from './page-grid';

describe('PageGrid', () => {
  it('lays columns on a 12-column grid that stacks below md', () => {
    const { container } = render(
      <PageGrid
        columns={[
          { width: 7, children: <p>左</p> },
          { width: 5, children: <p>右</p> },
        ]}
      />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.dataset.brumePageRow).toBe('7,5');
    expect(root.className).toContain('br:max-md:grid-cols-1');
    expect(root.className).toContain('br:md:grid-cols-12');
    const cols = Array.from(root.children) as HTMLElement[];
    expect(cols[0]?.className).toContain('br:md:col-span-7');
    expect(cols[1]?.className).toContain('br:md:col-span-5');
    expect(cols.every((c) => c.className.includes('br:min-w-0'))).toBe(true);
    expect(screen.getByText('左')).toBeTruthy();
  });

  it('clamps an out-of-range width into 1–12', () => {
    const { container } = render(
      <PageGrid
        columns={[
          { width: 99, children: 'a' },
          { width: 0, children: 'b' },
        ]}
      />,
    );
    const cols = Array.from((container.firstElementChild as HTMLElement).children);
    expect(cols[0]?.className).toContain('br:md:col-span-12');
    expect(cols[1]?.className).toContain('br:md:col-span-1');
    expect(cols.map((c) => c.getAttribute('data-brume-col'))).toEqual(['12', '1']);
  });
});
