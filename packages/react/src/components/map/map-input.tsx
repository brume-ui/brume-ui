import {
  type ComponentType,
  type KeyboardEvent,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { cn } from '../../cn';
import { useBrume } from '../../provider';
import { Button } from '../button';
import { ariaOn, type FieldControlProps } from '../field';
import { CONTROL_BASE, CONTROL_BORDER, FOCUS_RING, HIGHLIGHT_RING } from '../focus';
import { ChunkBoundary } from '../rich-text/rich-text-editor';
import { Skeleton } from '../skeleton';
import type { MapCanvasProps, MapErrorKind } from './canvas-contract';
import { formatCoordinate, type LatLng, parsePoint, pickedPoint } from './coordinates';
import { GoogleLoadError, searchPlaces } from './google-loader';

export interface MapValue {
  lat?: string;
  lng?: string;
}

export interface MapSearchResult {
  label: string;
  lat: string;
  lng: string;
}

/**
 * What a `search` function rejects with when the geocoder answers with an HTTP error. `status: 429`
 * shows the "too many requests" message; any other rejection shows the generic failure message.
 * An `AbortError` shows nothing.
 */
export class MapSearchError extends Error {
  readonly status: number;
  constructor(status: number, message = `Map search failed (${status})`) {
    super(message);
    this.name = 'MapSearchError';
    this.status = status;
  }
}

export interface MapInputProps extends FieldControlProps {
  value: MapValue;
  /** Only filled coordinates are present: `{}` when empty. */
  onChange(value: MapValue): void;
  onBlur?(): void;
  provider: 'leaflet' | 'google';
  /** Map height in px. Default 320. */
  height?: number;
  /** Default 15. */
  zoom?: number;
  /** Shown while the field is empty. Default Taipei. */
  center?: LatLng;
  tiles?: { url: string; attribution: string; maxZoom?: number };
  google?: { key: string; mapId?: string };
  /**
   * Shows the search box. Leaflet: called on Enter or the search button only (never per keystroke).
   * Google: only its presence matters, suggestions come from Places.
   * Resolve with at most 5 results (an empty array shows "no results"). Reject with a
   * `MapSearchError` carrying the HTTP status: 429 shows "too many requests", anything else the
   * generic failure message.
   */
  search?: (query: string, signal: AbortSignal) => Promise<MapSearchResult[]>;
  /** Per-coordinate messages, each linked to only its input. */
  errors?: Partial<Record<'lat' | 'lng', string>>;
  disabled?: boolean;
  /** Non-interactive map plus the coordinates as text; empty shows 「未設定」. */
  readOnly?: boolean;
  /** Accessible name of the group. */
  label: string;
}

/** The canvases, loaded on first use. An object so tests can replace the loaders. */
export const mapChunks = {
  leaflet: (): Promise<{ default: ComponentType<MapCanvasProps> }> => import('./leaflet-canvas'),
  google: (): Promise<{ default: ComponentType<MapCanvasProps> }> => import('./google-canvas'),
};

export const TAIPEI: LatLng = { lat: 25.0339, lng: 121.5645 };
const MIN_QUERY = 2;
const MAX_QUERY = 200;

type Hit = { label: string; resolve(): Promise<LatLng> };
type Status = 'idle' | 'loading' | 'results' | 'empty' | 'throttled' | 'failed' | 'short' | 'long';

function isAbort(err: unknown): boolean {
  return (
    typeof err === 'object' && err !== null && (err as { name?: string }).name === 'AbortError'
  );
}

/** A permanent live region: the text changes, so the notice is announced when it appears. */
function MapNotice({ error }: { error: MapErrorKind | null }) {
  const { t } = useBrume();
  return (
    <p role="status" className={cn('br:text-sm br:text-text-muted', !error && 'br:hidden')}>
      {error ? t(error === 'tiles' ? 'map.tilesFailed' : 'map.scriptFailed') : ''}
    </p>
  );
}

function CanvasSkeleton({ height, label }: { height: number; label: string }) {
  return (
    <div role="status" aria-label={label} style={{ height }} className="br:w-full">
      <Skeleton className="br:h-full br:w-full" />
    </div>
  );
}

/**
 * Pick a point (latitude/longitude) on a map. The two coordinate inputs always work: when the map
 * chunk, the tiles or Google fail to load, a notice is shown and typing, validating and saving
 * carry on. The map itself lives in lazy chunks (`leaflet-canvas`, `google-canvas`).
 */
export function MapInput({
  value,
  onChange,
  onBlur,
  provider,
  height = 320,
  zoom = 15,
  center = TAIPEI,
  tiles,
  google,
  search,
  errors,
  disabled = false,
  readOnly = false,
  label,
  id,
  invalid,
  'aria-labelledby': labelledBy,
  'aria-describedby': describedBy,
  'aria-invalid': ariaInvalid,
  'aria-required': ariaRequired,
}: MapInputProps) {
  const { t, locale } = useBrume();
  const autoId = useId();
  const baseId = id ?? autoId;
  const isInvalid = Boolean(invalid) || ariaOn(ariaInvalid);
  const [attempt, setAttempt] = useState(0);
  const [canvasError, setCanvasError] = useState<MapErrorKind | null>(null);
  // A new lazy component per attempt: React.lazy caches a rejected load.
  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt is the retry trigger.
  const Canvas = useMemo(() => lazy(() => mapChunks[provider]()), [provider, attempt]);

  // A new provider or tile source starts over: the old notice no longer applies.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the listed props are the reset triggers.
  useEffect(() => setCanvasError(null), [provider, tiles?.url, tiles?.attribution, google?.key]);

  const lat = value.lat ?? '';
  const lng = value.lng ?? '';
  const point = useMemo(() => parsePoint(lat, lng), [lat, lng]);
  const empty = lat === '' && lng === '';
  const inert = disabled || readOnly;

  const write = (next: { lat: string; lng: string }) => {
    const out: MapValue = {};
    if (next.lat !== '') out.lat = next.lat;
    if (next.lng !== '') out.lng = next.lng;
    onChange(out);
  };

  const onPick = useCallback(
    (p: LatLng) => {
      const picked = pickedPoint(p);
      onChange({ lat: picked.lat, lng: picked.lng });
    },
    [onChange],
  );

  const onCanvasError = useCallback((kind: MapErrorKind) => setCanvasError(kind), []);

  // ---- search -------------------------------------------------------------------------------
  const searchOn = Boolean(search) && !inert;
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [hits, setHits] = useState<Hit[]>([]);
  const [active, setActive] = useState(-1);
  const [listOpen, setListOpen] = useState(false);
  const composingRef = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const searchRef = useRef(search);
  searchRef.current = search;
  const listboxId = `${baseId}-results`;
  const optionId = (i: number) => `${baseId}-result-${i}`;

  useEffect(() => () => controller.current?.abort(), []);

  const runSearch = () => {
    const text = query.trim();
    if (!searchRef.current) return;
    // The server counts code points, not UTF-16 units.
    const length = [...text].length;
    if (length < MIN_QUERY) {
      controller.current?.abort();
      setHits([]);
      setListOpen(false);
      setStatus('short');
      return;
    }
    if (length > MAX_QUERY) {
      controller.current?.abort();
      setHits([]);
      setListOpen(false);
      setStatus('long');
      return;
    }
    controller.current?.abort();
    const ctl = new AbortController();
    controller.current = ctl;
    setStatus('loading');
    setHits([]);
    setActive(-1);
    setListOpen(false);
    const request: Promise<Hit[]> =
      provider === 'google'
        ? searchPlaces(text, google?.key ?? '', locale)
        : Promise.resolve()
            .then(() => (searchRef.current as NonNullable<typeof search>)(text, ctl.signal))
            .then((results) =>
              results.map((r) => ({
                label: r.label,
                resolve: async () => {
                  const p = parsePoint(r.lat, r.lng);
                  if (!p) throw new Error('The result has no valid coordinates');
                  return p;
                },
              })),
            );
    request.then(
      (found) => {
        if (ctl.signal.aborted) return;
        if (!Array.isArray(found) || found.length === 0) {
          setStatus('empty');
          return;
        }
        setHits(found);
        setStatus('results');
        setListOpen(true);
      },
      (err: unknown) => {
        if (ctl.signal.aborted || isAbort(err)) {
          if (controller.current === ctl) setStatus('idle');
          return;
        }
        if (err instanceof GoogleLoadError) {
          setCanvasError('script');
          setStatus('idle');
          return;
        }
        const code = (err as { status?: number } | null)?.status;
        setStatus(code === 429 ? 'throttled' : 'failed');
      },
    );
  };

  const closeList = () => {
    setListOpen(false);
    setActive(-1);
  };

  const pick = (hit: Hit) => {
    closeList();
    setStatus('idle');
    hit.resolve().then(
      (p) => onPick(p),
      () => setStatus('failed'),
    );
  };

  const shownList = listOpen && status === 'results';
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    // keyCode 229: Safari sends the IME's committing Enter after compositionend.
    if (composingRef.current || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) {
      if (e.key === 'Enter') e.preventDefault();
      return;
    }
    switch (e.key) {
      case 'Enter':
        // The search box is not a submit control of the surrounding form.
        e.preventDefault();
        if (shownList && active >= 0 && hits[active]) pick(hits[active]);
        else runSearch();
        break;
      case 'ArrowDown':
      case 'ArrowUp': {
        if (hits.length === 0 || status !== 'results') return;
        e.preventDefault();
        const last = hits.length - 1;
        if (!listOpen) {
          setListOpen(true);
          setActive(e.key === 'ArrowDown' ? 0 : last);
        } else {
          setActive((i) => Math.max(0, Math.min(last, i + (e.key === 'ArrowDown' ? 1 : -1))));
        }
        break;
      }
    }
  };

  /** Escape closes the results from the input, the button or an option. */
  const onSearchAreaKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape' || !shownList) return;
    e.preventDefault();
    e.stopPropagation();
    closeList();
  };

  const searchMessage =
    status === 'loading'
      ? t('map.searching')
      : status === 'empty'
        ? t('map.noResults')
        : status === 'throttled'
          ? t('map.tooMany')
          : status === 'failed'
            ? t('map.searchFailed')
            : status === 'short'
              ? t('map.queryShort')
              : status === 'long'
                ? t('map.queryLong')
                : '';

  // ---- coordinate inputs ---------------------------------------------------------------------
  const coordinate = (bound: 'lat' | 'lng') => {
    const text = bound === 'lat' ? lat : lng;
    const error = errors?.[bound];
    const errorId = `${baseId}-${bound}-error`;
    const describedByIds = [describedBy, error ? errorId : undefined].filter(Boolean).join(' ');
    const name = t(bound === 'lat' ? 'map.latitude' : 'map.longitude');
    return (
      <div className="br:flex br:min-w-0 br:flex-1 br:flex-col br:gap-1.5">
        <label htmlFor={`${baseId}-${bound}`} className="br:text-sm br:text-text-muted">
          {name}
        </label>
        <input
          id={`${baseId}-${bound}`}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          disabled={disabled}
          readOnly={readOnly}
          value={text}
          aria-invalid={isInvalid || Boolean(error) || undefined}
          aria-required={ariaOn(ariaRequired) || undefined}
          aria-describedby={describedByIds || undefined}
          onBlur={onBlur}
          onChange={(e) => write({ lat, lng, [bound]: e.target.value })}
          className={cn(
            CONTROL_BASE,
            isInvalid || error ? 'br:border-danger' : CONTROL_BORDER,
            readOnly && 'br:bg-surface-canvas',
            FOCUS_RING,
            'br:w-full br:min-w-0',
          )}
        />
        {error ? (
          <p id={errorId} className="br:text-sm br:text-danger">
            {error}
          </p>
        ) : null}
      </div>
    );
  };

  const mapLabel = t('map.canvas', { label });

  if (readOnly) {
    if (empty) {
      return (
        <p id={id} aria-describedby={describedBy} className="br:text-sm br:text-text-muted">
          {t('map.notSet')}
        </p>
      );
    }
    const text = point
      ? t('map.coordinates', {
          lat: formatCoordinate(point.lat),
          lng: formatCoordinate(point.lng),
        })
      : t('map.coordinates', { lat: lat || '-', lng: lng || '-' });
    return (
      <div id={id} aria-describedby={describedBy} className="br:flex br:flex-col br:gap-2">
        {point ? (
          <ChunkBoundary key={attempt} fallback={null}>
            <Suspense fallback={<CanvasSkeleton height={height} label={t('map.loading')} />}>
              <Canvas
                point={point}
                center={center}
                zoom={zoom}
                height={height}
                interactive={false}
                onPick={onPick}
                onError={onCanvasError}
                label={mapLabel}
                markerLabel={t('map.marker')}
                tiles={tiles}
                google={google}
              />
            </Suspense>
          </ChunkBoundary>
        ) : null}
        <MapNotice error={canvasError} />
        <p className="br:text-sm br:text-text">{text}</p>
      </div>
    );
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would need a visible legend; the group is named by aria-label.
    <div
      id={id}
      role="group"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className="br:flex br:min-w-0 br:flex-col br:gap-3"
    >
      {searchOn ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: only catches Escape from the controls inside.
        <div className="br:flex br:flex-col br:gap-1.5" onKeyDown={onSearchAreaKey}>
          <div className="br:flex br:gap-2">
            <input
              id={`${baseId}-search`}
              type="text"
              role="combobox"
              aria-label={t('map.searchLabel')}
              aria-expanded={shownList}
              aria-controls={listboxId}
              aria-activedescendant={shownList && active >= 0 ? optionId(active) : undefined}
              aria-autocomplete="list"
              autoComplete="off"
              placeholder={t('map.searchPlaceholder')}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                closeList();
              }}
              onCompositionStart={() => {
                composingRef.current = true;
              }}
              onCompositionEnd={() => {
                composingRef.current = false;
              }}
              onKeyDown={onSearchKey}
              className={cn(CONTROL_BASE, CONTROL_BORDER, FOCUS_RING, 'br:min-w-0 br:flex-1')}
            />
            <Button variant="outline" type="button" onClick={runSearch}>
              {t('map.search')}
            </Button>
          </div>
          <div
            role="status"
            className={cn('br:text-sm br:text-text-muted', !searchMessage && 'br:sr-only')}
          >
            {searchMessage}
          </div>
          {shownList ? (
            <div
              id={listboxId}
              role="listbox"
              aria-label={t('map.results')}
              className="br:rounded-input br:border br:border-border br:bg-surface br:p-1"
            >
              {hits.map((hit, i) => (
                // biome-ignore lint/a11y/useFocusableInteractive: see above.
                // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard selection is the input's Enter.
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: labels can repeat; the list is replaced wholesale by each search.
                  key={`${i}-${hit.label}`}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === active}
                  data-highlighted={i === active ? '' : undefined}
                  onMouseMove={() => i !== active && setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(hit)}
                  className={cn(
                    'br:relative br:flex br:min-h-9 br:cursor-default br:items-center br:rounded-input br:px-3 br:py-1.5 br:text-sm br:text-text br:select-none',
                    HIGHLIGHT_RING,
                  )}
                >
                  {hit.label}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <ChunkBoundary
        key={attempt}
        fallback={
          <div
            role="alert"
            className="br:flex br:flex-wrap br:items-center br:gap-3 br:rounded-input br:border br:border-border br:p-3 br:text-sm br:text-text-muted"
          >
            <p>{t('map.loadFailed')}</p>
            <Button
              variant="outline"
              size="sm"
              type="button"
              onClick={() => {
                setCanvasError(null);
                setAttempt((n) => n + 1);
              }}
            >
              {t('map.retry')}
            </Button>
          </div>
        }
      >
        <Suspense fallback={<CanvasSkeleton height={height} label={t('map.loading')} />}>
          <Canvas
            point={point}
            center={center}
            zoom={zoom}
            height={height}
            interactive={!inert}
            onPick={onPick}
            onError={onCanvasError}
            label={mapLabel}
            markerLabel={t('map.marker')}
            tiles={tiles}
            google={google}
          />
        </Suspense>
      </ChunkBoundary>
      <MapNotice error={canvasError} />

      <div className="br:grid br:grid-cols-2 br:gap-3">
        {coordinate('lat')}
        {coordinate('lng')}
      </div>
      <div>
        <Button
          variant="outline"
          size="sm"
          type="button"
          disabled={disabled || empty}
          onClick={() => onChange({})}
        >
          {t('map.clear')}
        </Button>
      </div>
    </div>
  );
}
