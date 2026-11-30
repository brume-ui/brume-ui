import { act, render } from '@testing-library/react';
import * as L from 'leaflet';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapCanvasProps } from './canvas-contract';
import LeafletCanvas, { leafletHooks } from './leaflet-canvas';

const maps: L.Map[] = [];
beforeEach(() => {
  maps.length = 0;
  leafletHooks.created = (m) => maps.push(m);
});

// Canvas behaviour that needs real layout (dragging, tile loading, resizing) is left to the Task 5
// browser tests; here Leaflet only has to start, follow `point` and clean up in jsdom.
function props(over: Partial<MapCanvasProps> = {}): MapCanvasProps {
  return {
    point: null,
    center: { lat: 25.0339, lng: 121.5645 },
    zoom: 15,
    height: 300,
    interactive: true,
    onPick: vi.fn(),
    onError: vi.fn(),
    label: 'Map: Spot',
    markerLabel: 'Marker',
    ...over,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  leafletHooks.created = undefined;
});

describe('LeafletCanvas (jsdom smoke)', () => {
  it('renders a named region with the attribution and no marker while empty', () => {
    const { container, getByRole } = render(<LeafletCanvas {...props()} />);
    expect(getByRole('region', { name: 'Map: Spot' })).toBeTruthy();
    expect(container.querySelector('.leaflet-container')).toBeTruthy();
    expect(container.querySelector('.leaflet-control-attribution')?.textContent).toContain(
      'OpenStreetMap',
    );
    expect(container.querySelector('.leaflet-marker-icon')).toBeNull();
  });

  it('shows a plain Leaflet prefix without the flag icon, and keeps the tile attribution', () => {
    const { container } = render(<LeafletCanvas {...props()} />);
    const control = container.querySelector('.leaflet-control-attribution');
    expect(control?.querySelector('svg')).toBeNull();
    const link = control?.querySelector('a[href="https://leafletjs.com"]');
    expect(link?.textContent).toBe('Leaflet');
    expect(control?.textContent).toContain('OpenStreetMap');
  });

  it('uses the given tiles attribution', () => {
    const { container } = render(
      <LeafletCanvas
        {...props({
          tiles: { url: 'https://t.example/{z}/{x}/{y}.png', attribution: 'Example Maps' },
        })}
      />,
    );
    expect(container.querySelector('.leaflet-control-attribution')?.textContent).toContain(
      'Example Maps',
    );
  });

  it('draws an inline SVG marker (no image asset) that follows the point and can be removed', () => {
    const { container, rerender } = render(
      <LeafletCanvas {...props({ point: { lat: 25, lng: 121 } })} />,
    );
    const marker = () => container.querySelector('.leaflet-marker-icon') as HTMLElement | null;
    expect(marker()?.querySelector('svg')).toBeTruthy();
    expect(marker()?.tagName).not.toBe('IMG');
    expect(marker()?.getAttribute('title')).toBe('Marker');
    const at = () => {
      let found: L.LatLng | undefined;
      maps[0]?.eachLayer((l) => {
        if (l instanceof L.Marker) found = l.getLatLng();
      });
      return found;
    };
    expect(at()).toMatchObject({ lat: 25, lng: 121 });
    rerender(<LeafletCanvas {...props({ point: { lat: 26, lng: 122 } })} />);
    expect(at()).toMatchObject({ lat: 26, lng: 122 });
    rerender(<LeafletCanvas {...props({ point: null })} />);
    expect(marker()).toBeNull();
  });

  it('a click picks the clicked coordinates when interactive, and nothing when not', () => {
    const onPick = vi.fn();
    const { rerender } = render(<LeafletCanvas {...props({ onPick })} />);
    const m = maps[0] as L.Map;
    act(() => {
      m.fire('click', { latlng: L.latLng(25.5, 121.25) });
    });
    expect(onPick).toHaveBeenCalledWith({ lat: 25.5, lng: 121.25 });
    // The wrapped / long values are the shell's to round; the canvas passes the raw click.
    act(() => {
      m.fire('click', { latlng: L.latLng(10.123456789, 190) });
    });
    expect(onPick).toHaveBeenLastCalledWith({ lat: 10.123456789, lng: 190 });
    rerender(<LeafletCanvas {...props({ onPick, interactive: false })} />);
    onPick.mockClear();
    act(() => {
      m.fire('click', { latlng: L.latLng(1, 1) });
    });
    expect(onPick).not.toHaveBeenCalled();
  });

  it('marker dragging follows `interactive`; panning and zooming stay possible', () => {
    const onPick = vi.fn();
    const { rerender } = render(
      <LeafletCanvas {...props({ onPick, point: { lat: 1, lng: 1 } })} />,
    );
    const m = maps[0] as L.Map;
    let marker!: L.Marker;
    m.eachLayer((l) => {
      if (l instanceof L.Marker) marker = l;
    });
    expect(marker.dragging?.enabled()).toBe(true);
    rerender(
      <LeafletCanvas {...props({ onPick, point: { lat: 1, lng: 1 }, interactive: false })} />,
    );
    expect(marker.dragging?.enabled()).toBe(false);
    onPick.mockClear();
    act(() => {
      marker.fire('dragend');
    });
    expect(onPick).not.toHaveBeenCalled();
    expect(m.dragging.enabled()).toBe(true);
    expect(m.scrollWheelZoom.enabled()).toBe(true);
  });

  it('a dragged marker picks its position', () => {
    const onPick = vi.fn();
    render(<LeafletCanvas {...props({ onPick, point: { lat: 1, lng: 1 } })} />);
    const m = maps[0] as L.Map;
    m.eachLayer((l) => {
      if (l instanceof L.Marker) {
        l.setLatLng([2, 3]);
        act(() => {
          l.fire('dragend');
        });
      }
    });
    expect(onPick).toHaveBeenCalledWith({ lat: 2, lng: 3 });
  });

  it('a tile error before any tile loaded reports tiles once; after a loaded tile it does not', () => {
    const onError = vi.fn();
    render(<LeafletCanvas {...props({ onError })} />);
    const m = maps[0] as L.Map;
    let layer!: L.TileLayer;
    m.eachLayer((l) => {
      if (l instanceof L.TileLayer) layer = l;
    });
    act(() => {
      layer.fire('tileerror');
      layer.fire('tileerror');
    });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith('tiles');

    const second = vi.fn();
    render(<LeafletCanvas {...props({ onError: second })} />);
    const m2 = maps[1] as L.Map;
    m2.eachLayer((l) => {
      if (l instanceof L.TileLayer) {
        l.fire('tileload');
        l.fire('tileerror');
      }
    });
    expect(second).not.toHaveBeenCalled();
  });

  it('resizes the map when its container changes size', () => {
    let notify: () => void = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          notify = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    render(<LeafletCanvas {...props()} />);
    const spy = vi.spyOn(maps[0] as L.Map, 'invalidateSize');
    notify();
    expect(spy).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('follows center and zoom while empty, and ignores them once there is a point', () => {
    const { rerender } = render(<LeafletCanvas {...props()} />);
    const m = maps[0] as L.Map;
    rerender(<LeafletCanvas {...props({ center: { lat: 10, lng: 20 }, zoom: 7 })} />);
    expect(m.getCenter().lat).toBeCloseTo(10, 4);
    expect(m.getCenter().lng).toBeCloseTo(20, 4);
    expect(m.getZoom()).toBe(7);
    rerender(
      <LeafletCanvas
        {...props({ point: { lat: 1, lng: 2 }, center: { lat: 10, lng: 20 }, zoom: 7 })}
      />,
    );
    rerender(
      <LeafletCanvas
        {...props({ point: { lat: 1, lng: 2 }, center: { lat: 30, lng: 40 }, zoom: 9 })}
      />,
    );
    expect(m.getCenter().lat).toBeCloseTo(1, 4);
    expect(m.getZoom()).toBe(7);
  });

  it('a pick leaves the view alone, but a later outside change recentres even after an unchanged pick', () => {
    const onPick = vi.fn();
    const { rerender } = render(
      <LeafletCanvas {...props({ onPick, point: { lat: 1, lng: 1 } })} />,
    );
    const m = maps[0] as L.Map;
    const view = vi.spyOn(m, 'setView');
    view.mockClear();
    act(() => {
      m.fire('click', { latlng: L.latLng(1, 1) }); // picks the point it already has: no point change follows
    });
    rerender(<LeafletCanvas {...props({ onPick, point: { lat: 5, lng: 6 } })} />);
    expect(view).toHaveBeenCalledWith(
      expect.objectContaining({ lat: 5, lng: 6 }),
      expect.anything(),
    );
    view.mockClear();
    act(() => {
      m.fire('click', { latlng: L.latLng(7, 8) });
    });
    rerender(<LeafletCanvas {...props({ onPick, point: { lat: 7, lng: 8 } })} />);
    expect(view).not.toHaveBeenCalled();
  });

  it('StrictMode double mount leaves exactly one map', () => {
    const { container } = render(
      <StrictMode>
        <LeafletCanvas {...props({ point: { lat: 1, lng: 1 } })} />
      </StrictMode>,
    );
    expect(container.querySelectorAll('.leaflet-container')).toHaveLength(1);
    expect(container.querySelectorAll('.leaflet-marker-icon')).toHaveLength(1);
    expect(container.querySelectorAll('.leaflet-tile-pane')).toHaveLength(1);
  });

  it('destroys the map on unmount', () => {
    const { container, unmount } = render(
      <LeafletCanvas {...props({ point: { lat: 1, lng: 1 } })} />,
    );
    const host = container.firstElementChild as HTMLElement;
    unmount();
    expect(host.querySelector('.leaflet-pane')).toBeNull();
  });
});
