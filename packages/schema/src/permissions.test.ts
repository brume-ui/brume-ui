import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_ABILITIES,
  PERMISSION_NAME,
  permissionName,
  validateEnvelope,
  validatePermissionCatalog,
} from './index';

const catalog = (resources: unknown[]) => ({ resources });
const resource = (key: string, abilities: unknown[], label = '訂單') => ({ key, label, abilities });

const envelope = (field: Record<string, unknown>) => ({
  schemaVersion: '0.4.0',
  page: {
    type: 'form',
    title: 'T',
    formId: 'roles',
    name: 'R',
    mode: 'create',
    form: { layout: 'stacked', nodes: [{ type: 'field', field }] },
    values: {},
    submit: { method: 'post', url: '/admin/roles', label: '儲存' },
    after: { options: ['list'], default: 'list' },
    presentation: 'page',
    size: 'lg',
  },
});

describe('permission names', () => {
  it('matches dotted lowercase names with at least two segments', () => {
    for (const ok of ['orders.view', 'shop.products.update', 'a-b_c.d1', 'brume.roles.update'])
      expect(PERMISSION_NAME.test(ok), ok).toBe(true);
    for (const bad of ['orders', 'Orders.view', 'orders.', '.view', '1x.view', 'orders..view'])
      expect(PERMISSION_NAME.test(bad), bad).toBe(false);
  });

  it('lists the built-in abilities in order', () => {
    expect([...BUILT_IN_ABILITIES]).toEqual(['view', 'create', 'update', 'delete', 'export']);
  });

  it('joins resource and ability', () => {
    expect(permissionName('shop.products', 'update')).toBe('shop.products.update');
  });
});

describe('validatePermissionCatalog', () => {
  it('accepts built-in abilities without labels', () => {
    const r = validatePermissionCatalog(
      catalog([
        resource(
          'orders',
          BUILT_IN_ABILITIES.map((key) => ({ key })),
        ),
      ]),
    );
    expect(r).toEqual({ ok: true });
  });

  it('accepts a custom ability with a label and a dotted resource key', () => {
    const r = validatePermissionCatalog(
      catalog([resource('shop.orders', [{ key: 'view' }, { key: 'refund', label: '退款' }])]),
    );
    expect(r).toEqual({ ok: true });
  });

  it('rejects a custom ability without a label, naming the path', () => {
    const r = validatePermissionCatalog(
      catalog([resource('orders', [{ key: 'view' }, { key: 'refund' }])]),
    );
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.errors).toEqual([
        expect.stringMatching(/^\/resources\/0\/abilities\/1\/label: .+refund/),
      ]);
  });

  it('rejects duplicate resource keys', () => {
    const r = validatePermissionCatalog(
      catalog([resource('orders', [{ key: 'view' }]), resource('orders', [{ key: 'view' }])]),
    );
    expect(r.ok === false && r.errors[0]).toMatch(/^\/resources\/1\/key: .+orders/);
  });

  it('rejects duplicate ability keys in one resource', () => {
    const r = validatePermissionCatalog(
      catalog([resource('orders', [{ key: 'view' }, { key: 'view' }])]),
    );
    expect(r.ok === false && r.errors[0]).toMatch(/^\/resources\/0\/abilities\/1\/key: .+view/);
  });

  it('rejects empty abilities', () => {
    const r = validatePermissionCatalog(catalog([resource('orders', [])]));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatch(/^\/resources\/0\/abilities: /);
  });

  it.each(['Orders', 'orders.', '1x'])('rejects the resource key %s', (key) => {
    const r = validatePermissionCatalog(catalog([resource(key, [{ key: 'view' }])]));
    expect(r.ok === false && r.errors[0]).toMatch(/^\/resources\/0\/key: /);
  });

  it('rejects a non-object value with a readable error', () => {
    const r = validatePermissionCatalog(null);
    expect(r.ok === false && r.errors[0]).toMatch(/^\/: /);
  });
});

describe('permissions field in an envelope', () => {
  const field = (extra: Record<string, unknown> = {}) => ({
    type: 'permissions',
    name: 'permissions',
    label: '權限',
    catalog: catalog([resource('orders', [{ key: 'view' }])]),
    ...extra,
  });

  it('accepts a field with locked names', () => {
    expect(validateEnvelope(envelope(field({ locked: ['orders.view'] })))).toEqual({ ok: true });
  });

  it('rejects a locked entry that is not a permission name', () => {
    const r = validateEnvelope(envelope(field({ locked: ['orders'] })));
    expect(r.ok === false && r.errors.some((e) => e.includes('/locked/0'))).toBe(true);
  });

  it('runs the catalog rules at the field path', () => {
    const r = validateEnvelope(
      envelope(field({ catalog: catalog([resource('orders', [{ key: 'refund' }])]) })),
    );
    expect(r.ok === false && r.errors[0]).toMatch(
      /^\/page\/form\/nodes\/0\/field\/catalog\/resources\/0\/abilities\/0\/label: /,
    );
  });

  it('is not allowed in an action form', () => {
    const base = readFileSync(
      fileURLToPath(new URL('../fixtures/invalid/key-value-in-action-form.json', import.meta.url)),
      'utf8',
    );
    const swapped = JSON.parse(base, (_k, v: unknown) =>
      v && typeof v === 'object' && (v as { type?: string }).type === 'keyValue'
        ? { ...v, type: 'permissions', catalog: catalog([resource('orders', [{ key: 'view' }])]) }
        : v,
    );
    expect(validateEnvelope(swapped).ok).toBe(false);
  });
});
