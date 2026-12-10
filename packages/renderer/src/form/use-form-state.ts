import { createTranslator } from '@brume-ui/brume-react';
import type { FormDef, PickerAuthority, RowContext } from '@brume-ui/brume-schema';
import { useRef, useState } from 'react';
import {
  type AuthorityRow,
  type AuthorityValue,
  authoritativeValue,
  effectiveTree,
  rowKey,
} from './authority';
import { resolveConditionPath } from './conditions';
import { type FieldErrors, isPathWithin } from './errors';
import { assertSafePath, getAt, setAt } from './paths';
import { withRequiredSliderMinimums } from './row-defaults';
import { bindRowLifetimes, createRowLifetimes, syncRowLifetimes } from './row-lifetime';
import { fieldClientErrors, findValueFieldOwner } from './traversal';
import { collectValueFields, type ValueField } from './validate';

export interface FormApi {
  /** Full authoritative declarations, including empty row templates. */
  readonly definition: FormDef;
  /** Stable ownership token across API wrappers for this mounted form state. */
  readonly stateId: symbol;
  /** Changes only on explicit reset, including resets to identical values. */
  readonly resetVersion: number;
  values: Record<string, unknown>;
  dirty: boolean;
  submitting: boolean;
  pendingUploads: number;
  /**
   * Bumps whenever the server answers with field errors; a captcha image reloads on it. Optional
   * so draft wrappers that never host a captcha need not implement it.
   */
  readonly captchaVersion?: number;
  /** Discards typed captcha answers and reloads their images (the answer is single-use). */
  refreshCaptchas?(): void;
  errors: FieldErrors;
  getValue(path: string): unknown;
  getEffectiveValue(path: string): unknown;
  getEffectiveField(path: string): ValueField | undefined;
  readonly effectiveFields: readonly ValueField[];
  getAuthority(field: ValueField): AuthorityValue;
  setRowAuthority(
    row: RowContext,
    snapshot: PickerAuthority | undefined,
    dependencies?: string[],
  ): void;
  /** Snapshot metadata from the shared walker; identity may change after any value write. */
  getField(path: string): ValueField | undefined;
  /** Declaration identity plus explicit row origin; used by useFieldConditions. */
  readonly fields: readonly ValueField[];
  moveRow(path: string, from: number, to: number): void;
  removeRow(path: string, index: number): void;
  setValue(path: string, value: unknown): void;
  touch(path: string): void;
  /** Touches every field; true when every field is ready and passes its client rules (server errors don't block). */
  validateAll(): boolean;
  setServerErrors(errors: Record<string, string[]>): void;
  /**
   * Replaces only the server errors within `scope` (field paths) and keeps the rest; a step check
   * answers for its own fields. Unlike setServerErrors it never discards captcha answers.
   */
  replaceServerErrors?(scope: readonly string[], errors: Record<string, string[]>): void;
  reset(values?: Record<string, unknown>): void;
  trackUpload(): () => void;
  setSubmitting(on: boolean): void;
}

/** JSON values with object keys sorted; array order is significant. */
function stable(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
      return Object.fromEntries(
        Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      );
    }
    return item;
  });
}

type Translate = ReturnType<typeof createTranslator>;
const defaultTranslate = createTranslator('zh-TW');

export function useFormState(
  form: FormDef,
  initial: Record<string, unknown>,
  t: Translate = defaultTranslate,
): FormApi {
  const [, refresh] = useState(0);
  // A required slider starts at its minimum in both values and baseline, so it is never dirty.
  const [start] = useState(() => withRequiredSliderMinimums(form.nodes, initial));
  // Refs make writes immediately observable by validateAll, including within one event.
  const state = useRef({
    stateId: Symbol('form-state'),
    rowLifetimes: createRowLifetimes(),
    values: start,
    baseline: start,
    authorityRows: [] as AuthorityRow[],
    authorityVersion: 0,
    baselineKey: stable(start),
    touched: new Set<string>(),
    server: {} as FieldErrors,
    submitting: false,
    pendingUploads: 0,
    resetVersion: 0,
    captchaVersion: 0,
    fieldCache: undefined as
      | undefined
      | {
          values: Record<string, unknown>;
          authorityVersion: number;
          nodes: FormDef['nodes'];
          rowFields: FormDef['rowFields'];
          t: Translate;
          fields: ValueField[];
        },
  });
  const current = state.current;
  const activeAuthorityRows = () =>
    current.authorityRows.filter(
      (entry) =>
        entry.lifetime === undefined ||
        current.rowLifetimes.live.get(rowKey(entry.row)) === entry.lifetime,
    );
  const fields = () => {
    if (
      !current.fieldCache ||
      current.fieldCache.values !== current.values ||
      current.fieldCache.authorityVersion !== current.authorityVersion ||
      current.fieldCache.nodes !== form.nodes ||
      current.fieldCache.rowFields !== form.rowFields ||
      current.fieldCache.t !== t
    ) {
      current.fieldCache = {
        values: current.values,
        authorityVersion: current.authorityVersion,
        nodes: form.nodes,
        rowFields: form.rowFields,
        t,
        fields: collectValueFields(
          form.nodes,
          current.values,
          (def) => `${def.label}${t('common.hasError')}`,
          [
            ...(form.rowFields ?? []),
            ...current.authorityRows.flatMap((entry) => entry.snapshot.rowFields ?? []),
          ].filter(
            (entry, index, all) =>
              all.findIndex((other) => rowKey(other.row) === rowKey(entry.row)) === index,
          ),
          (field) => authoritativeValue(current.baseline, field, activeAuthorityRows()),
          t,
        ),
      };
    }
    return current.fieldCache.fields;
  };
  // Fail configuration even when no consumer reads errors or values yet.
  syncRowLifetimes(current.rowLifetimes, fields(), false, (path) => getAt(current.values, path));
  const notify = () => refresh((version) => version + 1);
  const errors = (): FieldErrors => {
    const walked = fields();
    const client = Object.fromEntries(
      walked.flatMap((field) =>
        field.active && current.touched.has(field.path) ? fieldClientErrors(field) : [],
      ),
    );
    const server = Object.fromEntries(
      Object.entries(current.server).filter(([path]) => {
        const owner = findValueFieldOwner(walked, current.values, path);
        return !owner || owner.active;
      }),
    );
    return { ...client, ...server };
  };
  const editRows = (path: string, from: number, to?: number) => {
    assertSafePath(path);
    const def = fields().find((field) => field.path === path)?.def;
    const rows = getAt(current.values, path);
    if (
      !(def?.type === 'repeater' || (def?.type === 'relation' && def.multiple)) ||
      !Array.isArray(rows)
    )
      throw new Error('Row operation requires a declared row array');
    const valid = (index: number) => Number.isInteger(index) && index >= 0 && index < rows.length;
    if (!valid(from) || (to !== undefined && !valid(to))) throw new Error('Invalid row index');
    if (from === to) return;
    const order = rows.map((_, index) => index);
    order.splice(from, 1);
    if (to !== undefined) order.splice(to, 0, from);
    const positions = new Map(order.map((old, index) => [old, index]));
    const remap = (key: string): string | null => {
      if (!key.startsWith(`${path}.`)) return key;
      const [index, ...tail] = key.slice(path.length + 1).split('.');
      if (!index || !/^(0|[1-9]\d*)$/.test(index) || Number(index) >= rows.length) return key;
      const next = positions.get(Number(index));
      return next === undefined
        ? null
        : `${path}.${next}${tail.length ? `.${tail.join('.')}` : ''}`;
    };
    current.values = setAt(
      current.values,
      path,
      order.map((index) => rows[index]),
    );
    current.touched = new Set(
      [...current.touched].flatMap((key) => {
        const next = remap(key);
        return next === null ? [] : [next];
      }),
    );
    current.server = Object.fromEntries(
      Object.entries(current.server).flatMap(([key, value]) => {
        const next = remap(key);
        return next === null ? [] : [[next, value]];
      }),
    );
    syncRowLifetimes(current.rowLifetimes, fields(), false, (path) => getAt(current.values, path));
    current.authorityRows = current.authorityRows.filter(
      (entry) =>
        entry.lifetime === undefined ||
        current.rowLifetimes.live.get(rowKey(entry.row)) === entry.lifetime,
    );
    current.authorityVersion++;
    notify();
  };
  /** The answer is single-use: after any submit that leaves the form open it is dropped and reloaded. */
  const discardCaptchas = () => {
    current.captchaVersion += 1;
    const stale = fields().filter(
      (field) => field.def.type === 'captcha' && getAt(current.values, field.path) != null,
    );
    if (stale.length > 0) {
      current.values = stale.reduce((all, field) => setAt(all, field.path, null), current.values);
      current.authorityVersion++;
    }
  };
  const api: FormApi = {
    get definition() {
      return {
        ...form,
        rowFields: [
          ...(form.rowFields ?? []),
          ...current.authorityRows.flatMap((entry) => entry.snapshot.rowFields ?? []),
        ].filter(
          (entry, index, all) =>
            all.findIndex((other) => rowKey(other.row) === rowKey(entry.row)) === index,
        ),
      };
    },
    stateId: current.stateId,
    get values() {
      return current.values;
    },
    get resetVersion() {
      return current.resetVersion;
    },
    get dirty() {
      // A captcha answer is typed for one submit and never saved, so it never makes the form dirty.
      const captchas = fields()
        .filter((field) => field.def.type === 'captcha')
        .map((field) => field.path);
      if (captchas.length === 0) return stable(current.values) !== current.baselineKey;
      const without = (values: Record<string, unknown>) =>
        stable(captchas.reduce((all, path) => setAt(all, path, null), values));
      return without(current.values) !== without(current.baseline);
    },
    get captchaVersion() {
      return current.captchaVersion;
    },
    refreshCaptchas() {
      discardCaptchas();
      notify();
    },
    get submitting() {
      return current.submitting;
    },
    get pendingUploads() {
      return current.pendingUploads;
    },
    get errors() {
      return errors();
    },
    getValue: (path) => getAt(current.values, path),
    getEffectiveValue: (path) => getAt(effectiveTree(fields(), current.values), path),
    get effectiveFields() {
      return collectValueFields(
        form.nodes,
        effectiveTree(fields(), current.values),
        undefined,
        api.definition.rowFields,
      );
    },
    getEffectiveField: (path) => api.effectiveFields.find((field) => field.path === path),
    getAuthority: (field) => authoritativeValue(current.baseline, field, activeAuthorityRows()),
    setRowAuthority(row, snapshot, dependencies) {
      const existing = current.authorityRows.find((entry) => rowKey(entry.row) === rowKey(row));
      if (
        !snapshot &&
        !existing &&
        !current.authorityRows.some(
          (entry) => rowKey(entry.row.slice(0, row.length)) === rowKey(row),
        )
      )
        return;
      if (snapshot && existing && stable(existing.snapshot) === stable(snapshot)) return;
      current.authorityRows = current.authorityRows.filter((entry) =>
        snapshot
          ? rowKey(entry.row) !== rowKey(row)
          : rowKey(entry.row.slice(0, row.length)) !== rowKey(row),
      );
      if (snapshot) {
        const sourceFields = fields().filter(
          (field) =>
            field.def.type === 'relation' &&
            row.some(
              (owner, index) =>
                owner.path === field.templatePath &&
                rowKey(row.slice(0, index)) === rowKey(field.rowContext),
            ),
        );
        const paths = sourceFields.flatMap((field) =>
          field.def.type === 'relation'
            ? Object.values(field.def.remote.dependsOn ?? {}).map((dependency) =>
                resolveConditionPath(dependency, field.rowPath),
              )
            : [],
        );
        current.authorityRows.push({
          row,
          snapshot,
          lifetime: current.rowLifetimes.live.get(rowKey(row)),
          dependencies: [...new Set([...paths, ...(dependencies ?? [])])],
        });
      }
      current.authorityVersion++;
      notify();
    },
    get fields() {
      return fields();
    },
    getField: (path) => fields().find((field) => field.path === path),
    moveRow(path, from, to) {
      if (!Number.isInteger(to)) throw new Error('Invalid row index');
      editRows(path, from, to);
    },
    removeRow: (path, index) => editRows(path, index),
    setValue(path, value) {
      // Run the path guard even on a no-op write.
      const next = setAt(current.values, path, value);
      if (stable(getAt(current.values, path)) === stable(value)) return;
      const previous = current.values;
      const owners = fields();
      current.server = Object.fromEntries(
        Object.entries(current.server).filter(([key]) => {
          if (isPathWithin(path, key)) return false;
          if (!isPathWithin(key, path)) return true;
          const owner = findValueFieldOwner(owners, previous, key);
          const compare = owner?.path ?? key;
          return stable(getAt(previous, compare)) === stable(getAt(next, compare));
        }),
      );
      // A dependency edit changes source scope; unrelated edits retain the snapshot.
      current.authorityRows = current.authorityRows.filter(
        (entry) =>
          !(entry.dependencies ?? []).some(
            (dependency) => isPathWithin(path, dependency) || isPathWithin(dependency, path),
          ),
      );
      current.authorityVersion++;
      current.values = next;
      syncRowLifetimes(current.rowLifetimes, fields(), false, (path) =>
        getAt(current.values, path),
      );
      current.authorityRows = current.authorityRows.flatMap((entry) => {
        const lifetime = current.rowLifetimes.live.get(rowKey(entry.row));
        if (entry.lifetime !== undefined && lifetime !== entry.lifetime) return [];
        return [{ ...entry, lifetime: entry.lifetime ?? lifetime }];
      });
      current.authorityVersion++;
      notify();
    },
    touch(path) {
      current.touched.add(path);
      notify();
    },
    validateAll() {
      const walked = fields();
      for (const { path } of walked) current.touched.add(path);
      // Client rules only: a server error stays shown, but the next submit lets the server decide
      // again. Otherwise an error reported on one field and fixed on another (Laravel `confirmed`)
      // would block the form for good.
      const valid =
        walked.every((field) => field.ready) &&
        walked.every(
          (field) =>
            !field.active ||
            fieldClientErrors(field).every(([, messages]) => messages.length === 0),
        );
      notify();
      return valid;
    },
    setServerErrors(server) {
      if (Object.keys(server).length > 0) discardCaptchas();
      current.server = Object.fromEntries(
        Object.entries(server).map(([path, messages]) => [path, [...messages]]),
      );
      notify();
    },
    replaceServerErrors(scope, server) {
      current.server = {
        ...Object.fromEntries(
          Object.entries(current.server).filter(
            ([path]) => !scope.some((root) => isPathWithin(path, root)),
          ),
        ),
        ...Object.fromEntries(
          Object.entries(server).map(([path, messages]) => [path, [...messages]]),
        ),
      };
      notify();
    },
    reset(next = current.baseline) {
      const values = withRequiredSliderMinimums(form.nodes, next);
      current.resetVersion += 1;
      current.authorityRows = [];
      current.authorityVersion++;
      current.values = values;
      current.baseline = values;
      current.baselineKey = stable(values);
      current.touched = new Set();
      current.server = {};
      current.submitting = false;
      syncRowLifetimes(current.rowLifetimes, fields(), true, (path) => getAt(current.values, path));
      notify();
    },
    trackUpload() {
      current.pendingUploads += 1;
      notify();
      let finished = false;
      return () => {
        if (finished) return;
        finished = true;
        current.pendingUploads -= 1;
        notify();
      };
    },
    setSubmitting(on) {
      current.submitting = on;
      notify();
    },
  };
  return bindRowLifetimes(api, current.rowLifetimes);
}
