import { type Static, Type } from '@sinclair/typebox';
import { TypeCompiler } from '@sinclair/typebox/compiler';

/** 權限名稱 `<資源>.<動作>`：小寫、點分隔、至少兩段（資源 key 可含點）。後端以同一條規則檢查。 */
export const PERMISSION_NAME = /^[a-z][a-z0-9_-]*(\.[a-z][a-z0-9_-]*)+$/;

/** 內建動作，順序固定；內建動作可省略 `label`（由前端翻譯）。 */
export const BUILT_IN_ABILITIES = ['view', 'create', 'update', 'delete', 'export'] as const;

const SEGMENT = '[a-z][a-z0-9_-]*';
const ABILITY_KEY_PATTERN = `^${SEGMENT}$`;
const RESOURCE_KEY_PATTERN = `^${SEGMENT}(\\.${SEGMENT})*$`;
const PERMISSION_NAME_PATTERN = PERMISSION_NAME.source;

export const PermissionAbilitySchema = Type.Object({
  /** 完整名稱的最後一段 */
  key: Type.String({ pattern: ABILITY_KEY_PATTERN }),
  /** 非內建動作必填（手寫規則檢查） */
  label: Type.Optional(Type.String()),
});
export type PermissionAbility = Static<typeof PermissionAbilitySchema>;

export const PermissionResourceSchema = Type.Object({
  /** 點分隔的資源 key，例如 `orders`、`shop.products` */
  key: Type.String({ pattern: RESOURCE_KEY_PATTERN }),
  label: Type.String(),
  abilities: Type.Array(PermissionAbilitySchema, { minItems: 1 }),
});
export type PermissionResource = Static<typeof PermissionResourceSchema>;

export const PermissionCatalogSchema = Type.Object({
  resources: Type.Array(PermissionResourceSchema),
});
export type PermissionCatalog = Static<typeof PermissionCatalogSchema>;

/** `permissions` 欄位的 `locked`：編輯者不可切換的權限名稱。 */
export const PermissionNameSchema = Type.String({ pattern: PERMISSION_NAME_PATTERN });

export const permissionName = (resource: string, ability: string): string =>
  `${resource}.${ability}`;

type ValidationResult = { ok: true } | { ok: false; errors: string[] };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isBuiltIn = (key: string): boolean => (BUILT_IN_ABILITIES as readonly string[]).includes(key);

/**
 * Rules JSON Schema cannot express: resource keys are unique, ability keys are unique within a
 * resource, and a non-built-in ability carries a label. `path` is the pointer of the catalog.
 */
export function permissionCatalogRules(catalog: unknown, path: string): string[] {
  if (!isRecord(catalog) || !Array.isArray(catalog.resources)) return [];
  const errors: string[] = [];
  const resources = new Set<string>();
  catalog.resources.forEach((resource, r) => {
    if (!isRecord(resource)) return;
    const at = `${path}/resources/${r}`;
    if (typeof resource.key === 'string') {
      if (resources.has(resource.key))
        errors.push(`${at}/key: duplicate resource key "${resource.key}"`);
      resources.add(resource.key);
    }
    if (!Array.isArray(resource.abilities)) return;
    const abilities = new Set<string>();
    resource.abilities.forEach((ability, a) => {
      if (!isRecord(ability) || typeof ability.key !== 'string') return;
      const here = `${at}/abilities/${a}`;
      if (abilities.has(ability.key))
        errors.push(
          `${here}/key: duplicate ability key "${ability.key}" in "${String(resource.key)}"`,
        );
      abilities.add(ability.key);
      if (ability.label === undefined && !isBuiltIn(ability.key))
        errors.push(`${here}/label: ability "${ability.key}" is not built in and needs a label`);
    });
  });
  return errors;
}

const compiled = TypeCompiler.Compile(PermissionCatalogSchema);

/** Validates a `PermissionCatalog`: the schema plus the rules above. Errors are `<pointer>: <message>`. */
export function validatePermissionCatalog(value: unknown): ValidationResult {
  if (!compiled.Check(value)) {
    const errors = [...compiled.Errors(value)].map(
      (e) => `${e.path === '' ? '/' : e.path}: ${e.message}`,
    );
    return { ok: false, errors };
  }
  const errors = permissionCatalogRules(value, '');
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}
