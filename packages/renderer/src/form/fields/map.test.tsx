import { type HttpRequest, MapSearchError } from '@brume-ui/brume-react';
import type { FieldDef } from '@brume-ui/brume-schema';
import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { resolveField } from '../../index';
import { renderWithBrume } from '../../test-utils';
import type { FieldProps } from '../contract';
import { useFormState } from '../use-form-state';

type MapProps = Record<string, unknown> & {
  value: Record<string, string>;
  onChange(v: Record<string, string>): void;
  search?(q: string, s: AbortSignal): Promise<unknown>;
};
const seen = vi.hoisted(() => ({ map: undefined as unknown }));
vi.mock('@brume-ui/brume-react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@brume-ui/brume-react')>()),
  MapInput: (props: unknown) => {
    seen.map = props;
    return <div data-testid="map" />;
  },
}));
const map = () => seen.map as MapProps;

const leaflet = { type: 'map', name: 'place', label: '位置', provider: 'leaflet' } as FieldDef;
const withSearch = { ...leaflet, search: { url: '/geocode' } } as FieldDef;
const google = {
  type: 'map',
  name: 'place',
  label: '位置',
  provider: 'google',
  google: { key: 'k' },
} as FieldDef;

function Probe({ def, ...extra }: { def: FieldDef } & Partial<FieldProps>) {
  const form = useFormState({ layout: 'stacked', nodes: [] }, {});
  const Component = resolveField(def.type) as NonNullable<ReturnType<typeof resolveField>>;
  return (
    <Component
      def={def}
      value={null}
      onChange={() => {}}
      onBlur={() => {}}
      errors={{}}
      path="place"
      id="f"
      invalid={false}
      readOnly={false}
      disabled={false}
      form={form}
      {...extra}
    />
  );
}
const show = (
  def: FieldDef,
  extra: Partial<FieldProps> = {},
  respond?: (r: HttpRequest) => { status: number; data: unknown },
) => renderWithBrume(<Probe def={def} {...extra} />, { respond });
const signal = () => new AbortController().signal;

describe('map field', () => {
  it('is registered', () => {
    expect(resolveField('map')).toBeTruthy();
  });

  it('passes the options and the point, and an empty point is null', () => {
    const onChange = vi.fn();
    show(
      {
        ...leaflet,
        height: 400,
        zoom: 12,
        center: { lat: 1, lng: 2 },
        tiles: { url: 'u', attribution: 'a' },
      } as FieldDef,
      { value: { lat: '25.03', lng: '121.5' }, onChange },
    );
    expect(map()).toMatchObject({
      provider: 'leaflet',
      height: 400,
      zoom: 12,
      center: { lat: 1, lng: 2 },
      tiles: { url: 'u', attribution: 'a' },
      value: { lat: '25.03', lng: '121.5' },
      label: '位置',
    });
    act(() => map().onChange({ lat: '1' }));
    expect(onChange).toHaveBeenLastCalledWith({ lat: '1' });
    act(() => map().onChange({}));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('shows a wrong-shape value as an empty point', () => {
    show(leaflet, { value: 'x' });
    expect(map().value).toEqual({});
    show(leaflet, { value: { lat: 5, lng: '1' } });
    expect(map().value).toEqual({ lng: '1' });
  });

  it('maps bound errors to the inputs', () => {
    show(leaflet, { errors: { lat: ['bad'] }, invalid: true });
    expect(map().errors).toEqual({ lat: 'bad', lng: undefined });
    expect(map().invalid).toBe(false);
  });

  it('offers search for leaflet only with search.url', () => {
    show(leaflet);
    expect(map().search).toBeUndefined();
    show({ ...leaflet, search: {} } as FieldDef);
    expect(map().search).toBeUndefined();
    show(withSearch);
    expect(typeof map().search).toBe('function');
  });

  it('passes both bound errors to the control', () => {
    show(leaflet, { errors: { lat: ['a'], lng: ['b'] }, invalid: true });
    expect(map().errors).toEqual({ lat: 'a', lng: 'b' });
  });

  it('offers a truthy search for google only when the field declares search', () => {
    show(google);
    expect(map().search).toBeUndefined();
    show({ ...google, search: {} } as FieldDef);
    expect(map().search).toBeTruthy();
  });

  it('geocodes through the adapter with q and returns the results', async () => {
    const request = vi.fn((_r: HttpRequest) => ({
      status: 200,
      data: { results: [{ label: '台北 101', lat: '25.0339', lng: '121.5645' }] },
    }));
    show(withSearch, {}, request);
    const results = await map().search?.('台北', signal());
    expect(results).toEqual([{ label: '台北 101', lat: '25.0339', lng: '121.5645' }]);
    expect(request.mock.calls[0]?.[0]).toMatchObject({
      method: 'get',
      url: '/geocode',
      query: { q: '台北' },
    });
  });

  it.each([
    [429, {}, 429],
    [502, {}, 502],
    [422, {}, 422],
    [200, { results: 'x' }, 0],
    [200, { results: [{ label: 1, lat: '1', lng: '2' }] }, 0],
    [200, { results: [{ label: 'a', lat: 1, lng: '2' }] }, 0],
    [200, null, 0],
    [200, { results: Array.from({ length: 6 }, () => ({ label: 'a', lat: '1', lng: '2' })) }, 0],
  ])('rejects status %s with %j as a MapSearchError(%s)', async (status, data, expected) => {
    show(withSearch, {}, () => ({ status, data }));
    const error = await map()
      .search?.('台北', signal())
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MapSearchError);
    expect((error as MapSearchError).status).toBe(expected);
  });

  it('an empty result list is not an error', async () => {
    show(withSearch, {}, () => ({ status: 200, data: { results: [] } }));
    expect(await map().search?.('nowhere', signal())).toEqual([]);
  });

  it('is read-only and disabled through to the control', () => {
    show(leaflet, { readOnly: true, disabled: true });
    expect(map()).toMatchObject({ readOnly: true, disabled: true });
  });
});
