import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter } from '../../memory-adapter';
import { BrumeProvider } from '../../provider';
import type { MapCanvasProps } from './canvas-contract';
import { MapInput, type MapInputProps, MapSearchError, mapChunks } from './map-input';

// The real canvases (Leaflet, Google) must never load in these shell tests.
vi.mock('./leaflet-canvas', () => {
  throw new Error('the Leaflet chunk must not load here');
});
vi.mock('./google-canvas', () => {
  throw new Error('the Google chunk must not load here');
});

let canvas: MapCanvasProps | null = null;
function FakeCanvas(props: MapCanvasProps) {
  canvas = props;
  return (
    <div data-testid="canvas" data-interactive={String(props.interactive)}>
      {props.point ? `${props.point.lat},${props.point.lng}` : 'none'}
    </div>
  );
}
function fakeChunks() {
  const load = () => Promise.resolve({ default: FakeCanvas as ComponentType<MapCanvasProps> });
  vi.spyOn(mapChunks, 'leaflet').mockImplementation(load);
  vi.spyOn(mapChunks, 'google').mockImplementation(load);
}

function Harness(props: Partial<MapInputProps> & { initial?: { lat?: string; lng?: string } }) {
  const { initial, ...rest } = props;
  return (
    <BrumeProvider adapter={createMemoryAdapter()}>
      <Controlled initial={initial ?? {}} {...rest} />
    </BrumeProvider>
  );
}

import { useState } from 'react';

function Controlled({
  initial,
  onChange,
  ...rest
}: Partial<MapInputProps> & { initial: { lat?: string; lng?: string } }) {
  const [value, setValue] = useState(initial);
  return (
    <MapInput
      provider="leaflet"
      label="Spot"
      {...rest}
      value={value}
      onChange={(v) => {
        setValue(v);
        onChange?.(v);
      }}
    />
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  canvas = null;
});

describe('MapInput shell', () => {
  it('shows two labelled decimal inputs and the lazy canvas', async () => {
    fakeChunks();
    render(<Harness initial={{ lat: '25.0339', lng: '121.5645' }} />);
    expect((await screen.findByTestId('canvas')).textContent).toBe('25.0339,121.5645');
    const lat = screen.getByLabelText('緯度');
    expect(lat.getAttribute('inputmode')).toBe('decimal');
    expect((screen.getByLabelText('經度') as HTMLInputElement).value).toBe('121.5645');
  });

  it('typed coordinates move the marker only when both parse', async () => {
    fakeChunks();
    const user = userEvent.setup();
    render(<Harness />);
    expect((await screen.findByTestId('canvas')).textContent).toBe('none');
    await user.type(screen.getByLabelText('緯度'), '25.5');
    expect(screen.getByTestId('canvas').textContent).toBe('none');
    await user.type(screen.getByLabelText('經度'), '121.25');
    expect(screen.getByTestId('canvas').textContent).toBe('25.5,121.25');
    await user.type(screen.getByLabelText('經度'), '99999999');
    expect(screen.getByTestId('canvas').textContent).toBe('none');
  });

  it('a pick writes both inputs: 7 decimals, no trailing zeros, wrapped longitude', async () => {
    fakeChunks();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await screen.findByTestId('canvas');
    act(() => canvas?.onPick({ lat: 25.123456789, lng: 190.5 }));
    expect(onChange).toHaveBeenLastCalledWith({ lat: '25.1234568', lng: '-169.5' });
    expect((screen.getByLabelText('緯度') as HTMLInputElement).value).toBe('25.1234568');
    act(() => canvas?.onPick({ lat: 25.5, lng: 121.00000001 }));
    expect((screen.getByLabelText('經度') as HTMLInputElement).value).toBe('121');
  });

  it('Clear empties the value and is disabled when empty', async () => {
    fakeChunks();
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Harness initial={{ lat: '1', lng: '2' }} onChange={onChange} />);
    await screen.findByTestId('canvas');
    await user.click(screen.getByRole('button', { name: '清除' }));
    expect(onChange).toHaveBeenLastCalledWith({});
    expect((screen.getByRole('button', { name: '清除' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows per-coordinate errors linked to only that input', async () => {
    fakeChunks();
    render(
      <Harness initial={{ lat: '91' }} errors={{ lat: '超出範圍' }} aria-describedby="hint" />,
    );
    await screen.findByTestId('canvas');
    const lat = screen.getByLabelText('緯度');
    expect(lat.getAttribute('aria-invalid')).toBe('true');
    expect(lat.getAttribute('aria-describedby')).toContain('hint');
    expect(screen.getByText('超出範圍').getAttribute('id')).toContain('lat-error');
    expect(screen.getByLabelText('經度').hasAttribute('aria-invalid')).toBe(false);
  });

  it('read only: non-interactive canvas plus text; empty shows 未設定', async () => {
    fakeChunks();
    const { unmount } = render(<Harness readOnly initial={{ lat: '25.5', lng: '121.5' }} />);
    expect((await screen.findByTestId('canvas')).getAttribute('data-interactive')).toBe('false');
    expect(screen.getByText('緯度 25.5，經度 121.5')).toBeTruthy();
    expect(screen.queryByLabelText('緯度')).toBeNull();
    unmount();
    const load = vi.spyOn(mapChunks, 'leaflet');
    load.mockClear();
    render(<Harness readOnly />);
    expect(screen.getByText('未設定')).toBeTruthy();
    expect(load).not.toHaveBeenCalled();
  });

  it('disabled: inputs and the canvas are inert', async () => {
    fakeChunks();
    render(<Harness disabled initial={{ lat: '1', lng: '2' }} />);
    expect((await screen.findByTestId('canvas')).getAttribute('data-interactive')).toBe('false');
    expect((screen.getByLabelText('緯度') as HTMLButtonElement).disabled).toBe(true);
  });

  it('keeps the inputs and shows a notice when the canvas reports an error', async () => {
    fakeChunks();
    render(<Harness />);
    await screen.findByTestId('canvas');
    act(() => canvas?.onError('tiles'));
    expect(screen.getByText(/圖磚載入失敗/)).toBeTruthy();
    expect((screen.getByLabelText('緯度') as HTMLInputElement).disabled).toBe(false);
    act(() => canvas?.onError('script'));
    expect(screen.getByText(/Google 地圖載入失敗/)).toBeTruthy();
  });

  it('keeps one permanent status region and clears the notice when the provider changes', async () => {
    fakeChunks();
    const view = (provider: 'leaflet' | 'google') => (
      <BrumeProvider adapter={createMemoryAdapter()}>
        <MapInput
          provider={provider}
          label="Spot"
          value={{}}
          onChange={() => {}}
          google={{ key: 'K' }}
        />
      </BrumeProvider>
    );
    const { rerender, container } = render(view('leaflet'));
    await screen.findByTestId('canvas');
    const region = container.querySelector('[role="status"]:not([aria-label])') as HTMLElement;
    expect(region).toBeTruthy();
    expect(region.textContent).toBe('');
    act(() => canvas?.onError('tiles'));
    expect(container.querySelector('[role="status"]:not([aria-label])')).toBe(region);
    expect(region.textContent).toContain('圖磚載入失敗');
    rerender(view('google'));
    await waitFor(() => expect(region.textContent).toBe(''));
  });

  it('a failing chunk shows a notice, the inputs still work, and Retry loads it again', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    const load = vi
      .spyOn(mapChunks, 'leaflet')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ default: FakeCanvas as ComponentType<MapCanvasProps> });
    render(<Harness />);
    expect(await screen.findByText(/地圖載入失敗/)).toBeTruthy();
    await user.type(screen.getByLabelText('緯度'), '5');
    expect((screen.getByLabelText('緯度') as HTMLInputElement).value).toBe('5');
    await user.click(screen.getByRole('button', { name: '重試' }));
    expect(await screen.findByTestId('canvas')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
    err.mockRestore();
  });
});

describe('MapInput search', () => {
  const results = [
    { label: '台北 101', lat: '25.0339640', lng: '121.5644720' },
    { label: '總統府', lat: '25.0402', lng: '121.5120' },
  ];

  async function setup(search: MapInputProps['search']) {
    fakeChunks();
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Harness search={search} onChange={onChange} />);
    await screen.findByTestId('canvas');
    return { user, onChange, box: screen.getByRole('combobox', { name: '搜尋地點' }) };
  }

  it('has no search box without `search`', async () => {
    fakeChunks();
    render(<Harness />);
    await screen.findByTestId('canvas');
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('does not search per keystroke; Enter searches once, arrows and Enter pick', async () => {
    const search = vi.fn().mockResolvedValue(results);
    const { user, onChange, box } = await setup(search);
    await user.type(box, '台北');
    expect(search).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0]?.[0]).toBe('台北');
    expect(search.mock.calls[0]?.[1]).toBeInstanceOf(AbortSignal);
    const list = await screen.findByRole('listbox', { name: '搜尋結果' });
    expect(within(list).getAllByRole('option')).toHaveLength(2);
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}');
    expect(box.getAttribute('aria-activedescendant')).toContain('result-0');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(search).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith({ lat: '25.0402', lng: '121.512' }),
    );
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('the button searches; Escape closes the list', async () => {
    const search = vi.fn().mockResolvedValue(results);
    const { user, box } = await setup(search);
    await user.type(box, '台北');
    await user.click(screen.getByRole('button', { name: '搜尋' }));
    await screen.findByRole('listbox');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('clicking a result picks it', async () => {
    const search = vi.fn().mockResolvedValue(results);
    const { user, onChange, box } = await setup(search);
    await user.type(box, '台北{Enter}');
    await user.click(await screen.findByRole('option', { name: '台北 101' }));
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith({ lat: '25.033964', lng: '121.564472' }),
    );
  });

  it('Enter during IME composition does not search', async () => {
    const search = vi.fn().mockResolvedValue(results);
    const { user, box } = await setup(search);
    await user.type(box, '台北');
    fireEvent.compositionStart(box);
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(search).not.toHaveBeenCalled();
    fireEvent.compositionEnd(box);
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(search).toHaveBeenCalledTimes(1));
  });

  it('too-short queries are not sent', async () => {
    const search = vi.fn().mockResolvedValue(results);
    const { user, box } = await setup(search);
    await user.type(box, '台{Enter}');
    expect(search).not.toHaveBeenCalled();
    expect(screen.getByText('請輸入至少 2 個字再搜尋。')).toBeTruthy();
    await user.clear(box);
    await user.type(box, '  ');
    await user.click(screen.getByRole('button', { name: '搜尋' }));
    expect(search).not.toHaveBeenCalled();
    expect(screen.getByText('請輸入至少 2 個字再搜尋。')).toBeTruthy();
  });

  it('counts code points: one astral character is too short, and sends nothing', async () => {
    const search = vi.fn().mockResolvedValue(results);
    const { user, box } = await setup(search);
    await user.type(box, '𠮷{Enter}');
    expect(search).not.toHaveBeenCalled();
    expect(screen.getByText('請輸入至少 2 個字再搜尋。')).toBeTruthy();
  });

  it('accepts 200 astral characters and rejects 201 without a request', async () => {
    const search = vi.fn().mockResolvedValue(results);
    const { box } = await setup(search);
    expect(box.hasAttribute('maxlength')).toBe(false);
    fireEvent.change(box, { target: { value: '𠮷'.repeat(201) } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(search).not.toHaveBeenCalled();
    expect(screen.getByText('請輸入 200 個字以內再搜尋。')).toBeTruthy();
    fireEvent.change(box, { target: { value: '𠮷'.repeat(200) } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(search).toHaveBeenCalledTimes(1));
  });

  it('a plain rejection (no status) shows the generic message', async () => {
    const search = vi.fn().mockRejectedValue(new Error('boom'));
    const { user, box } = await setup(search);
    await user.type(box, '火星{Enter}');
    expect(await screen.findByText('搜尋失敗，請稍後再試。')).toBeTruthy();
  });

  it('MapSearchError carries its status', () => {
    const e = new MapSearchError(429);
    expect([e.status, e.name, e instanceof Error]).toEqual([429, 'MapSearchError', true]);
  });

  it('a Google search whose script cannot load shows the script notice, not "search failed"', async () => {
    fakeChunks();
    const user = userEvent.setup();
    render(<Harness provider="google" google={{ key: 'K' }} search={vi.fn()} />);
    await screen.findByTestId('canvas');
    await user.type(screen.getByRole('combobox', { name: '搜尋地點' }), '台北{Enter}');
    await waitFor(() =>
      expect(document.head.querySelector('script[src*="maps.googleapis.com"]')).toBeTruthy(),
    );
    const script = document.head.querySelector(
      'script[src*="maps.googleapis.com"]',
    ) as HTMLScriptElement;
    await act(async () => {
      script.onerror?.(new Event('error'));
    });
    expect(await screen.findByText(/Google 地圖載入失敗/)).toBeTruthy();
    expect(screen.queryByText('搜尋失敗，請稍後再試。')).toBeNull();
  });

  it('shows the empty, throttled and failed messages', async () => {
    const search = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new MapSearchError(429))
      .mockRejectedValueOnce(new MapSearchError(502));
    const { user, box } = await setup(search);
    await user.type(box, '火星{Enter}');
    expect(await screen.findByText('找不到符合的地點。')).toBeTruthy();
    await user.keyboard('{Enter}');
    expect(await screen.findByText('搜尋太頻繁，請稍後再試。')).toBeTruthy();
    await user.keyboard('{Enter}');
    expect(await screen.findByText('搜尋失敗，請稍後再試。')).toBeTruthy();
    expect((screen.getByLabelText('緯度') as HTMLInputElement).disabled).toBe(false);
  });

  it('an AbortError shows nothing, and a new search aborts the previous one', async () => {
    const signals: AbortSignal[] = [];
    const rejects: ((e: Error) => void)[] = [];
    const search = vi.fn((_q: string, signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<never>((_, reject) => rejects.push(reject));
    });
    const { user, box } = await setup(search);
    await user.type(box, '台北{Enter}');
    expect(await screen.findByText('搜尋中…')).toBeTruthy();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(signals).toHaveLength(2));
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
    await act(async () => {
      rejects[1]?.(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    });
    await waitFor(() => expect(screen.queryByText('搜尋中…')).toBeNull());
    expect(screen.queryByText('搜尋失敗，請稍後再試。')).toBeNull();
  });
});
