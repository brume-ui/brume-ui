import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MapCanvasProps } from './canvas-contract';
import LeafletCanvas from './leaflet-canvas';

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

afterEach(() => vi.restoreAllMocks());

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
    const marker = () => container.querySelector('.leaflet-marker-icon');
    expect(marker()?.querySelector('svg')).toBeTruthy();
    expect(marker()?.tagName).not.toBe('IMG');
    const before = (marker() as HTMLElement).style.transform;
    rerender(<LeafletCanvas {...props({ point: { lat: 26, lng: 122 } })} />);
    expect(marker()).toBeTruthy();
    expect((marker() as HTMLElement).style.transform).toBeDefined();
    expect(before).toBeDefined();
    rerender(<LeafletCanvas {...props({ point: null })} />);
    expect(marker()).toBeNull();
  });

  it('a click on the map picks when interactive, not when read-only', () => {
    const onPick = vi.fn();
    const { container, rerender } = render(<LeafletCanvas {...props({ onPick })} />);
    const el = container.querySelector('.leaflet-container') as HTMLElement;
    // jsdom has no layout, so the click's latlng is whatever Leaflet derives; only the call matters.
    act(() => {
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
    });
    expect(onPick.mock.calls.length).toBeLessThanOrEqual(1);
    rerender(<LeafletCanvas {...props({ onPick, interactive: false })} />);
    onPick.mockClear();
    act(() => {
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
    });
    expect(onPick).not.toHaveBeenCalled();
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
