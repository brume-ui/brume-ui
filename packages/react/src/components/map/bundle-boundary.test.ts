import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
const importsOf = (src: string) =>
  [...src.matchAll(/^import[^;]*?from\s+'([^']+)'/gms)].map((m) => m[1]);

describe('map bundle boundary', () => {
  it('the shell and helpers never import leaflet or the canvases statically', () => {
    for (const file of [
      'map-input.tsx',
      'coordinates.ts',
      'canvas-contract.ts',
      'google-loader.ts',
    ]) {
      const specs = importsOf(read(file));
      expect(
        specs.filter((s) => /leaflet|-canvas/.test(s ?? '') && !/canvas-contract/.test(s ?? '')),
      ).toEqual([]);
    }
  });

  it('the canvases are reached through dynamic imports', () => {
    const shell = read('map-input.tsx');
    expect(shell).toContain("import('./leaflet-canvas')");
    expect(shell).toContain("import('./google-canvas')");
  });
});
