import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapCanvasProps } from './canvas-contract';
import GoogleCanvas, { DEMO_MAP_ID } from './google-canvas';
import {
  GoogleLoadError,
  loadGoogleMaps,
  onGoogleAuthFailure,
  resetGoogleLoader,
  searchPlaces,
} from './google-loader';

// There is no API key in the test environment: everything here runs against a stub `google` global.
// Real Google Maps is NOT verified by these tests.

interface Stub {
  maps: Record<string, unknown>;
  mapOptions: Record<string, unknown>[];
  markers: StubMarker[];
  maps_: { setCenter: ReturnType<typeof vi.fn>; setZoom: ReturnType<typeof vi.fn> }[];
  clickHandler?: (e: { latLng: { lat(): number; lng(): number } }) => void;
}
class StubMarker {
  position: unknown;
  map: unknown;
  gmpDraggable: boolean;
  title: string;
  handlers = new Map<string, () => void>();
  constructor(o: Record<string, unknown>) {
    this.position = o.position;
    this.map = o.map;
    this.gmpDraggable = Boolean(o.gmpDraggable);
    this.title = String(o.title);
  }
  addEventListener(t: string, h: () => void) {
    this.handlers.set(t, h);
  }
  removeEventListener(t: string) {
    this.handlers.delete(t);
  }
}

function installGoogle(): Stub {
  const stub: Stub = { maps: {}, mapOptions: [], markers: [], maps_: [] };
  class StubMap {
    constructor(_el: HTMLElement, o: Record<string, unknown>) {
      stub.mapOptions.push(o);
      stub.maps_.push(this);
    }
    setCenter = vi.fn();
    setZoom = vi.fn();
    getZoom = () => 15;
    addListener(_e: string, h: Stub['clickHandler']) {
      stub.clickHandler = h;
      return { remove: vi.fn() };
    }
  }
  const libs: Record<string, unknown> = {
    maps: { Map: StubMap },
    marker: {
      AdvancedMarkerElement: class extends StubMarker {
        constructor(o: Record<string, unknown>) {
          super(o);
          stub.markers.push(this);
        }
      },
    },
    places: {
      AutocompleteSessionToken: class {},
      AutocompleteSuggestion: {
        fetchAutocompleteSuggestions: vi.fn().mockResolvedValue({
          suggestions: [
            {
              placePrediction: {
                text: { toString: () => '台北 101' },
                toPlace: () => ({
                  location: { lat: () => 25.0339, lng: () => 121.5645 },
                  fetchFields: vi.fn().mockResolvedValue(undefined),
                }),
              },
            },
            { placePrediction: null },
          ],
        }),
      },
    },
  };
  stub.maps = { importLibrary: vi.fn((name: string) => Promise.resolve(libs[name])) };
  vi.stubGlobal('google', { maps: stub.maps });
  (window as unknown as { google: unknown }).google = { maps: stub.maps };
  return stub;
}

function props(over: Partial<MapCanvasProps> = {}): MapCanvasProps {
  return {
    point: null,
    center: { lat: 25.0339, lng: 121.5645 },
    zoom: 15,
    height: 300,
    interactive: true,
    onPick: vi.fn(),
    onError: vi.fn(),
    label: 'Map',
    markerLabel: 'Marker',
    google: { key: 'TEST_KEY' },
    ...over,
  };
}

const scripts = () =>
  [...document.head.querySelectorAll('script[src*="maps.googleapis.com"]')] as HTMLScriptElement[];

beforeEach(() => resetGoogleLoader());
afterEach(() => {
  for (const s of scripts()) s.remove();
  delete (window as unknown as { google?: unknown }).google;
  delete (window as unknown as Record<string, unknown>).__brumeGoogleMapsReady;
  vi.unstubAllGlobals();
});

describe('google-loader', () => {
  it('requests the script once per page, with the key and async loading', async () => {
    const a = loadGoogleMaps('K1');
    const b = loadGoogleMaps('K1');
    expect(scripts()).toHaveLength(1);
    const url = new URL(scripts()[0]?.src ?? '');
    expect(url.origin).toBe('https://maps.googleapis.com');
    expect(url.searchParams.get('key')).toBe('K1');
    expect(url.searchParams.get('loading')).toBe('async');
    installGoogle();
    (window as unknown as Record<string, () => void>).__brumeGoogleMapsReady?.();
    await Promise.all([a, b]);
    await loadGoogleMaps('K1');
    expect(scripts()).toHaveLength(1);
  });

  it('a failed load rejects and can be retried', async () => {
    const first = loadGoogleMaps('K');
    scripts()[0]?.onerror?.(new Event('error'));
    await expect(first).rejects.toThrow();
    expect(scripts()).toHaveLength(0);
    const second = loadGoogleMaps('K');
    expect(scripts()).toHaveLength(1);
    installGoogle();
    (window as unknown as Record<string, () => void>).__brumeGoogleMapsReady?.();
    await expect(second).resolves.toBeUndefined();
  });

  it('does not request anything when Google is already on the page', async () => {
    installGoogle();
    await loadGoogleMaps('K');
    expect(scripts()).toHaveLength(0);
  });

  it('reports an auth failure to listeners', () => {
    const cb = vi.fn();
    const off = onGoogleAuthFailure(cb);
    (window as unknown as { gm_authFailure: () => void }).gm_authFailure();
    expect(cb).toHaveBeenCalledTimes(1);
    off();
    expect((window as unknown as { gm_authFailure?: () => void }).gm_authFailure).toBeUndefined();
  });

  it('chains a host gm_authFailure handler and restores it when the last listener is gone', () => {
    const host = vi.fn();
    const w = window as unknown as { gm_authFailure?: () => void };
    w.gm_authFailure = host;
    const a = vi.fn();
    const b = vi.fn();
    const offA = onGoogleAuthFailure(a);
    const offB = onGoogleAuthFailure(b);
    w.gm_authFailure?.();
    expect([a.mock.calls.length, b.mock.calls.length, host.mock.calls.length]).toEqual([1, 1, 1]);
    offA();
    w.gm_authFailure?.();
    expect([a.mock.calls.length, b.mock.calls.length, host.mock.calls.length]).toEqual([1, 2, 2]);
    offB();
    expect(w.gm_authFailure).toBe(host);
    delete w.gm_authFailure;
  });

  it('searchPlaces loads the script first, and a failed load rejects with GoogleLoadError', async () => {
    const pendingSearch = searchPlaces('台北', 'K');
    expect(scripts()).toHaveLength(1);
    scripts()[0]?.onerror?.(new Event('error'));
    await expect(pendingSearch).rejects.toBeInstanceOf(GoogleLoadError);
  });

  it('searchPlaces maps predictions and resolves coordinates lazily', async () => {
    installGoogle();
    const found = await searchPlaces('台北', 'K', 'zh-TW');
    expect(found.map((f) => f.label)).toEqual(['台北 101']);
    expect(await found[0]?.resolve()).toEqual({ lat: 25.0339, lng: 121.5645 });
  });
});

describe('GoogleCanvas (stub global)', () => {
  it('requests the script only when the canvas mounts', () => {
    expect(scripts()).toHaveLength(0);
    render(<GoogleCanvas {...props()} />);
    expect(scripts()).toHaveLength(1);
    expect(new URL(scripts()[0]?.src ?? '').searchParams.get('key')).toBe('TEST_KEY');
  });

  it('map options, marker draggable, click and dragend pick', async () => {
    const stub = installGoogle();
    const onPick = vi.fn();
    const { rerender, unmount } = render(
      <GoogleCanvas {...props({ onPick, point: { lat: 25, lng: 121 } })} />,
    );
    await waitFor(() => expect(stub.markers).toHaveLength(1));
    expect(stub.mapOptions[0]?.mapId).toBe(DEMO_MAP_ID);
    const marker = stub.markers[0] as StubMarker;
    expect(marker.gmpDraggable).toBe(true);
    expect(marker.position).toEqual({ lat: 25, lng: 121 });

    act(() => stub.clickHandler?.({ latLng: { lat: () => 24.5, lng: () => 190 } }));
    expect(onPick).toHaveBeenLastCalledWith({ lat: 24.5, lng: 190 });

    marker.position = { lat: () => 23, lng: () => 120 };
    act(() => marker.handlers.get('gmp-dragend')?.());
    expect(onPick).toHaveBeenLastCalledWith({ lat: 23, lng: 120 });

    rerender(<GoogleCanvas {...props({ onPick, point: { lat: 26, lng: 122 } })} />);
    expect(marker.position).toEqual({ lat: 26, lng: 122 });
    rerender(<GoogleCanvas {...props({ onPick, point: null })} />);
    expect(marker.map).toBeNull();
    rerender(
      <GoogleCanvas {...props({ onPick, point: { lat: 1, lng: 1 }, interactive: false })} />,
    );
    expect(marker.gmpDraggable).toBe(false);
    onPick.mockClear();
    act(() => stub.clickHandler?.({ latLng: { lat: () => 1, lng: () => 1 } }));
    expect(onPick).not.toHaveBeenCalled();
    unmount();
    expect(marker.handlers.size).toBe(0);
  });

  it('follows center and zoom while empty only', async () => {
    const stub = installGoogle();
    const { rerender } = render(<GoogleCanvas {...props()} />);
    await waitFor(() => expect(stub.maps_).toHaveLength(1));
    const m = stub.maps_[0];
    rerender(<GoogleCanvas {...props({ center: { lat: 10, lng: 20 }, zoom: 7 })} />);
    expect(m?.setCenter).toHaveBeenLastCalledWith({ lat: 10, lng: 20 });
    expect(m?.setZoom).toHaveBeenLastCalledWith(7);
    m?.setZoom.mockClear();
    rerender(
      <GoogleCanvas
        {...props({ point: { lat: 1, lng: 1 }, center: { lat: 30, lng: 40 }, zoom: 9 })}
      />,
    );
    expect(m?.setZoom).not.toHaveBeenCalled();
  });

  it('a pick that leaves the point unchanged does not swallow the next outside recentre', async () => {
    const stub = installGoogle();
    const onPick = vi.fn();
    const { rerender } = render(<GoogleCanvas {...props({ onPick, point: { lat: 1, lng: 1 } })} />);
    await waitFor(() => expect(stub.maps_).toHaveLength(1));
    const m = stub.maps_[0];
    act(() => stub.clickHandler?.({ latLng: { lat: () => 1, lng: () => 1 } }));
    m?.setCenter.mockClear();
    rerender(<GoogleCanvas {...props({ onPick, point: { lat: 5, lng: 6 } })} />);
    expect(m?.setCenter).toHaveBeenCalledWith({ lat: 5, lng: 6 });
  });

  it('uses the configured map ID', async () => {
    const stub = installGoogle();
    render(<GoogleCanvas {...props({ google: { key: 'K', mapId: 'MY_MAP' } })} />);
    await waitFor(() => expect(stub.mapOptions).toHaveLength(1));
    expect(stub.mapOptions[0]?.mapId).toBe('MY_MAP');
  });

  it('reports script failure and auth failure', async () => {
    const onError = vi.fn();
    render(<GoogleCanvas {...props({ onError })} />);
    expect(scripts()).toHaveLength(1);
    scripts()[0]?.onerror?.(new Event('error'));
    await waitFor(() => expect(onError).toHaveBeenCalledWith('script'));
    onError.mockClear();
    (window as unknown as { gm_authFailure: () => void }).gm_authFailure();
    expect(onError).toHaveBeenCalledWith('script');
  });
});
