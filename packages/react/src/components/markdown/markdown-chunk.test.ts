import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const dir = dirname(fileURLToPath(import.meta.url));

describe('micromark stays out of the main bundle', () => {
  const sources = readdirSync(dir).filter(
    (f) => /\.tsx?$/.test(f) && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'),
  );

  it('only markdown-render.ts imports micromark', () => {
    for (const file of sources.filter((f) => f !== 'markdown-render.ts')) {
      expect(readFileSync(join(dir, file), 'utf8'), file).not.toMatch(/from ['"]micromark/);
    }
    expect(readFileSync(join(dir, 'markdown-render.ts'), 'utf8')).toMatch(/from 'micromark'/);
  });

  it('markdown-render is reached by a dynamic import() only', () => {
    for (const file of sources.filter((f) => f !== 'markdown-render.ts')) {
      const text = readFileSync(join(dir, file), 'utf8');
      expect(text, file).not.toMatch(/from ['"]\.\/markdown-render['"]/);
    }
    expect(readFileSync(join(dir, 'markdown-view.tsx'), 'utf8')).toContain(
      "import('./markdown-render')",
    );
  });
});
