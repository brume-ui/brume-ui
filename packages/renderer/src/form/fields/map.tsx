import {
  Field,
  MapInput,
  MapSearchError,
  type MapSearchResult,
  type MapValue,
  useBrume,
} from '@brume-ui/brume-react';
import type { GeocodeResponse } from '@brume-ui/brume-schema';
import { useCallback } from 'react';
import type { FieldProps } from '../contract';

type MapDef = Extract<FieldProps['def'], { type: 'map' }>;

const GEOCODE_MAX_RESULTS = 5;

function isGeocodeResponse(data: unknown): data is GeocodeResponse {
  if (data === null || typeof data !== 'object') return false;
  const { results } = data as { results?: unknown };
  return (
    Array.isArray(results) &&
    results.length <= GEOCODE_MAX_RESULTS &&
    results.every(
      (item) =>
        item !== null &&
        typeof item === 'object' &&
        typeof item.label === 'string' &&
        typeof item.lat === 'string' &&
        typeof item.lng === 'string',
    )
  );
}

/** `{ lat?, lng? }` from whatever the form state holds; anything else is shown as an empty point. */
function pointOf(value: unknown): MapValue {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {};
  const { lat, lng } = value as Record<string, unknown>;
  return {
    ...(typeof lat === 'string' ? { lat } : {}),
    ...(typeof lng === 'string' ? { lng } : {}),
  };
}

export function MapField(props: FieldProps) {
  const { adapter } = useBrume();
  const { value, errors, id, describedBy, invalid, disabled, onChange, onBlur } = props;
  const searchUrl =
    props.def.type === 'map' && props.def.provider === 'leaflet'
      ? props.def.search?.url
      : undefined;
  const geocode = useCallback(
    async (query: string, signal: AbortSignal): Promise<MapSearchResult[]> => {
      const res = await adapter.request<GeocodeResponse>({
        method: 'get',
        url: searchUrl ?? '',
        query: { q: query },
        signal,
      });
      if (res.status === 429) throw new MapSearchError(429);
      if (res.status !== 200) throw new MapSearchError(res.status);
      if (!isGeocodeResponse(res.data)) throw new MapSearchError(0);
      return res.data.results;
    },
    [adapter, searchUrl],
  );
  if (props.def.type !== 'map') return null;
  const def: MapDef = props.def;
  // Google searches Places itself, inside the canvas. For `google`, `search` is only a presence
  // flag that shows the search box: the placeholder below must never be called.
  const search =
    def.provider === 'google'
      ? def.search
        ? async () => []
        : undefined
      : searchUrl
        ? geocode
        : undefined;
  return (
    <Field
      label={def.label}
      description={def.help}
      error={errors['']?.[0]}
      required={def.required}
      group
    >
      <MapInput
        id={id}
        label={def.label}
        value={pointOf(value)}
        // An empty point is null, so clearing it back to the loaded state is not an edit.
        onChange={(next) =>
          onChange(next.lat === undefined && next.lng === undefined ? null : next)
        }
        onBlur={onBlur}
        provider={def.provider}
        height={def.height}
        zoom={def.zoom}
        center={def.center}
        tiles={def.tiles}
        google={def.google}
        search={search}
        readOnly={props.readOnly}
        disabled={disabled}
        invalid={invalid && ((!errors.lat && !errors.lng) || Boolean(errors['']?.length))}
        aria-describedby={describedBy}
        errors={{ lat: errors.lat?.[0], lng: errors.lng?.[0] }}
      />
    </Field>
  );
}
