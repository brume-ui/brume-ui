import { render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useFixedColumns } from './use-fixed-columns';

function Probe({ left, right }: { left: string[]; right: string[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const fixed = useFixedColumns({ scrollRef, left, right, actions: 'act' });
  return (
    <div ref={scrollRef}>
      {[...left, ...right, 'act'].map((id) => (
        <span key={id} ref={fixed.measure(id)} data-testid={id} style={fixed.offset(id)}>
          {id}
        </span>
      ))}
      <output>{fixed.active ? 'on' : 'off'}</output>
    </div>
  );
}

describe('useFixedColumns', () => {
  const originalRect = Element.prototype.getBoundingClientRect;
  afterEach(() => {
    Element.prototype.getBoundingClientRect = originalRect;
    vi.restoreAllMocks();
  });
  const layout = (container: number) => {
    Element.prototype.getBoundingClientRect = () => ({ width: 50 }) as DOMRect;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(container);
  };

  it('measures once without ResizeObserver or matchMedia (wide by default)', () => {
    layout(1000);
    render(<Probe left={['a', 'b']} right={['z']} />);
    expect(screen.getByText('on')).toBeTruthy();
    expect(screen.getByTestId('b').style.left).toBe('50px');
    expect(screen.getByTestId('z').style.right).toBe('50px');
    expect(screen.getByTestId('act').style.right).toBe('');
  });

  it('stays off when the scroller has no width yet (not laid out)', () => {
    layout(0);
    render(<Probe left={['a']} right={[]} />);
    expect(screen.getByText('off')).toBeTruthy();
    expect(screen.getByTestId('a').style.left).toBe('');
  });

  it('does nothing without fixed columns', () => {
    layout(1000);
    render(<Probe left={[]} right={[]} />);
    expect(screen.getByText('off')).toBeTruthy();
  });

  it('reads nothing on a table without fixed columns', () => {
    layout(1000);
    const parse = vi.spyOn(JSON, 'parse');
    render(<Probe left={[]} right={[]} />);
    expect(parse).not.toHaveBeenCalled();
  });
});
