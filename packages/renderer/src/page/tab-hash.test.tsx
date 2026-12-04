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
    // An address change only: no visit (no request), one replaceUrl.
    expect(adapter.calls.map((c) => c.fn)).toEqual(['replaceUrl']);
    // Back / forward: the URL changes elsewhere, then the browser says so.
    act(() => adapter.replaceUrl?.('/p?q=1#other=o&tabs=first'));
    act(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(result.current[0]).toBe('first');
  });

  it('falls back to history.replaceState when the adapter has no replaceUrl', () => {
    window.history.replaceState({ k: 1 }, '', '/p?q=1');
    const memory = createMemoryAdapter('/p?q=1');
    const adapter = { ...memory, replaceUrl: undefined };
    const wrapper = wrapperFor(adapter);
    const before = window.history.length;
    const { result } = renderHook(() => useTabHash('tabs', ['a', 'b']), { wrapper });
    act(() => result.current[1]('b'));
    expect(window.location.search + window.location.hash).toBe('?q=1#tabs=b');
    expect(window.history.length).toBe(before);
    expect(window.history.state).toEqual({ k: 1 });
    window.history.replaceState(null, '', '/');
  });
});

describe('useTabHash stale and lagging writes', () => {
  it('a choice never revives after the URL has moved and come back', () => {
    const adapter = createMemoryAdapter('/p');
    const { result, rerender } = renderHook(() => useTabHash('tabs', ['a', 'b']), {
      wrapper: wrapperFor(adapter),
    });
    act(() => result.current[1]('b'));
    expect(result.current[0]).toBe('b');
    // Back to the original URL on the same path: the same hook instance must follow the URL.
    act(() => adapter.visit('/p'));
    rerender();
    expect(result.current[0]).toBe('a');
  });

  it('two sets switched in one tick on a lagging adapter keep both entries', () => {
    const memory = createMemoryAdapter('/p?q=1');
    const applied: string[] = [];
    // Applies writes later, like Inertia's queued client visits.
    const lagging = {
      ...memory,
      replaceUrl: (url: string) => {
        applied.push(url);
      },
    };
    const wrapper = wrapperFor(lagging);
    const one = renderHook(() => useTabHash('one', ['a', 'b']), { wrapper });
    const two = renderHook(() => useTabHash('two', ['x', 'y']), { wrapper });
    act(() => {
      one.result.current[1]('b');
      two.result.current[1]('y');
    });
    expect(applied).toEqual(['/p?q=1#one=b', '/p?q=1#one=b&two=y']);
  });
});
