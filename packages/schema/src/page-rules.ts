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
  forms: { path: string; form: Rec }[];
};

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
