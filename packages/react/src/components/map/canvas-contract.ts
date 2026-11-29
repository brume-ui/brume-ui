/**
 * What the light `MapInput` shell hands a lazily loaded canvas. Types only: the shell must not
 * import anything at runtime that would pull Leaflet (or Google's script loader) into the main bundle.
 */
import type { LatLng } from './coordinates';

export type MapErrorKind = 'tiles' | 'script';

export interface MapCanvasProps {
  /** The marker; null when the field is empty or the typed coordinates are not a valid point. */
  point: LatLng | null;
  /** Shown when `point` is null. */
  center: LatLng;
  zoom: number;
  /** Outer height in px. */
  height: number;
  /**
   * False (read-only, disabled): no picking and no marker dragging. The map itself can still be
   * panned and zoomed, so a viewer can look around the stored point.
   */
  interactive: boolean;
  /** A click on the map or the end of a marker drag. May carry a wrapped longitude (190). */
  onPick(point: LatLng): void;
  /** Reported at most once per mount. */
  onError(kind: MapErrorKind): void;
  /** Accessible name of the map region. */
  label: string;
  /** Accessible name of the marker. */
  markerLabel: string;
  /** Leaflet only. */
  tiles?: { url: string; attribution: string; maxZoom?: number };
  /** Google only. */
  google?: { key: string; mapId?: string };
}
