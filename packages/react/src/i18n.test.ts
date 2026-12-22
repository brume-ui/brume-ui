import { describe, expect, it } from 'vitest';
import { createTranslator } from './i18n';
import { en } from './i18n/en';
import { zhCN } from './i18n/zh-CN';
import { zhTW } from './i18n/zh-TW';

describe('i18n', () => {
  it('interpolates {name} vars', () => {
    expect(createTranslator('zh-TW')('pagination.page', { page: 3 })).toContain('3');
    expect(createTranslator('en')('pagination.page', { page: 3 })).toContain('3');
  });

  it('falls back to zh-TW for unknown locale', () => {
    const t = createTranslator('fr' as never);
    expect(t('common.close')).toBe(createTranslator('zh-TW')('common.close'));
  });

  it('applies message overrides', () => {
    expect(createTranslator('en', { 'common.close': 'Shut' })('common.close')).toBe('Shut');
  });

  it.each([
    ['en', en],
    ['zh-CN', zhCN],
  ] as const)('%s has every zh-TW key, no extras, and the same placeholders', (_name, catalog) => {
    expect(Object.keys(catalog).sort()).toEqual(Object.keys(zhTW).sort());
    const vars = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of Object.keys(zhTW) as Array<keyof typeof zhTW>)
      expect(vars(catalog[key]), key).toEqual(vars(zhTW[key]));
  });

  it.each([
    'calendar.button',
    'calendar.open',
    'calendar.time',
    'common.apply',
    'command.title',
    'command.empty',
    'tree.search',
    'tree.noResults',
    'tree.loadFailed',
    'tree.previousPage',
    'tree.nextPage',
    'tree.select',
  ] as const)('zh-CN says %s in Simplified Chinese, not the zh-TW text', (key) => {
    expect(zhCN[key]).not.toBe(zhTW[key]);
  });
});
