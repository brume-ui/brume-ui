import {
  Button,
  CheckboxTree,
  Dialog,
  Field,
  KeyValueInput,
  type KeyValuePair,
  ListInput,
  TextInput,
  useBrume,
} from '@brume-ui/brume-react';
import { findTreeOptionErrors, type TreeOption } from '@brume-ui/brume-schema';
import { useEffect, useRef, useState } from 'react';
import type { FieldProps } from '../contract';
import { KEY_VALUE_MAX_PAIRS, LIST_MAX_ITEMS, type StructuralDef, trimText } from '../structural';
import { ReadOnlyField } from './misc';

const isPair = (row: unknown): row is KeyValuePair =>
  row !== null &&
  typeof row === 'object' &&
  typeof (row as KeyValuePair).key === 'string' &&
  typeof (row as KeyValuePair).value === 'string';

/** Errors arrive in the submitted (post-drop) index space; these are the visible rows that survive. */
function keptRows(def: StructuralDef, rows: readonly unknown[]): number[] {
  return rows.flatMap((row, index) => {
    if (def.type === 'keyValue')
      return isPair(row) && !(trimText(row.key) === '' && row.value === '') ? [index] : [];
    return typeof row === 'string' && trimText(row) !== '' ? [index] : [];
  });
}

/** `0.key` / `3` style relative error paths to the visible row they belong to. */
function rowErrors(def: StructuralDef, rows: readonly unknown[], errors: FieldProps['errors']) {
  const kept = keptRows(def, rows);
  const byRow: Record<number, { key?: string; value?: string }> = {};
  const byItem: Record<number, string> = {};
  const stray: string[] = [];
  for (const [path, messages] of Object.entries(errors)) {
    if (path === '' || !messages[0]) continue;
    const [index, cell, ...rest] = path.split('.');
    const row = /^(0|[1-9]\d*)$/.test(index ?? '') ? kept[Number(index)] : undefined;
    if (row === undefined || rest.length > 0) stray.push(messages[0]);
    else if (def.type === 'list' && cell === undefined) byItem[row] = messages[0];
    else if (def.type === 'keyValue' && (cell === 'key' || cell === 'value'))
      byRow[row] = { ...byRow[row], [cell]: messages[0] };
    else stray.push(messages[0]);
  }
  return { byRow, byItem, stray };
}

export function KeyValueField(props: FieldProps) {
  const { def, value, id, errors, describedBy, invalid, disabled, onChange, onBlur } = props;
  if (def.type !== 'keyValue') return null;
  const rows = Array.isArray(value) ? value.filter(isPair) : [];
  if (props.readOnly)
    return (
      <ReadOnlyField {...props} value={rows.map((row) => `${row.key}: ${row.value}`).join('、')} />
    );
  const { byRow, stray } = rowErrors(def, rows, errors);
  return (
    <Field
      label={def.label}
      description={def.help}
      error={errors['']?.[0] ?? stray[0]}
      required={def.required}
      group
    >
      <KeyValueInput
        id={id}
        label={def.label}
        keyLabel={def.keyLabel}
        valueLabel={def.valueLabel}
        value={rows}
        max={Math.min(def.max ?? KEY_VALUE_MAX_PAIRS, KEY_VALUE_MAX_PAIRS)}
        errors={byRow}
        disabled={disabled}
        // Row errors mark their own cell; only a field-level error marks the whole control.
        invalid={invalid && Object.keys(byRow).length === 0}
        onBlur={onBlur}
        aria-describedby={describedBy}
        onChange={onChange}
      />
    </Field>
  );
}

export function ListField(props: FieldProps) {
  const { def, value, id, errors, describedBy, invalid, disabled, onChange, onBlur } = props;
  if (def.type !== 'list') return null;
  const items = Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
  if (props.readOnly) return <ReadOnlyField {...props} value={items.join('、')} />;
  const { byItem, stray } = rowErrors(def, items, errors);
  return (
    <Field
      label={def.label}
      description={def.help}
      error={errors['']?.[0] ?? stray[0]}
      required={def.required}
      group
    >
      <ListInput
        id={id}
        label={def.label}
        value={items}
        min={def.min}
        max={Math.min(def.max ?? LIST_MAX_ITEMS, LIST_MAX_ITEMS)}
        maxLength={def.maxLength}
        sortable={def.sortable === true}
        errors={byItem}
        disabled={disabled}
        invalid={invalid && Object.keys(byItem).length === 0}
        onBlur={onBlur}
        aria-describedby={describedBy}
        onChange={onChange}
      />
    </Field>
  );
}

export function TreeField(props: FieldProps) {
  const { def, value, id, errors, describedBy, invalid, disabled, onChange, onBlur } = props;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [remote, setRemote] = useState<TreeOption[]>();
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [paged, setPaged] = useState(false);
  const term = paged ? query.trim() : '';
  const container = useRef<HTMLDivElement>(null);
  const { locale } = useBrume();
  const en = locale === 'en';
  const url = def.type === 'tree' ? def.treeUrl : undefined;
  useEffect(() => {
    if (!url || !open) return;
    const abort = new AbortController();
    setRemote(undefined);
    setFailed(false);
    async function load(path: string) {
      const target = new URL(path, window.location.origin);
      if (target.origin !== window.location.origin) throw Error();
      if (term) target.searchParams.set('q', term);
      if (page > 1) target.searchParams.set('page', String(page));
      const response = await fetch(target, {
        signal: abort.signal,
        redirect: 'error',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw Error();
      const { options, hasMore } = await response.json();
      const field = { type: 'tree', options };
      if (
        !Array.isArray(options) ||
        options.length > 2000 ||
        options.some(
          (o) =>
            !o ||
            typeof o.value !== 'string' ||
            typeof o.label !== 'string' ||
            !Number.isInteger(o.depth) ||
            o.depth < 0 ||
            o.depth > 20 ||
            (o.disabled !== undefined && typeof o.disabled !== 'boolean'),
        ) ||
        findTreeOptionErrors({
          page: { type: 'form', form: { nodes: [{ type: 'field', field }] } },
        }).length
      )
        throw Error();
      if (!abort.signal.aborted) {
        setPaged(typeof hasMore === 'boolean');
        setMore(hasMore === true);
        setRemote(options);
      }
    }
    const timer = setTimeout(
      () =>
        load(url).catch(() => {
          if (!abort.signal.aborted) setFailed(true);
        }),
      term ? 220 : 0,
    );
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [url, open, term, page]);
  if (def.type !== 'tree') return null;
  const ids = Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
  if (props.readOnly)
    return (
      <ReadOnlyField
        {...props}
        value={ids
          .map((v) => def.options.find((option) => option.value === v)?.label ?? v)
          .join('、')}
      />
    );
  const options = url ? remote : def.options;
  const dialog = def.dialog || Boolean(url);
  const search = query.trim().toLocaleLowerCase();
  const matches = options?.filter((o) => o.label.toLocaleLowerCase().includes(search)) ?? [];
  const tree = (
    <div ref={container}>
      {def.searchable && (
        <TextInput
          type="search"
          placeholder={en ? 'Search' : '搜尋'}
          aria-label={en ? 'Search' : '搜尋'}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
        />
      )}
      {search && options && (
        <div className="br:flex br:flex-wrap br:gap-2">
          {matches.length === 0 && (en ? 'No results' : '沒有符合的項目')}
          {matches.map((o) => (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              key={o.value}
              onClick={() =>
                container.current
                  ?.querySelectorAll<HTMLElement>('[role=treeitem]')
                  [options?.indexOf(o) ?? -1]?.focus()
              }
            >
              {o.label}
            </Button>
          ))}
        </div>
      )}
      {options ? (
        <CheckboxTree
          key={search ? 'search' : 'normal'}
          id={id}
          label={def.label}
          aria-required={def.required || undefined}
          mode={def.mode}
          options={options}
          defaultExpanded={!!search || def.expanded}
          value={dialog ? draft : ids}
          disabled={disabled}
          invalid={invalid}
          onBlur={dialog ? undefined : onBlur}
          aria-describedby={describedBy}
          onChange={
            dialog
              ? (next) => {
                  if (!paged) return setDraft(next);
                  const visible = new Set(options.map((o) => o.value));
                  setDraft((old) => [
                    ...old.filter((id) => !visible.has(id)),
                    ...next.filter((id) => visible.has(id)),
                  ]);
                }
              : onChange
          }
        />
      ) : (
        <span role="status">{failed ? (en ? 'Unable to load' : '載入失敗') : '…'}</span>
      )}
      {paged && (page > 1 || more) && (
        <div className="br:flex br:gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            {en ? 'Previous' : '上一頁'}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!more || !options}
            onClick={() => setPage(page + 1)}
          >
            {en ? 'Next' : '下一頁'}
          </Button>
        </div>
      )}
    </div>
  );
  return (
    <Field
      label={def.label}
      description={def.help}
      error={errors['']?.[0]}
      required={def.required}
      group
    >
      <fieldset className="br:min-w-0">
        {dialog ? (
          <>
            <Button
              type="button"
              disabled={disabled}
              aria-haspopup="dialog"
              variant="outline"
              onClick={() => {
                if (url) setRemote(undefined);
                setPage(1);
                setPaged(false);
                setMore(false);
                setDraft(ids);
                setQuery('');
                setOpen(true);
              }}
            >
              {en ? 'Select' : '選擇'} {def.label} ({ids.length})
            </Button>
            <Dialog
              open={open}
              onOpenChange={setOpen}
              title={def.label}
              footer={
                <Button
                  type="button"
                  disabled={!options || disabled}
                  onClick={() => {
                    onChange(draft);
                    setOpen(false);
                    onBlur();
                  }}
                >
                  {en ? 'Apply' : '套用'}
                </Button>
              }
            >
              {tree}
            </Dialog>
          </>
        ) : (
          tree
        )}
      </fieldset>
    </Field>
  );
}
