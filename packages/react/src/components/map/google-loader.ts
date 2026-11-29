/**
 * Loads Google's Maps JavaScript API once per page, on demand. Written against the "dynamic library
 * import" docs: the script is requested with `loading=async` and a callback, after which
 * `google.maps.importLibrary()` provides `maps`, `marker` and `places`.
 */

export interface GoogleLatLngLiteral {
  lat: number;
  lng: number;
}
export interface GoogleLatLng {
  lat(): number;
  lng(): number;
}
export interface GoogleListener {
  remove(): void;
}
export interface GoogleMap {
  setCenter(c: GoogleLatLngLiteral): void;
  setZoom(z: number): void;
  getZoom(): number | undefined;
  addListener(
    event: 'click',
    handler: (e: { latLng?: GoogleLatLng | null }) => void,
  ): GoogleListener;
}
export interface GoogleMarker {
  position: GoogleLatLng | GoogleLatLngLiteral | null | undefined;
  map: GoogleMap | null;
  gmpDraggable: boolean;
  title: string;
  addEventListener(type: 'gmp-dragend', handler: () => void): void;
  removeEventListener(type: 'gmp-dragend', handler: () => void): void;
}
export interface GooglePlace {
  fetchFields(request: { fields: string[] }): Promise<unknown>;
  location?: GoogleLatLng | null;
}
export interface GooglePlacePrediction {
  text: { toString(): string };
  toPlace(): GooglePlace;
}
export interface GoogleMapsLibraries {
  maps: {
    Map: new (el: HTMLElement, options: Record<string, unknown>) => GoogleMap;
  };
  marker: {
    AdvancedMarkerElement: new (options: Record<string, unknown>) => GoogleMarker;
  };
  places: {
    AutocompleteSessionToken: new () => object;
    AutocompleteSuggestion: {
      fetchAutocompleteSuggestions(request: {
        input: string;
        sessionToken?: object;
        language?: string;
      }): Promise<{ suggestions: { placePrediction?: GooglePlacePrediction | null }[] }>;
    };
  };
}
export type GoogleLibraryName = keyof GoogleMapsLibraries;

interface GoogleGlobal {
  maps?: { importLibrary?: (name: string) => Promise<unknown> };
}
interface GoogleWindow {
  google?: GoogleGlobal;
  gm_authFailure?: () => void;
  [callback: string]: unknown;
}

const CALLBACK = '__brumeGoogleMapsReady';
const authListeners = new Set<() => void>();
let pending: Promise<void> | null = null;

function win(): GoogleWindow {
  return window as unknown as GoogleWindow;
}

let previousAuthFailure: (() => void) | undefined;
let authHandler: (() => void) | undefined;

/**
 * Google calls `window.gm_authFailure` when the key is rejected (the map shows an error overlay).
 * A handler the host already set keeps running; it is put back when the last listener is gone.
 */
export function onGoogleAuthFailure(listener: () => void): () => void {
  authListeners.add(listener);
  if (!authHandler) {
    previousAuthFailure = win().gm_authFailure;
    authHandler = () => {
      for (const l of [...authListeners]) l();
      previousAuthFailure?.();
    };
    win().gm_authFailure = authHandler;
  }
  return () => {
    authListeners.delete(listener);
    if (authListeners.size > 0 || !authHandler) return;
    if (win().gm_authFailure === authHandler) win().gm_authFailure = previousAuthFailure;
    authHandler = undefined;
    previousAuthFailure = undefined;
  };
}

/** The Google script could not be loaded (network, blocked host). */
export class GoogleLoadError extends Error {
  constructor(message = 'Google Maps could not be loaded') {
    super(message);
    this.name = 'GoogleLoadError';
  }
}

/**
 * Requests the script the first time it is called with a key; later calls share the same promise.
 * A failed load (network, blocked host) clears the promise so the next call tries again.
 */
export function loadGoogleMaps(key: string): Promise<void> {
  if (win().google?.maps?.importLibrary) return Promise.resolve();
  if (pending) return pending;
  const attempt = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = (reason: string) => {
      script.remove();
      delete win()[CALLBACK];
      reject(new GoogleLoadError(reason));
    };
    win()[CALLBACK] = () => {
      delete win()[CALLBACK];
      resolve();
    };
    const params = new URLSearchParams({ key, v: 'weekly', loading: 'async', callback: CALLBACK });
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
    script.async = true;
    script.onerror = () => fail('Google Maps could not be loaded');
    document.head.append(script);
  });
  pending = attempt;
  attempt.catch(() => {
    if (pending === attempt) pending = null;
  });
  return attempt;
}

export async function importGoogleLibrary<K extends GoogleLibraryName>(
  name: K,
): Promise<GoogleMapsLibraries[K]> {
  const importLibrary = win().google?.maps?.importLibrary;
  if (!importLibrary) throw new Error('Google Maps is not loaded');
  return (await importLibrary(name)) as GoogleMapsLibraries[K];
}

export interface PlaceSuggestion {
  label: string;
  /** Resolves the coordinates (one Place Details request, which also ends the billing session). */
  resolve(): Promise<GoogleLatLngLiteral>;
}

let sessionToken: object | null = null;

/**
 * Places (New) suggestions for a text; at most 5. Loads the script first (shared with the map);
 * a failed load rejects with `GoogleLoadError`.
 */
export async function searchPlaces(
  query: string,
  key: string,
  language?: string,
): Promise<PlaceSuggestion[]> {
  await loadGoogleMaps(key);
  const { AutocompleteSuggestion, AutocompleteSessionToken } = await importGoogleLibrary('places');
  sessionToken ??= new AutocompleteSessionToken();
  const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
    input: query,
    sessionToken,
    language,
  });
  const out: PlaceSuggestion[] = [];
  for (const s of suggestions) {
    const prediction = s.placePrediction;
    if (!prediction) continue;
    out.push({
      label: prediction.text.toString(),
      resolve: async () => {
        const place = prediction.toPlace();
        await place.fetchFields({ fields: ['location'] });
        sessionToken = null; // fetchFields ends the session; the next search starts a new one
        if (!place.location) throw new Error('The place has no location');
        return { lat: place.location.lat(), lng: place.location.lng() };
      },
    });
    if (out.length === 5) break;
  }
  return out;
}

/** Test seam: forget the in-flight/finished load. */
export function resetGoogleLoader(): void {
  pending = null;
  sessionToken = null;
  authListeners.clear();
  if (authHandler && win().gm_authFailure === authHandler)
    win().gm_authFailure = previousAuthFailure;
  authHandler = undefined;
  previousAuthFailure = undefined;
}
