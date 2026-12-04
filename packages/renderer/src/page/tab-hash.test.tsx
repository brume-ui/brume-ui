import { BrumeProvider, createMemoryAdapter } from '@brume-ui/brume-react';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { readTabEntry, useTabHash, writeTabEntry } from './tab-hash';

describe('tab hash helpers', () => {
  it('reads one tab set out of several', () => {
    expect(readTabEntry('/p?q=1#a=x&b=y', 'b')).toBe('y');
    expect(readTabEntry('/p#a=x', 'zzz')).toBeUndefined();
    expect(readTabEntry('/p', 'a')).toBeUndefined();
  });

  it('writes one entry and keeps the others, the path and the query', () => {
    expect(writeTabEntry('/p?q=1#a=x&b=y', 'b', 'z')).toBe('/p?q=1#a=x&b=z');
    expect(writeTabEntry('/p?q=1', 'a', 'x')).toBe('/p?q=1#a=x');
    expect(writeTabEntry('/p#a=x', 'c', 'k')).toBe('/p#a=x&c=k');
  });

  it('round-trips awkward keys', () => {
    const url = writeTabEntry('/p', 'a b', 'x&y=z');
    expect(readTabEntry(url, 'a b')).toBe('x&y=z');
  });
});

function wrapperFor(adapter: ReturnType<typeof createMemoryAdapter>) {
  return ({ children }: { children: ReactNode }) => (
    <BrumeProvider adapter={adapter}>{children}</BrumeProvider>
  );
}

describe('useTabHash', () => {
  const wrap = (url: string) => {
    const adapter = createMemoryAdapter(url);
    return { adapter, wrapper: wrapperFor(adapter) };
  };

  it('selects the hash tab, the first one when it is unknown or missing', () => {
    const a = wrap('/p#tabs=second');
    expect(
      renderHook(() => useTabHash('tabs', ['first', 'second']), { wrapper: a.wrapper }).result
        .current[0],
    ).toBe('second');
    const b = wrap('/p#tabs=gone');
    expect(
      renderHook(() => useTabHash('tabs', ['first', 'second']), { wrapper: b.wrapper }).result
        .current[0],
    ).toBe('first');
    const c = wrap('/p');
    expect(
      renderHook(() => useTabHash('tabs', ['first', 'second']), { wrapper: c.wrapper }).result
        .current[0],
    ).toBe('first');
  });

  it('writes through the adapter, keeping query and other sets, and follows hashchange', () => {
    const { adapter, wrapper } = wrap('/p?q=1#other=o');
    const { result } = renderHook(() => useTabHash('tabs', ['first', 'second']), {
      wrapper,
    });
    act(() => result.current[1]('second'));
    expect(adapter.currentUrl()).toBe('/p?q=1#other=o&tabs=second');
    expect(result.current[0]).toBe('second');
    const visit = adapter.calls.find((c) => c.fn === 'visit');
    expect(visit?.args[1]).toMatchObject({ preserveScroll: true, preserveState: true });
    // Back / forward: the URL changes elsewhere, then the browser says so.
    act(() => adapter.visit('/p?q=1#other=o&tabs=first'));
    act(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(result.current[0]).toBe('first');
  });
});
