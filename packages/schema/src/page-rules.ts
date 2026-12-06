import { TypeCompiler } from '@sinclair/typebox/compiler';
import { METRIC_KEY_PATTERN, METRIC_PROPS_SCHEMAS, type MetricKind } from './metric';

/**
 * Cross-node rules of the `page` type that JSON Schema cannot express, so only this hand-written
 * layer enforces them (v0.json does not). Every error reads `<json pointer>: <message>`.
 */

/** Rows nest at most this deep (a `row` inside a column of a `row` ...). */
export const MAX_ROW_DEPTH = 4;

type Rec = Record<string, unknown>;
const isRecord = (value: unknown): value is Rec =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

type Place = { inModal: boolean; fragment: boolean; rowDepth: number };
type State = {
  errors: string[];
  grids: number;
  formIds: Map<string, string>;
  tabsKeys: Map<string, string>;
  metricKeys: Map<string, string>;
  forms: { path: string; form: Rec }[];
};

const metricProps = new Map<MetricKind, ReturnType<typeof TypeCompiler.Compile>>();
const metricKey = new RegExp(METRIC_KEY_PATTERN);

/**
 * The rules of one `metric` node that do not depend on where it sits: key pattern, `ranges`,
 * `range` and `defaultRange` come together (at least two unique values, both among them), exactly one of `props`
 * / `error`, and `props` match `kind`. Used for page nodes and for a `MetricResponse`.
 */
export function validateMetricRules(node: unknown, at: string): string[] {
  if (!isRecord(node)) return [];
  const errors: string[] = [];
  const err = (message: string, path = at) => errors.push(`${path}: ${message}`);

  if (typeof node.key === 'string' && !metricKey.test(node.key))
    err(`metric key "${node.key}" must match ${METRIC_KEY_PATTERN}`, `${at}/key`);

  const hasRanges = node.ranges !== undefined;
  const hasRange = node.range !== undefined;
  if (hasRanges && !hasRange) err('ranges needs range (the selected value)', `${at}/range`);
  if (hasRange && !hasRanges) err('range needs ranges', `${at}/range`);
  const hasDefault = node.defaultRange !== undefined;
  if (hasRanges && !hasDefault) err('ranges needs defaultRange', `${at}/defaultRange`);
  if (hasDefault && !hasRanges) err('defaultRange needs ranges', `${at}/defaultRange`);
  if (Array.isArray(node.ranges)) {
    const values = new Set<string>();
    node.ranges.forEach((option, i) => {
      if (!isRecord(option) || typeof option.value !== 'string') return;
      if (values.has(option.value))
        err(`duplicate range value "${option.value}"`, `${at}/ranges/${i}/value`);
      values.add(option.value);
    });
    if (typeof node.range === 'string' && !values.has(node.range))
      err(`range "${node.range}" is not one of ranges`, `${at}/range`);
    if (typeof node.defaultRange === 'string' && !values.has(node.defaultRange))
      err(`defaultRange "${node.defaultRange}" is not one of ranges`, `${at}/defaultRange`);
  }

  const hasProps = node.props !== undefined;
  const hasError = node.error !== undefined;
  if (hasProps && hasError) err('a metric has either props or error, not both');
  else if (!hasProps && !hasError) err('a metric needs props or error');

  if (hasProps && typeof node.kind === 'string' && node.kind in METRIC_PROPS_SCHEMAS) {
    const kind = node.kind as MetricKind;
    let check = metricProps.get(kind);
    if (!check) {
      check = TypeCompiler.Compile(METRIC_PROPS_SCHEMAS[kind]);
      metricProps.set(kind, check);
    }
    for (const e of check.Errors(node.props))
      err(`props do not match kind "${kind}": ${e.message}`, `${at}/props${e.path}`);
  }
  return errors;
}

function walkNode(node: unknown, at: string, place: Place, state: State): void {
  if (!isRecord(node)) return;
  const err = (message: string, path = at) => state.errors.push(`${path}: ${message}`);
  const children = (items: unknown, path: string, next: Place = place) =>
    list(items).forEach((child, i) => {
      walkNode(child, `${path}/${i}`, next, state);
    });

  switch (node.type) {
    case 'row': {
      const rowDepth = place.rowDepth + 1;
      if (rowDepth > MAX_ROW_DEPTH) err(`rows may nest at most ${MAX_ROW_DEPTH} deep`);
      list(node.columns).forEach((column, c) => {
        if (isRecord(column))
          children(column.children, `${at}/columns/${c}/children`, { ...place, rowDepth });
      });
      break;
    }
    case 'card':
      children(node.tools, `${at}/tools`);
      children(node.children, `${at}/children`);
      break;
    case 'tabs': {
      if (typeof node.key === 'string') {
        const first = state.tabsKeys.get(node.key);
        if (first !== undefined) err(`duplicate tabs key "${node.key}" (first at ${first})`);
        else state.tabsKeys.set(node.key, at);
      }
      const seen = new Set<string>();
      list(node.tabs).forEach((tab, t) => {
        if (!isRecord(tab)) return;
        const tabAt = `${at}/tabs/${t}`;
        if (typeof tab.key === 'string') {
          if (seen.has(tab.key)) err(`duplicate tab key "${tab.key}"`, `${tabAt}/key`);
          seen.add(tab.key);
        }
        if (tab.children !== undefined && tab.href !== undefined)
          err('a tab has either children or href, not both', tabAt);
        children(tab.children, `${tabAt}/children`);
      });
      break;
    }
    case 'table': {
      const keys = new Set(
        list(node.columns).flatMap((column) =>
          isRecord(column) && typeof column.key === 'string' ? [column.key] : [],
        ),
      );
      list(node.rows).forEach((row, r) => {
        if (!isRecord(row)) return;
        for (const key of Object.keys(row))
          if (!keys.has(key)) err(`row key "${key}" is not a column key`, `${at}/rows/${r}`);
      });
      break;
    }
    case 'modal': {
      const hasChildren = node.children !== undefined;
      const hasLazy = node.lazyUrl !== undefined;
      if (hasChildren === hasLazy) err('a modal needs exactly one of children or lazyUrl');
      if (hasLazy && place.fragment) err('a lazy modal is not allowed inside a fragment');
      children(node.children, `${at}/children`, { ...place, inModal: true });
      break;
    }
    case 'dialogTable':
      if (place.fragment) err('a dialogTable is not allowed inside a fragment');
      break;
    case 'metric': {
      state.errors.push(...validateMetricRules(node, at));
      if (typeof node.key === 'string') {
        const first = state.metricKeys.get(node.key);
        if (first !== undefined)
          err(`duplicate metric key "${node.key}" (first at ${first})`, `${at}/key`);
        else state.metricKeys.set(node.key, at);
      }
      if (node.ranges !== undefined) {
        if (place.inModal) err('a ranged metric is not allowed inside a modal', `${at}/ranges`);
        else if (place.fragment)
          err('a ranged metric is not allowed inside a fragment', `${at}/ranges`);
      }
      break;
    }
    case 'grid':
      state.grids++;
      if (place.inModal) err('a grid is not allowed inside a modal');
      else if (place.fragment) err('a grid is not allowed inside a fragment');
      break;
    case 'form': {
      if (isRecord(node.form)) state.forms.push({ path: `${at}/form`, form: node.form });
      if (place.inModal) err('a form is not allowed inside a modal; use a dialogForm');
      else if (place.fragment) err('a form is not allowed inside a fragment; use a dialogForm');
      const formId = isRecord(node.form) ? node.form.formId : undefined;
      if (typeof formId === 'string') {
        const first = state.formIds.get(formId);
        if (first !== undefined) err(`duplicate formId "${formId}" (first at ${first})`);
        else state.formIds.set(formId, at);
      }
      break;
    }
  }
}

function walk(nodes: unknown, path: string, fragment: boolean): State {
  const state: State = {
    errors: [],
    grids: 0,
    formIds: new Map(),
    tabsKeys: new Map(),
    metricKeys: new Map(),
    forms: [],
  };
  list(nodes).forEach((node, i) => {
    walkNode(node, `${path}/${i}`, { inModal: false, fragment, rowDepth: 0 }, state);
  });
  return state;
}

/** Rules for a whole `page` page; `page` is the `page` member of a `PageEnvelope`. */
export function validatePageRules(page: unknown): string[] {
  if (!isRecord(page) || page.type !== 'page') return [];
  const state = walk(page.body, '/page/body', false);
  const errors = [...state.errors];
  if (state.grids > 1) errors.push('/page/body: at most one grid node per page');
  if (state.grids >= 1 && page.grid === undefined)
    errors.push('/page/grid: a grid node needs the list schema in page.grid');
  if (state.grids === 0 && page.grid !== undefined)
    errors.push('/page/grid: page.grid needs a grid node in the body to say where it is drawn');
  if (isRecord(page.grid)) errors.push(...validateListRules(page.grid, '/page/grid'));
  return errors;
}

const keyOf = (value: unknown): string | undefined =>
  isRecord(value) && typeof value.key === 'string' ? value.key : undefined;

/** The toolbar: action nodes (also inside dropdowns) name `actions.tools` once each; widget nodes follow the 3a rules. */
function toolbarErrors(g: Rec, path: string, errors: string[]): void {
  if (!Array.isArray(g.toolbar)) return;
  const toolKeys = new Set(
    g.actions && isRecord(g.actions)
      ? (Array.isArray(g.actions.tools) ? g.actions.tools : []).flatMap((a) => {
          const key = keyOf(a);
          return key === undefined ? [] : [key];
        })
      : [],
  );
  const used = new Map<string, string>();
  const useAction = (node: Rec, at: string) => {
    if (typeof node.key !== 'string') return;
    if (!toolKeys.has(node.key)) {
      errors.push(`${at}/key: unknown tool action "${node.key}" (not in actions.tools)`);
      return;
    }
    const first = used.get(node.key);
    if (first !== undefined)
      errors.push(`${at}/key: action "${node.key}" is already used at ${first}`);
    else used.set(node.key, at);
  };
  const state: State = {
    errors,
    grids: 0,
    formIds: new Map(),
    tabsKeys: new Map(),
    metricKeys: new Map(),
    forms: [],
  };
  g.toolbar.forEach((node, i) => {
    if (!isRecord(node)) return;
    const at = `${path}/toolbar/${i}`;
    if (node.type === 'action') useAction(node, at);
    else if (node.type === 'dropdown')
      list(node.items).forEach((item, j) => {
        if (isRecord(item) && item.type === 'action') useAction(item, `${at}/items/${j}`);
      });
    else walkNode(node, at, { inModal: false, fragment: false, rowDepth: 0 }, state);
  });
}

function rowToolErrors(g: Rec, path: string, errors: string[]): void {
  const actionKeys = new Set(
    g.actions && isRecord(g.actions)
      ? list(g.actions.row).flatMap((a) => {
          const key = keyOf(a);
          return key === undefined ? [] : [key];
        })
      : [],
  );
  const toolKeys = new Set<string>();
  list(g.rowTools).forEach((tool, i) => {
    if (!isRecord(tool)) return;
    const at = `${path}/rowTools/${i}`;
    if (typeof tool.key === 'string') {
      if (toolKeys.has(tool.key)) errors.push(`${at}/key: duplicate row tool key "${tool.key}"`);
      else if (actionKeys.has(tool.key))
        errors.push(`${at}/key: "${tool.key}" is already a row action key in actions.row`);
      toolKeys.add(tool.key);
    }
    if ((tool.kind === 'modal' || tool.kind === 'dialogTable') && tool.title === undefined)
      errors.push(`${at}/title: a ${tool.kind} row tool needs a title`);
  });

  if (Array.isArray(g.rowOrder)) {
    const known = new Set([...actionKeys, ...toolKeys]);
    const seen = new Set<string>();
    g.rowOrder.forEach((key, i) => {
      if (typeof key !== 'string') return;
      if (!known.has(key)) errors.push(`${path}/rowOrder/${i}: unknown row key "${key}"`);
      else if (seen.has(key)) errors.push(`${path}/rowOrder/${i}: duplicate row key "${key}"`);
      seen.add(key);
    });
    for (const key of known)
      if (!seen.has(key))
        errors.push(
          `${path}/rowOrder: must list every row action and row tool exactly once; missing "${key}"`,
        );
  }

  list(g.rows).forEach((row, r) => {
    if (!isRecord(row) || !isRecord(row._meta) || !isRecord(row._meta.tools)) return;
    for (const key of Object.keys(row._meta.tools))
      if (!toolKeys.has(key))
        errors.push(`${path}/rows/${r}/_meta/tools/${key}: no row tool "${key}" in rowTools`);
  });
}

function columnErrors(g: Rec, path: string, errors: string[]): void {
  const columns = list(g.columns).map((c) => (isRecord(c) ? c : {}));
  const fixedOf = (i: number) => columns[i]?.fixed;
  let leftOpen = true;
  columns.forEach((column, i) => {
    if (column.fixed === 'left' && !leftOpen)
      errors.push(`${path}/columns/${i}/fixed: left fixed columns must be a prefix of columns`);
    if (column.fixed !== 'left') leftOpen = false;
  });
  let rightOpen = true;
  for (let i = columns.length - 1; i >= 0; i--) {
    if (fixedOf(i) === 'right' && !rightOpen)
      errors.push(`${path}/columns/${i}/fixed: right fixed columns must be a suffix of columns`);
    if (fixedOf(i) !== 'right') rightOpen = false;
  }

  const index = new Map<string, number>();
  columns.forEach((column, i) => {
    if (typeof column.key === 'string' && !index.has(column.key)) index.set(column.key, i);
  });
  const owner = new Map<string, number>();
  list(g.columnGroups).forEach((group, g) => {
    if (!isRecord(group)) return;
    const at = `${path}/columnGroups/${g}`;
    const positions: number[] = [];
    let ok = true;
    list(group.keys).forEach((key, k) => {
      if (typeof key !== 'string') return;
      const pos = index.get(key);
      if (pos === undefined) {
        errors.push(`${at}/keys/${k}: unknown column "${key}"`);
        ok = false;
        return;
      }
      const first = owner.get(key);
      if (first !== undefined) {
        errors.push(`${at}/keys/${k}: column "${key}" is already in group ${first}`);
        ok = false;
        return;
      }
      owner.set(key, g);
      positions.push(pos);
    });
    if (!ok || positions.length === 0) return;
    positions.sort((a, b) => a - b);
    const first = positions[0] ?? 0;
    const last = positions[positions.length - 1] ?? 0;
    if (last - first !== positions.length - 1)
      errors.push(`${at}: the columns of a group must be contiguous in columns order`);
    else if (new Set(positions.map(fixedOf)).size > 1)
      errors.push(`${at}: a group cannot mix different fixed values`);
  });
}

/**
 * Rules of the `list` schema JSON Schema cannot express: toolbar action keys, row tool keys, row
 * order, per-row tool URLs, fixed column placement and column groups. `path` is the pointer of the
 * list (`/page` for a list page, `/page/grid` for the Grid embedded in a custom page).
 */
export function validateListRules(listSchema: unknown, path: string): string[] {
  if (!isRecord(listSchema)) return [];
  const errors: string[] = [];
  toolbarErrors(listSchema, path, errors);
  rowToolErrors(listSchema, path, errors);
  columnErrors(listSchema, path, errors);
  return errors;
}

/** The embedded forms of a `page` page with their JSON pointers (their declarations get checked too). */
export function embeddedForms(page: unknown): { path: string; form: Rec }[] {
  return isRecord(page) && page.type === 'page' ? walk(page.body, '/page/body', false).forms : [];
}

/** Rules for the nodes of a `FragmentResponse`: no grid, form, lazy modal or dialogTable. */
export function validateFragmentRules(nodes: unknown): string[] {
  return walk(nodes, '/nodes', true).errors;
}
