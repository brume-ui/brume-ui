import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import {
  METRIC_HEADER,
  METRIC_QUERY,
  metricRangeUrl,
  readMetricRange,
  validateMetricResponse,
} from '../index';

const pkg = (p: string) => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const dir = 'fixtures/protocol/MetricResponse';
const files = (kind: string) =>
  readdirSync(pkg(`${dir}/${kind}`)).filter((f) => f.endsWith('.json'));
const read = (kind: string, f: string) =>
  JSON.parse(readFileSync(pkg(`${dir}/${kind}/${f}`), 'utf8')) as unknown;
const v0 = JSON.parse(readFileSync(pkg('schema/v0.json'), 'utf8')) as { $defs: unknown };
const check = new Ajv2020({ strict: true }).compile({
  $ref: '#/$defs/MetricResponse',
  $defs: v0.$defs,
});

describe('metric protocol names', () => {
  it('are exact', () => {
    expect(METRIC_HEADER).toBe('X-Brume-Metric');
    expect(METRIC_QUERY).toBe('metric');
  });
});

describe('validateMetricResponse', () => {
  it.each(files('valid'))('accepts valid/%s', (f) => {
    expect(validateMetricResponse(read('valid', f))).toEqual({ ok: true });
  });
  it.each(files('invalid'))('rejects invalid/%s with a path', (f) => {
    const r = validateMetricResponse(read('invalid', f));
    expect(r.ok).toBe(false);
    if (!r.ok) for (const e of r.errors) expect(e).toMatch(/^\/.*: .+/);
  });
  it.each(files('invalid-semantic'))(
    'rejects invalid-semantic/%s by the hand-written layer only',
    (f) => {
      const value = read('invalid-semantic', f);
      expect(check(value)).toBe(true);
      const r = validateMetricResponse(value);
      expect(r.ok).toBe(false);
      if (!r.ok) for (const e of r.errors) expect(e).toMatch(/^\/node\/.*: .+/);
    },
  );
});

describe('metricRangeUrl', () => {
  it('sets metric[key] and keeps other params and the hash', () => {
    expect(
      metricRangeUrl('/admin?filter[status]=paid&page=2#tabs=second', 'revenue', '30', '7'),
    ).toBe('/admin?filter[status]=paid&page=2&metric[revenue]=30#tabs=second');
  });
  it('keeps another card key', () => {
    expect(metricRangeUrl('/p?metric[other]=90', 'revenue', '30', '7')).toBe(
      '/p?metric[other]=90&metric[revenue]=30',
    );
  });
  it('replaces an existing value', () => {
    expect(metricRangeUrl('/p?metric[revenue]=30&x=1', 'revenue', '365', '7')).toBe(
      '/p?metric[revenue]=365&x=1',
    );
  });
  it('removes the key for the default and drops the empty query', () => {
    expect(metricRangeUrl('/p?metric[revenue]=30#h', 'revenue', '7', '7')).toBe('/p#h');
    expect(metricRangeUrl('/p?a=1&metric[revenue]=30', 'revenue', '7', '7')).toBe('/p?a=1');
  });
  it('with no default always writes the range', () => {
    expect(metricRangeUrl('/p?a=1#h', 'revenue', '7', null)).toBe('/p?a=1&metric[revenue]=7#h');
    expect(metricRangeUrl('/p?metric[revenue]=30', 'revenue', '7', null)).toBe(
      '/p?metric[revenue]=7',
    );
  });
  it('round-trips through readMetricRange', () => {
    const url = metricRangeUrl('/p?q=a%20b', 'rev-1', '30', '7');
    expect(url).toBe('/p?q=a+b&metric[rev-1]=30');
    expect(readMetricRange(url, 'rev-1')).toBe('30');
    expect(readMetricRange(url.replace(/\[/g, '%5B').replace(/\]/g, '%5D'), 'rev-1')).toBe('30');
  });
  it('works on absolute urls', () => {
    expect(metricRangeUrl('https://x.test/p?a=1#h', 'k', '2', '1')).toBe(
      'https://x.test/p?a=1&metric[k]=2#h',
    );
  });
});

describe('readMetricRange', () => {
  it('reads one card out of several', () => {
    expect(readMetricRange('/p?metric[a]=7&metric[b]=30#x', 'b')).toBe('30');
    expect(readMetricRange('/p?metric[a]=7', 'b')).toBeNull();
  });
  it('ignores malformed forms', () => {
    expect(readMetricRange('/p?metric=7', 'revenue')).toBeNull();
    expect(readMetricRange('/p?metric[revenue][]=30', 'revenue')).toBeNull();
    expect(readMetricRange('/p?metric[REVENUE]=7', 'revenue')).toBeNull();
    expect(readMetricRange('/p', 'revenue')).toBeNull();
  });
  it('does not read the hash', () => {
    expect(readMetricRange('/p#metric[revenue]=7', 'revenue')).toBeNull();
  });
});
