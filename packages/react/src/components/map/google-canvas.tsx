/**
 * The Google map. Its own chunk, loaded only by a Google-provider field; Google's script is
 * requested from here (once per page, see `google-loader.ts`) and never by the shell.
 */
import { useEffect, useRef } from 'react';
import type { MapCanvasProps } from './canvas-contract';
import { type LatLng, pickedLatLng, samePoint } from './coordinates';
import {
  type GoogleLatLng,
  type GoogleMap,
  type GoogleMarker,
  importGoogleLibrary,
  loadGoogleMaps,
  onGoogleAuthFailure,
} from './google-loader';

/** Advanced markers need a map ID; Google documents this one for development and demos. */
export const DEMO_MAP_ID = 'DEMO_MAP_ID';

function literal(p: GoogleLatLng | { lat: number; lng: number }) {
  return typeof p.lat === 'function'
    ? { lat: (p as GoogleLatLng).lat(), lng: (p as GoogleLatLng).lng() }
    : { lat: p.lat as number, lng: p.lng as number };
}

export default function GoogleCanvas(props: MapCanvasProps) {
  const { point, center, zoom, height, label, interactive, markerLabel, google } = props;
  const centerLat = center.lat;
  const centerLng = center.lng;
  const host = useRef<HTMLElement>(null);
  const map = useRef<GoogleMap | null>(null);
  const marker = useRef<GoogleMarker | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const lastPick = useRef<LatLng | null>(null);
  // Bumped when the map becomes ready so the point effect runs for the initial point.
  const ready = useRef(false);
  const syncRef = useRef<() => void>(() => {});

  const sync = () => {
    const m = map.current;
    const { point: p, interactive: canDrag, markerLabel: title } = latest.current;
    if (!m || !marker.current) return;
    const own = p !== null && lastPick.current !== null && samePoint(p, lastPick.current);
    lastPick.current = null;
    marker.current.gmpDraggable = canDrag;
    marker.current.title = title;
    marker.current.position = p ?? null;
    marker.current.map = p ? m : null;
    if (p && !own) m.setCenter(p);
  };
  syncRef.current = sync;

  // biome-ignore lint/correctness/useExhaustiveDependencies: created once per key/map ID; the rest goes through `latest`.
  useEffect(() => {
    let cancelled = false;
    let listener: { remove(): void } | undefined;
    let dragEnd: (() => void) | undefined;
    const stopAuth = onGoogleAuthFailure(() => latest.current.onError('script'));
    (async () => {
      const key = latest.current.google?.key ?? '';
      await loadGoogleMaps(key);
      const [{ Map: GMap }, { AdvancedMarkerElement }] = await Promise.all([
        importGoogleLibrary('maps'),
        importGoogleLibrary('marker'),
      ]);
      if (cancelled || !host.current) return;
      const start = latest.current;
      const m = new GMap(host.current, {
        center: start.point ?? start.center,
        zoom: start.zoom,
        mapId: start.google?.mapId || DEMO_MAP_ID,
      });
      const mk = new AdvancedMarkerElement({
        position: start.point ?? undefined,
        map: start.point ? m : undefined,
        gmpDraggable: start.interactive,
        title: start.markerLabel,
      });
      map.current = m;
      marker.current = mk;
      listener = m.addListener('click', (e) => {
        if (!latest.current.interactive || !e.latLng) return;
        const at = literal(e.latLng);
        lastPick.current = pickedLatLng(at);
        latest.current.onPick(at);
      });
      dragEnd = () => {
        if (!latest.current.interactive || !mk.position) return;
        const at = literal(mk.position);
        lastPick.current = pickedLatLng(at);
        latest.current.onPick(at);
      };
      mk.addEventListener('gmp-dragend', dragEnd);
      ready.current = true;
      syncRef.current();
    })().catch(() => {
      if (!cancelled) latest.current.onError('script');
    });
    return () => {
      cancelled = true;
      stopAuth();
      listener?.remove();
      if (marker.current && dragEnd) marker.current.removeEventListener('gmp-dragend', dragEnd);
      if (marker.current) marker.current.map = null;
      map.current = null;
      marker.current = null;
      ready.current = false;
    };
  }, [google?.key, google?.mapId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: syncRef is stable; these are the triggers.
  useEffect(() => {
    if (ready.current) syncRef.current();
  }, [point?.lat, point?.lng, interactive, markerLabel]);

  // No point: the map follows `center` / `zoom`.
  useEffect(() => {
    if (!ready.current || latest.current.point) return;
    map.current?.setCenter({ lat: centerLat, lng: centerLng });
    map.current?.setZoom(zoom);
  }, [centerLat, centerLng, zoom]);

  return (
    <section
      ref={host}
      aria-label={label}
      style={{ height }}
      className="br:isolate br:w-full br:overflow-hidden br:rounded-input br:border br:border-border-strong br:bg-surface-canvas"
    />
  );
}
