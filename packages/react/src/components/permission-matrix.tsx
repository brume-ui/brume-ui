import {
  BUILT_IN_ABILITIES,
  type PermissionCatalog,
  type PermissionResource,
  permissionName,
} from '@brume-ui/brume-schema';
import { useId, useState } from 'react';
import { cn } from '../cn';
import type { MessageKey } from '../i18n';
import { useBrume } from '../provider';
import { Checkbox } from './checkbox';
import type { FieldControlProps } from './field';
import { CONTROL_BASE, CONTROL_BORDER, FOCUS_RING } from './focus';

export interface PermissionMatrixProps extends FieldControlProps {
  catalog: PermissionCatalog;
  /** Granted permission names. Names the catalog does not know are kept as they are. */
  value: string[];
  /** The next value: names in catalog order, then the unknown ones in their old order. */
  onChange(next: string[]): void;
  /** Names the editor cannot toggle; they keep their current state. */
  locked?: string[];
  disabled?: boolean;
  readOnly?: boolean;
  /** Comes from `Field` as `aria-describedby`; this is the same thing under its spec name. */
  describedBy?: string;
}

/** Search appears above this many resources. */
const SEARCH_ABOVE = 8;

const builtIn = (key: string): key is (typeof BUILT_IN_ABILITIES)[number] =>
  (BUILT_IN_ABILITIES as readonly string[]).includes(key);

/**
 * A role's permissions as a grid of checkboxes: one fieldset per resource with a tri-state 「全選」
 * and one checkbox per ability. Ticking any ability also ticks `view`; unticking `view` unticks the
 * rest of that resource. Locked names never change. The search box only hides resources.
 */
export function PermissionMatrix({
  catalog,
  value,
  onChange,
  locked,
  disabled,
  readOnly,
  id,
  invalid,
  describedBy,
  'aria-labelledby': labelledBy,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
}: PermissionMatrixProps) {
  const { t } = useBrume();
  const autoId = useId();
  const [query, setQuery] = useState('');
  const granted = new Set(value);
  const lockedNames = new Set(locked ?? []);
  const frozen = Boolean(disabled || readOnly);
  const catalogNames = catalog.resources.flatMap((r) =>
    r.abilities.map((a) => permissionName(r.key, a.key)),
  );
  const known = new Set(catalogNames);

  const emit = (next: Set<string>) => {
    const extras = [...new Set(value.filter((name) => !known.has(name)))];
    onChange([...catalogNames.filter((name) => next.has(name)), ...extras]);
  };
  const toggle = (resource: PermissionResource, key: string, on: boolean) => {
    const name = permissionName(resource.key, key);
    if (lockedNames.has(name)) return;
    const next = new Set(granted);
    const view = permissionName(resource.key, 'view');
    const hasView = resource.abilities.some((a) => a.key === 'view');
    if (on) {
      next.add(name);
      if (key !== 'view' && hasView && !lockedNames.has(view)) next.add(view);
    } else {
      next.delete(name);
      if (key === 'view')
        for (const a of resource.abilities) {
          const other = permissionName(resource.key, a.key);
          if (!lockedNames.has(other)) next.delete(other);
        }
    }
    emit(next);
  };
  const toggleAll = (resource: PermissionResource) => {
    const free = resource.abilities
      .map((a) => permissionName(resource.key, a.key))
      .filter((name) => !lockedNames.has(name));
    const allOn = free.every((name) => granted.has(name));
    const next = new Set(granted);
    for (const name of free) {
      if (allOn) next.delete(name);
      else next.add(name);
    }
    emit(next);
  };

  const needle = query.trim().toLowerCase();
  const shown = needle
    ? catalog.resources.filter(
        (r) => r.label.toLowerCase().includes(needle) || r.key.toLowerCase().includes(needle),
      )
    : catalog.resources;
  const abilityLabel = (a: { key: string; label?: string }) =>
    a.label ?? (builtIn(a.key) ? t(`permissions.ability.${a.key}` as MessageKey) : a.key);

  return (
    // biome-ignore lint/a11y/useSemanticElements: the group is named by Field's caption (aria-labelledby); each resource inside is a real fieldset.
    <div
      id={id}
      role="group"
      aria-labelledby={labelledBy}
      aria-describedby={[ariaDescribedBy, describedBy].filter(Boolean).join(' ') || undefined}
      className="br:grid br:gap-3"
    >
      {catalog.resources.length > SEARCH_ABOVE ? (
        <input
          type="search"
          aria-label={t('permissions.search')}
          placeholder={t('permissions.search')}
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className={cn(
            CONTROL_BASE,
            CONTROL_BORDER,
            FOCUS_RING,
            'br:w-full br:max-w-sm br:min-w-0',
          )}
        />
      ) : null}
      {shown.length === 0 ? (
        <p className="br:text-sm br:text-text-muted">{t('dual.empty')}</p>
      ) : null}
      <div className="br:grid br:grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] br:gap-3">
        {shown.map((resource) => {
          const names = resource.abilities.map((a) => permissionName(resource.key, a.key));
          const on = names.filter((name) => granted.has(name)).length;
          const free = names.filter((name) => !lockedNames.has(name));
          const state = on === 0 ? false : on === names.length ? true : 'indeterminate';
          const key = `${autoId}-${resource.key}`;
          return (
            <fieldset
              key={resource.key}
              className="br:m-0 br:min-w-0 br:rounded-card br:border br:border-border br:bg-surface br:px-3 br:pb-3 br:pt-1"
            >
              <legend className="br:px-1 br:text-sm br:font-medium br:text-text">
                {resource.label}
              </legend>
              <div className="br:flex br:flex-wrap br:gap-x-5 br:gap-y-2">
                <Checkbox
                  id={`${key}-all`}
                  label={t('permissions.selectAll')}
                  checked={state}
                  disabled={frozen || free.length === 0}
                  invalid={invalid || ariaInvalid === true || ariaInvalid === 'true'}
                  onCheckedChange={() => toggleAll(resource)}
                />
                {resource.abilities.map((a) => {
                  const name = permissionName(resource.key, a.key);
                  return (
                    <Checkbox
                      key={a.key}
                      id={`${key}-${a.key}`}
                      label={abilityLabel(a)}
                      checked={granted.has(name)}
                      disabled={frozen || lockedNames.has(name)}
                      invalid={invalid || ariaInvalid === true || ariaInvalid === 'true'}
                      onCheckedChange={(checked) => toggle(resource, a.key, checked)}
                    />
                  );
                })}
              </div>
            </fieldset>
          );
        })}
      </div>
    </div>
  );
}
