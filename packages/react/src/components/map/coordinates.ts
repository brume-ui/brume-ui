/** Pure coordinate helpers shared by the shell, both canvases and the renderer. */

export interface LatLng {
  lat: number;
  lng: number;
}

const SYNTAX = /^[+-]?\d+(?:\.\d{1,7})?$/;

/** At most 7 fraction digits, no trailing zeros, never exponent notation; `-0` is `0`. */
export function formatCoordinate(n: number): string {
  if (!Number.isFinite(n)) return '';
  const fixed = n.toFixed(7);
  // toFixed switches to exponent notation from 1e21; such values are not coordinates anyway.
  if (/e/i.test(fixed)) return '';
  const trimmed = fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
  return trimmed === '-0' ? '0' : trimmed;
}

/** Plain decimal text (optional sign, digits, optional fraction of at most 7 digits) or null. Range is not checked here. */
export function parseCoordinate(s: string): number | null {
  if (!SYNTAX.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n + 0 : null; // + 0: "-0" becomes 0
}

/** Inclusive ±90. */
export const inLatRange = (n: number): boolean => Number.isFinite(n) && Math.abs(n) <= 90;
/** Inclusive ±180. */
export const inLngRange = (n: number): boolean => Number.isFinite(n) && Math.abs(n) <= 180;

/** Both texts valid and in range (lat ±90, lng ±180, inclusive), else null. */
export function parsePoint(lat: string | undefined, lng: string | undefined): LatLng | null {
  const a = parseCoordinate(lat ?? '');
  const b = parseCoordinate(lng ?? '');
  if (a === null || b === null || !inLatRange(a) || !inLngRange(b)) return null;
  return { lat: a, lng: b };
}

/** Wraps a longitude of a repeating world map (190) into -180..180. */
export function normalizeLng(lng: number): number {
  if (lng >= -180 && lng <= 180) return lng;
  const wrapped = ((((lng + 180) % 360) + 360) % 360) - 180;
  // 540 wraps to -180; the positive edge is the same meridian and reads better.
  return wrapped === -180 && lng > 0 ? 180 : wrapped;
}

/** What a pick on a map writes: wrapped longitude, clamped latitude, 7 decimals, as text. */
export function pickedPoint(point: LatLng): { lat: string; lng: string } {
  const lat = Math.max(-90, Math.min(90, point.lat));
  return { lat: formatCoordinate(lat), lng: formatCoordinate(normalizeLng(point.lng)) };
}

/** The numbers a pick ends up as once written and parsed back; canvases compare against this to spot their own picks. */
export function pickedLatLng(point: LatLng): LatLng {
  const p = pickedPoint(point);
  return { lat: Number(p.lat), lng: Number(p.lng) };
}

export function samePoint(a: LatLng, b: LatLng): boolean {
  return Math.abs(a.lat - b.lat) < 5e-8 && Math.abs(a.lng - b.lng) < 5e-8;
}
