/**
 * The Leaflet map. Lives in its own chunk: only a Leaflet-provider field loads it (and Leaflet's
 * stylesheet), reached through a dynamic `import()` from `map-input.tsx`.
 */
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import type { MapCanvasProps } from './canvas-contract';
import { type LatLng, pickedLatLng, samePoint } from './coordinates';

/** Test seam: called with each map instance as it is created. */
export const leafletHooks: { created?: (map: L.Map) => void } = {};

const PIN = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="36" viewBox="0 0 28 36" aria-hidden="true" focusable="false"><path d="M14 35C14 35 2 22.5 2 13.5a12 12 0 0 1 24 0C26 22.5 14 35 14 35Z" fill="var(--br-accent, #2563eb)" stroke="var(--br-surface, #fff)" stroke-width="2"/><circle cx="14" cy="13.5" r="4.5" fill="var(--br-surface, #fff)"/></svg>`;

/** Inline SVG instead of Leaflet's PNG marker, whose image URLs bundlers break. */
const icon = L.divIcon({
  className: 'br-map-marker',
  html: PIN,
  iconSize: [28, 36],
  iconAnchor: [14, 35],
});

const DEFAULT_TILES = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '© OpenStreetMap contributors',
};

export default function LeafletCanvas(props: MapCanvasProps) {
  const { point, center, zoom, height, interactive, label, tiles } = props;
  const centerLat = center.lat;
  const centerLng = center.lng;
  const host = useRef<HTMLElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  // Always the latest callbacks and flags, without re-creating the map.
  const latest = useRef(props);
  latest.current = props;
  /** The last point this canvas picked (as the field will hold it); an unchanged point is never mistaken for an outside change. */
  const lastPick = useRef<LatLng | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the map is created once per tile source; everything else is read through `latest`.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const start = latest.current;
    const m = L.map(el, {
      center: start.point ?? start.center,
      zoom: start.zoom,
      worldCopyJump: true,
    });
    map.current = m;
    // Leaflet's default prefix carries a flag icon: keep the credit, as plain text.
    m.attributionControl.setPrefix(
      '<a href="https://leafletjs.com" target="_blank" rel="noopener noreferrer">Leaflet</a>',
    );
    leafletHooks.created?.(m);
    const source = tiles ?? DEFAULT_TILES;
    let loaded = false;
    let reported = false;
    const layer = L.tileLayer(source.url, {
      attribution: source.attribution,
      maxZoom: tiles?.maxZoom ?? 19,
    });
    layer.on('tileload', () => {
      loaded = true;
    });
    layer.on('tileerror', () => {
      if (loaded || reported) return;
      reported = true;
      latest.current.onError('tiles');
    });
    layer.addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => {
      if (!latest.current.interactive) return;
      lastPick.current = pickedLatLng({ lat: e.latlng.lat, lng: e.latlng.lng });
      latest.current.onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
    });
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => m.invalidateSize());
      observer.observe(el);
    }
    return () => {
      observer?.disconnect();
      marker.current = null;
      map.current = null;
      m.remove();
    };
  }, [tiles?.url, tiles?.attribution, tiles?.maxZoom]);

  // The marker follows `point`; a point that came from outside (typing, a search result) is brought into view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: markerLabel/interactive are handled in their own effect below.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const own = point !== null && lastPick.current !== null && samePoint(point, lastPick.current);
    lastPick.current = null;
    if (!point) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) {
      const mk = L.marker(point, {
        icon,
        title: latest.current.markerLabel,
        alt: latest.current.markerLabel,
        draggable: latest.current.interactive,
      });
      mk.on('dragend', () => {
        if (!latest.current.interactive) return;
        const at = mk.getLatLng();
        lastPick.current = pickedLatLng({ lat: at.lat, lng: at.lng });
        latest.current.onPick({ lat: at.lat, lng: at.lng });
      });
      mk.addTo(m);
      marker.current = mk;
    } else {
      marker.current.setLatLng(point);
    }
    if (!own) m.setView(point, m.getZoom());
  }, [point?.lat, point?.lng, tiles?.url, tiles?.attribution, tiles?.maxZoom]);

  // No point: the map follows `center` / `zoom` (a point, once set, owns the view).
  useEffect(() => {
    if (!latest.current.point) map.current?.setView({ lat: centerLat, lng: centerLng }, zoom);
  }, [centerLat, centerLng, zoom]);

  useEffect(() => {
    const mk = marker.current;
    if (!mk) return;
    if (interactive) mk.dragging?.enable();
    else mk.dragging?.disable();
  }, [interactive]);

  return (
    <section
      ref={host}
      aria-label={label}
      style={{ height }}
      className="br:isolate br:w-full br:overflow-hidden br:rounded-input br:border br:border-border-strong br:bg-surface-canvas"
    />
  );
}
