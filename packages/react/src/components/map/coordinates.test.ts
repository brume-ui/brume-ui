import { describe, expect, it } from 'vitest';
import {
  formatCoordinate,
  inLatRange,
  inLngRange,
  normalizeLng,
  parseCoordinate,
  parsePoint,
  pickedPoint,
} from './coordinates';

describe('formatCoordinate', () => {
  it.each([
    [25.0339, '25.0339'],
    [25.03390001, '25.0339'],
    [25, '25'],
    [0, '0'],
    [-0, '0'],
    [-0.00000001, '0'],
    [1e-7, '0.0000001'],
    [1e-8, '0'],
    [121.56450000001, '121.5645'],
    [25.123456789, '25.1234568'],
    [-179.99999999, '-180'],
    [90, '90'],
  ])('%s -> %s', (n, expected) => {
    expect(formatCoordinate(n)).toBe(expected);
  });

  it('never uses exponent notation', () => {
    for (const n of [1e-7, 5e-7, 1e-10, 123456789.1234567, 1e21]) {
      expect(formatCoordinate(n)).not.toMatch(/e/i);
    }
  });
});

describe('parseCoordinate', () => {
  it.each([
    ['25.0339', 25.0339],
    ['-121.5', -121.5],
    ['+5', 5],
    ['0', 0],
    ['25', 25],
    ['25.1234567', 25.1234567],
    ['-0', 0],
  ])('accepts %s', (s, n) => {
    expect(parseCoordinate(s)).toBe(n);
  });

  it.each([
    '',
    ' 25',
    '25 ',
    '1e2',
    '1E2',
    '25.12345678',
    '.5',
    '5.',
    '--5',
    '1,5',
    'abc',
    '25.',
    '0x10',
    'NaN',
    '١٢',
  ])('rejects %j', (s) => {
    expect(parseCoordinate(s)).toBeNull();
  });

  it('is stable through formatCoordinate', () => {
    for (const s of ['25.0339000', '121.5645', '-0.0000001', '90', '-0']) {
      const once = formatCoordinate(parseCoordinate(s) as number);
      expect(formatCoordinate(parseCoordinate(once) as number)).toBe(once);
    }
  });
});

describe('parsePoint', () => {
  it('needs both values, in range', () => {
    expect(parsePoint('25.03', '121.56')).toEqual({ lat: 25.03, lng: 121.56 });
    expect(parsePoint('25.03', '')).toBeNull();
    expect(parsePoint(undefined, '10')).toBeNull();
    expect(parsePoint('91', '10')).toBeNull();
    expect(parsePoint('90', '180')).toEqual({ lat: 90, lng: 180 });
    expect(parsePoint('0', '180.1')).toBeNull();
  });
});

describe('normalizeLng / pickedPoint', () => {
  it.each([
    [190, -170],
    [-190, 170],
    [540, 180],
    [180, 180],
    [-180, -180],
    [10, 10],
    [360, 0],
  ])('normalizeLng(%s) = %s', (n, expected) => {
    expect(normalizeLng(n)).toBe(expected);
  });

  it('rounds to 7 decimals, wraps longitude and clamps latitude', () => {
    expect(pickedPoint({ lat: 25.123456789, lng: 190.00000004 })).toEqual({
      lat: '25.1234568',
      lng: '-170',
    });
    expect(pickedPoint({ lat: 95, lng: -0.00000001 })).toEqual({ lat: '90', lng: '0' });
  });
});

describe('range helpers', () => {
  it('are inclusive and reject non-finite numbers', () => {
    expect([
      inLatRange(90),
      inLatRange(-90),
      inLatRange(90.0000001),
      inLatRange(Number.NaN),
    ]).toEqual([true, true, false, false]);
    expect([
      inLngRange(180),
      inLngRange(-180),
      inLngRange(180.1),
      inLngRange(Number.POSITIVE_INFINITY),
    ]).toEqual([true, true, false, false]);
  });
});
